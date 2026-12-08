import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { AppError, forbidden, invalid, notFound, unauthorized } from '../domain/errors.js';
import { publicUser } from './authService.js';

// ล็อกอินลูกบ้านด้วยเบอร์โทร:
//   1) /start      ตรวจว่าเบอร์นี้นิติบุคคล/เจ้าของบ้านลงทะเบียนและอนุมัติแล้ว
//   2) ยังไม่มี PIN หรือลืม PIN →
//        โหมด approval (ค่าเริ่มต้น): ส่งคำขอเปิดใช้งาน → นิติบุคคล/แอดมินอนุมัติในหลังบ้าน (ตรวจรหัส 4 หลักบนจอลูกบ้าน) → ตั้ง PIN
//        โหมด otp (ถ้าตั้ง RESIDENT_ACTIVATION=otp): ขอ OTP ทาง SMS → ยืนยัน OTP → ตั้ง PIN
//   3) มี PIN แล้ว → เบอร์ + PIN → ได้โทเคนเข้าใช้ (JWT เดียวกับระบบเดิม)
const OTP_TTL_SEC = 300;
const OTP_COOLDOWN_SEC = 60;
const OTP_MAX_PER_HOUR = 5;
const OTP_MAX_ATTEMPTS = 5;
const PIN_MAX_TRIES = 5;
const PIN_LOCK_MIN = 15;
const SETUP_TTL = '10m';
const ACT_PENDING_HOURS = 72;   // คำขอรออนุมัติได้นาน 3 วัน
const ACT_APPROVED_HOURS = 24;  // อนุมัติแล้วต้องตั้ง PIN ภายใน 24 ชม.
const ACT_MAX_PER_DAY = 5;
const ACT_CODE_TRIES = 5;

const tooMany = (m) => new AppError(429, m);
const locked = (m) => new AppError(423, m);

/** แปลงเป็นเบอร์ไทยรูปแบบ 0XXXXXXXXX — คืน null ถ้าไม่ใช่เบอร์ที่ถูกต้อง */
export function normalizePhone(input) {
  let d = String(input || '').replace(/\D/g, '');
  if (d.startsWith('66') && d.length === 11) d = `0${d.slice(2)}`;
  if (d.length === 9 && !d.startsWith('0')) d = `0${d}`;
  return /^0\d{8,9}$/.test(d) ? d : null;
}
const variantsOf = (p) => [p, `66${p.slice(1)}`];
const maskPhone = (p) => `${p.slice(0, 3)}-xxx-${p.slice(-4)}`;
const firstName = (n) => String(n || '').replace(/^(คุณ|นาย|นางสาว|นาง)\s*/, '').split(/\s+/)[0] || 'ลูกบ้าน';

/** PIN ที่เดาง่ายเกินไป */
export function weakPin(pin) {
  if (!/^\d{6}$/.test(pin)) return 'PIN ต้องเป็นตัวเลข 6 หลัก';
  if (/^(\d)\1{5}$/.test(pin)) return 'PIN ห้ามเป็นเลขเดียวกันทั้งหมด';
  const asc = '0123456789012345';
  const desc = '9876543210987654';
  if (asc.includes(pin) || desc.includes(pin)) return 'PIN ห้ามเป็นเลขเรียงกัน';
  return null;
}

export function createResidentAuthService({ residentUsers, otps, activations, household, consent, access, hasher, tokens, sms, audit, config }) {
  const mode = config.residentActivation === 'otp' ? 'otp' : 'approval';
  const secret = `${config.jwtSecret}:otp`;
  const hashCode = (phone, code) => crypto.createHmac('sha256', secret).update(`${phone}:${code}`).digest('hex');
  const session = (u) => ({ token: tokens.signUser(u), user: publicUser(u) });

  /** หาผู้ใช้จากเบอร์ แล้วตรวจสิทธิ์ที่หลังบ้านอนุมัติไว้ */
  async function eligibleUser(phoneInput) {
    const phone = normalizePhone(phoneInput);
    if (!phone) throw invalid('กรอกเบอร์โทรศัพท์มือถือ 10 หลัก เช่น 0812345678');
    const found = await residentUsers.findByPhone(variantsOf(phone));
    const u = found.find((x) => x.status === 'active' && x.active_houses > 0);
    if (u) return { phone, user: u };
    if (found.some((x) => x.status === 'suspended')) throw forbidden('บัญชีนี้ถูกระงับ กรุณาติดต่อนิติบุคคล');
    if (found.some((x) => x.pending_houses > 0)) throw forbidden('เบอร์นี้รอการอนุมัติจากเจ้าของบ้านหรือนิติบุคคล');
    throw Object.assign(notFound('ไม่พบเบอร์นี้ในโครงการ'), { unregistered: true, phone });
  }

  const hashSecret = (s) => crypto.createHmac('sha256', `${config.jwtSecret}:activation`).update(String(s)).digest('hex');
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const effectiveStatus = (a) => (['pending', 'approved'].includes(a.status) && new Date(a.expires_at) < new Date() ? 'expired' : a.status);

  /** คำขอของเครื่องนี้ — ตรวจรหัสลับ (ไม่บอกว่าคำขอมีอยู่จริงถ้ารหัสไม่ตรง) */
  async function ownActivation(requestId, secret) {
    const a = UUID_RE.test(String(requestId || '')) ? await activations.findById(requestId) : null;
    const ok = a && crypto.timingSafeEqual(Buffer.from(hashSecret(secret || '')), Buffer.from(a.secret_hash));
    if (!ok) throw notFound('ไม่พบคำขอ กรุณาส่งคำขอใหม่');
    return a;
  }
  /** อนุมัติการลงทะเบียน: สร้าง/ใช้บัญชีของเบอร์นี้ + เพิ่มเข้าบ้านตามสิทธิ์ที่นิติบุคคลเลือก */
  async function approveRegistration(manager, a, { house_id } = {}) {
    // ลงทะเบียนใหม่ผ่านหน้านี้ = เจ้าของบ้านเท่านั้น (พนักงานยืนยันตัวตนทางโทรศัพท์ก่อนอนุมัติ)
    // สมาชิก/ผู้เข้าชั่วคราว ให้เจ้าของบ้านเชิญเข้าบ้านเองภายหลัง
    const r = 'owner';
    let houseId = a.reg_house_id;
    if (house_id) {
      const h = UUID_RE.test(String(house_id)) ? await household.houseById(house_id) : null;
      if (!h || h.project_id !== a.reg_project_id) throw invalid('บ้านที่เลือกไม่ได้อยู่ในโครงการของคำขอ');
      await access.requireManagerOfHouse(manager, h.id);
      houseId = h.id;
    }
    if (!houseId) throw invalid('เลือกบ้านของผู้ลงทะเบียน');
    await access.requireManagerOfHouse(manager, houseId);
    let u = await household.findUserByPhone(variantsOf(a.phone));
    if (!u) u = await household.createPhoneUser(a.reg_name, a.phone, await hasher.hash(crypto.randomBytes(24).toString('base64url')));
    await household.upsertMembership(u.id, houseId, r);
    await activations.setUser(a.id, u.id, houseId);
    await audit.log(manager.id, `resident.register.approve.${r}`, u.id).catch(() => {});
  }

  async function managedActivation(user, id) {
    access.requireManagerRole(user);
    if (!UUID_RE.test(String(id || '')) || !(await activations.inScope(id, access.managerScope(user)))) throw notFound('ไม่พบคำขอ');
    return activations.findById(id);
  }

  function checkLock(u) {
    if (u.pin_locked_until && new Date(u.pin_locked_until) > new Date()) {
      const mins = Math.ceil((new Date(u.pin_locked_until) - Date.now()) / 60e3);
      throw locked(`กรอก PIN ผิดหลายครั้ง ลองใหม่ใน ${mins} นาที หรือกด "ลืม PIN" เพื่อขอตั้ง PIN ใหม่`);
    }
  }

  async function verifyPinOf(u, pin) {
    checkLock(u);
    if (!u.pin_hash) throw invalid('ยังไม่ได้ตั้ง PIN');
    if (await hasher.verify(String(pin || ''), u.pin_hash)) {
      await residentUsers.pinOk(u.id);
      return true;
    }
    const r = await residentUsers.pinFailed(u.id, PIN_LOCK_MIN, PIN_MAX_TRIES);
    const left = PIN_MAX_TRIES - r.pin_failed;
    if (left <= 0) throw locked(`กรอก PIN ผิด ${PIN_MAX_TRIES} ครั้ง ระบบล็อก ${PIN_LOCK_MIN} นาที หรือกด "ลืม PIN" เพื่อขอตั้ง PIN ใหม่`);
    throw unauthorized(`PIN ไม่ถูกต้อง เหลือ ${left} ครั้ง`);
  }

  return {
    normalizePhone,

    async start({ phone } = {}) {
      let found;
      try { found = await eligibleUser(phone); } catch (e) {
        // เบอร์ใหม่: ให้ลงทะเบียนเอง (ชื่อ + บ้านเลขที่) แล้วรอนิติบุคคลอนุมัติ
        if (e.unregistered && mode === 'approval') return { next: 'register', recovery: mode, phone: maskPhone(e.phone), consentRequired: true };
        throw e;
      }
      const { phone: p, user } = found;
      // ไม่ส่งชื่อกลับ — คนที่รู้แค่เบอร์จะไม่เห็นข้อมูลส่วนตัว
      return {
        next: user.pin_hash ? 'pin' : mode === 'otp' ? 'otp' : 'activate',
        recovery: mode, // วิธีตั้ง PIN ใหม่เมื่อลืม
        phone: maskPhone(p),
        consentRequired: await consent.needs(user.id),
      };
    },

    async requestOtp({ phone, purpose = 'login' } = {}, ip) {
      if (mode !== 'otp') throw forbidden('ระบบนี้ไม่ใช้ OTP ทาง SMS — กรุณาส่งคำขอเปิดใช้งานให้นิติบุคคลอนุมัติ');
      const { phone: p, user } = await eligibleUser(phone);
      const last = await otps.latest(p);
      if (last && Date.now() - new Date(last.created_at) < OTP_COOLDOWN_SEC * 1000) {
        const wait = OTP_COOLDOWN_SEC - Math.floor((Date.now() - new Date(last.created_at)) / 1000);
        throw tooMany(`ขอรหัสใหม่ได้ในอีก ${wait} วินาที`);
      }
      if ((await otps.countSince(p, new Date(Date.now() - 3600e3))) >= OTP_MAX_PER_HOUR) throw tooMany('ขอรหัสบ่อยเกินไป ลองใหม่ภายหลัง 1 ชั่วโมง');
      const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
      await otps.create({ phone: p, codeHash: hashCode(p, code), purpose: purpose === 'reset' ? 'reset' : 'login', expiresAt: new Date(Date.now() + OTP_TTL_SEC * 1000), ip });
      await sms.send(p, `รหัสยืนยัน Smart Home ของคุณคือ ${code} (ใช้ได้ 5 นาที) ห้ามบอกรหัสนี้กับผู้อื่น`);
      await audit.log(user.id, 'resident.otp.request', user.id).catch(() => {});
      return {
        sent: true, phone: maskPhone(p), expiresIn: OTP_TTL_SEC, cooldown: OTP_COOLDOWN_SEC, live: sms.live,
        ...(config.otpDevEcho ? { devCode: code } : {}),
      };
    },

    async verifyOtp({ phone, code, consents } = {}, meta = {}) {
      const { phone: p, user } = await eligibleUser(phone);
      const accept = await consent.precheck(user.id, consents); // ต้องยอมรับ PDPA ก่อน (ไม่เสียสิทธิ์กรอกรหัส)
      const otp = await otps.latest(p);
      if (!otp || otp.consumed_at || new Date(otp.expires_at) < new Date()) throw invalid('รหัสหมดอายุ กรุณาขอรหัสใหม่');
      if (otp.attempts >= OTP_MAX_ATTEMPTS) throw tooMany('กรอกรหัสผิดหลายครั้ง กรุณาขอรหัสใหม่');
      const ok = crypto.timingSafeEqual(Buffer.from(hashCode(p, String(code || '').trim())), Buffer.from(otp.code_hash));
      if (!ok) {
        const r = await otps.attempt(otp.id);
        throw invalid(`รหัสไม่ถูกต้อง เหลือ ${Math.max(0, OTP_MAX_ATTEMPTS - r.attempts)} ครั้ง`);
      }
      await otps.consume(otp.id);
      if (accept) await consent.apply(user.id, accept, meta); // บันทึกหลังยืนยันตัวตนด้วย SMS แล้ว
      await residentUsers.pinUnlock(user.id); // ยืนยันตัวตนด้วย SMS แล้ว ปลดล็อก PIN
      const setupToken = jwt.sign({ id: user.id, use: 'pin-setup' }, config.jwtSecret, { expiresIn: SETUP_TTL });
      return { setupToken, hasPin: !!user.pin_hash, name: firstName(user.name) };
    },

    async setupPin({ setupToken, pin } = {}) {
      let payload;
      try { payload = jwt.verify(String(setupToken || ''), config.jwtSecret); } catch { throw unauthorized('ขั้นตอนหมดเวลา กรุณาขอรหัส SMS ใหม่'); }
      if (payload.use !== 'pin-setup') throw unauthorized();
      const err = weakPin(String(pin || ''));
      if (err) throw invalid(err);
      const u = await residentUsers.findAuth(payload.id);
      if (!u || u.status !== 'active') throw unauthorized('บัญชีถูกระงับหรือไม่มีอยู่');
      // ใช้ได้ครั้งเดียว: ถ้าตั้ง PIN ไปแล้วหลังได้โทเคนนี้ ต้องยืนยัน SMS ใหม่
      if (u.pin_set_at && new Date(u.pin_set_at).getTime() / 1000 > payload.iat) throw unauthorized('ขั้นตอนนี้ใช้ไปแล้ว กรุณาขอรหัส SMS ใหม่');
      await residentUsers.setPin(u.id, await hasher.hash(String(pin)));
      await audit.log(u.id, 'resident.pin.set', u.id).catch(() => {});
      return session(u);
    },

    async loginPin({ phone, pin, consents } = {}, meta = {}) {
      const { user } = await eligibleUser(phone);
      const accept = await consent.precheck(user.id, consents);
      await verifyPinOf(user, pin);
      if (accept) await consent.apply(user.id, accept, meta);
      const u = await residentUsers.findAuth(user.id);
      await audit.log(u.id, 'resident.login', u.id).catch(() => {});
      return session(u);
    },

    /** ปลดล็อกหน้าจอเมื่อกลับมาเปิดแอป (มีโทเคนอยู่แล้ว) */
    async unlock(user, { pin } = {}) {
      const u = await residentUsers.findAuth(user.id);
      if (!u) throw unauthorized();
      await verifyPinOf(u, pin);
      return { ok: true };
    },

    async changePin(user, { current, next } = {}) {
      const u = await residentUsers.findAuth(user.id);
      await verifyPinOf(u, current);
      const err = weakPin(String(next || ''));
      if (err) throw invalid(err);
      if (String(next) === String(current)) throw invalid('PIN ใหม่ต้องไม่ซ้ำกับ PIN เดิม');
      await residentUsers.setPin(u.id, await hasher.hash(String(next)));
      await audit.log(u.id, 'resident.pin.change', u.id).catch(() => {});
      return { ok: true };
    },

    // ================= เปิดใช้งาน / ตั้ง PIN ใหม่ ผ่านการอนุมัติของหลังบ้าน =================

    /** ลูกบ้านส่งคำขอ → ได้รหัสลับ (เก็บไว้ในเครื่อง) + รหัสยืนยัน 4 หลัก (บอกนิติบุคคลตอนตรวจตัวตน) */
    async requestActivation({ phone, purpose, consents } = {}, meta = {}) {
      if (mode !== 'approval') throw forbidden('ระบบนี้ใช้การยืนยันด้วย SMS');
      const { phone: p, user } = await eligibleUser(phone);
      const accept = await consent.precheck(user.id, consents);
      if ((await activations.countSince(user.id, new Date(Date.now() - 86400e3))) >= ACT_MAX_PER_DAY) {
        throw tooMany('ส่งคำขอบ่อยเกินไป กรุณาติดต่อนิติบุคคลโดยตรง หรือลองใหม่พรุ่งนี้');
      }
      const kind = user.pin_hash && purpose === 'reset' ? 'reset' : user.pin_hash ? 'reset' : 'activate';
      await activations.cancelOpen(user.id); // ส่งใหม่ → คำขอเก่าของเบอร์นี้ใช้ไม่ได้อีก
      const secret = crypto.randomBytes(32).toString('base64url');
      const code = String(crypto.randomInt(0, 1e4)).padStart(4, '0');
      const row = await activations.create({
        userId: user.id, phone: p, purpose: kind, secretHash: hashSecret(secret), code,
        consents: accept ? { version: config.pdpaVersion, choice: accept } : null,
        ip: meta.ip, userAgent: String(meta.userAgent || '').slice(0, 300),
        expiresAt: new Date(Date.now() + ACT_PENDING_HOURS * 3600e3),
      });
      await audit.log(user.id, `resident.activation.request.${kind}`, row.id).catch(() => {});
      return { requestId: row.id, secret, code, purpose: kind, status: 'pending', expiresAt: row.expires_at, phone: maskPhone(p) };
    },

    /** รายชื่อโครงการ (สำหรับฟอร์มลงทะเบียน — ชื่ออย่างเดียว) */
    projects: () => household.publicProjects(),

    /** เบอร์ใหม่ลงทะเบียนเอง: ชื่อ + โครงการ + บ้านเลขที่ → นิติบุคคลตรวจและอนุมัติ (กำหนดสิทธิ์ในบ้าน) */
    async requestRegistration({ phone, name, project_id, unit_no, relation, consents } = {}, meta = {}) {
      if (mode !== 'approval') throw forbidden('ระบบนี้ยังไม่เปิดให้ลงทะเบียนเอง');
      const p = normalizePhone(phone);
      if (!p) throw invalid('กรอกเบอร์โทรศัพท์มือถือ 10 หลัก เช่น 0812345678');
      const existing = await residentUsers.findByPhone(variantsOf(p));
      if (existing.some((x) => x.active_houses > 0)) throw invalid('เบอร์นี้มีในระบบแล้ว กรุณาเข้าสู่ระบบตามปกติ');
      const nm = String(name || '').trim().replace(/\s+/g, ' ');
      if (nm.length < 2 || nm.length > 80) throw invalid('กรอกชื่อ-นามสกุล');
      const unit = String(unit_no || '').trim();
      if (!unit || unit.length > 20) throw invalid('กรอกบ้านเลขที่ / เลขแปลง');
      if (!UUID_RE.test(String(project_id || ''))) throw invalid('เลือกโครงการ');
      const projects = await household.publicProjects();
      if (!projects.some((x) => x.id === project_id)) throw invalid('เลือกโครงการ');
      const house = await household.houseOfUnit(project_id, unit);
      if (!house) throw invalid('ไม่พบบ้านเลขที่นี้ในโครงการ กรุณาตรวจอีกครั้ง หรือติดต่อนิติบุคคล');
      const c = consents || {};
      if (c.terms !== true || c.privacy !== true) throw Object.assign(invalid('กรุณาอ่านและยอมรับเงื่อนไขการใช้งานและประกาศความเป็นส่วนตัวก่อน'), { status: 428 });
      if ((await activations.countSinceByPhone(p, new Date(Date.now() - 86400e3))) >= ACT_MAX_PER_DAY) throw tooMany('ส่งคำขอบ่อยเกินไป กรุณาติดต่อนิติบุคคลโดยตรง หรือลองใหม่พรุ่งนี้');
      await activations.cancelOpenByPhone(p);
      const rel = ['owner', 'family', 'tenant'].includes(relation) ? relation : 'family';
      const secret = crypto.randomBytes(32).toString('base64url');
      const code = String(crypto.randomInt(0, 1e4)).padStart(4, '0');
      const choice = { terms: true, privacy: true, location: c.location === true, marketing: c.marketing === true };
      const row = await activations.create({
        userId: null, phone: p, purpose: 'register', secretHash: hashSecret(secret), code,
        consents: { version: config.pdpaVersion, choice }, ip: meta.ip, userAgent: String(meta.userAgent || '').slice(0, 300),
        expiresAt: new Date(Date.now() + ACT_PENDING_HOURS * 3600e3),
        reg: { name: nm, projectId: project_id, unitNo: house.unit_no, houseId: house.id, relation: rel },
      });
      return { requestId: row.id, secret, code, purpose: 'register', status: 'pending', expiresAt: row.expires_at, phone: maskPhone(p) };
    },

    /** ลูกบ้านเช็กสถานะคำขอ (ต้องมีรหัสลับของเครื่องที่ส่งคำขอ) */
    async activationStatus({ requestId, secret } = {}) {
      const a = await ownActivation(requestId, secret);
      return { status: effectiveStatus(a), purpose: a.purpose, code: a.verify_code, expiresAt: a.expires_at, reason: a.status === 'rejected' ? a.reason || null : null, phone: maskPhone(a.phone) };
    },

    async cancelActivation({ requestId, secret } = {}) {
      const a = await ownActivation(requestId, secret);
      await activations.cancel(a.id);
      return { ok: true };
    },

    /** อนุมัติแล้ว → ตั้ง PIN แล้วเข้าใช้งานได้ทันที */
    async completeActivation({ requestId, secret, pin } = {}, meta = {}) {
      const a = await ownActivation(requestId, secret);
      const st = effectiveStatus(a);
      if (st === 'pending') throw invalid('คำขอยังรอนิติบุคคลอนุมัติ');
      if (st !== 'approved') throw invalid('คำขอนี้ใช้ไม่ได้แล้ว กรุณาส่งคำขอใหม่');
      const err = weakPin(String(pin || ''));
      if (err) throw invalid(err);
      const u = await residentUsers.findAuth(a.user_id);
      if (!u || u.status !== 'active') throw forbidden('บัญชีถูกระงับ กรุณาติดต่อนิติบุคคล');
      if (!(await activations.complete(a.id))) throw invalid('คำขอนี้ใช้ไปแล้ว กรุณาส่งคำขอใหม่');
      await residentUsers.setPin(u.id, await hasher.hash(String(pin)));
      // ความยินยอมที่เลือกตอนส่งคำขอ — บันทึกเฉพาะถ้ายังเป็นฉบับเดียวกัน (ถ้าเปลี่ยนฉบับ แอปจะขอให้ยอมรับใหม่)
      if (a.consents?.choice && a.consents.version === config.pdpaVersion) await consent.apply(u.id, a.consents.choice, meta).catch(() => {});
      await audit.log(u.id, `resident.activation.complete.${a.purpose}`, a.id).catch(() => {});
      return session(await residentUsers.findAuth(u.id));
    },

    // ---- ฝั่งหลังบ้าน (แอดมิน: ทุกโครงการ · นิติบุคคล/ผู้พัฒนา: เฉพาะโครงการที่ดูแล)
    async listActivations(user, { status = 'pending', q = '', page = 1, size = 20 } = {}) {
      access.requireManagerRole(user);
      const st = ['pending', 'approved', 'rejected', 'completed', 'cancelled', 'expired', 'all'].includes(status) ? status : 'pending';
      const lim = Math.min(Math.max(Number(size) || 20, 1), 100);
      const pg = Math.max(Number(page) || 1, 1);
      await activations.expire();
      const r = await activations.list({ scope: access.managerScope(user), status: st, search: String(q || '').slice(0, 60), limit: lim, offset: (pg - 1) * lim });
      return { ...r, page: pg, size: lim };
    },
    async pendingActivations(user) {
      access.requireManagerRole(user);
      return { pending: await activations.countPending(access.managerScope(user)) };
    },
    async approveActivation(user, id, body = {}) {
      const { code } = body;
      const a = await managedActivation(user, id);
      if (effectiveStatus(a) !== 'pending') throw invalid('คำขอนี้ไม่ได้อยู่ในสถานะรออนุมัติแล้ว');
      // รหัส 4 หลักบนจอลูกบ้าน: ไม่บังคับแล้ว (เจ้าหน้าที่ยืนยันตัวตนทางโทรศัพท์ + ยืนยัน PIN ของตัวเองที่เส้นทาง API)
      // ถ้าส่งรหัสมา ยังตรวจเหมือนเดิม · ไม่ส่ง = อนุมัติได้ และบันทึกไว้ใน Audit log ว่าอนุมัติโดยไม่ใช้รหัส
      const given = String(code || '').replace(/\D/g, '');
      if (given && !/^\d{4}$/.test(given)) throw invalid('รหัสยืนยันต้องเป็นตัวเลข 4 หลัก');
      if (!given) await audit.log(user.id, 'resident.activation.approve_without_code', a.id).catch(() => {});
      else if (!crypto.timingSafeEqual(Buffer.from(given), Buffer.from(a.verify_code))) {
        const r = await activations.codeFailed(a.id, ACT_CODE_TRIES);
        await audit.log(user.id, 'resident.activation.code_failed', a.id).catch(() => {});
        if (r.status === 'rejected') throw invalid('กรอกรหัสผิดหลายครั้ง ระบบยกเลิกคำขอนี้แล้ว ให้ลูกบ้านส่งคำขอใหม่');
        throw invalid(`รหัสยืนยันไม่ตรงกับที่ขึ้นบนจอลูกบ้าน เหลือ ${ACT_CODE_TRIES - r.code_attempts} ครั้ง`);
      }
      if (a.purpose === 'register') await approveRegistration(user, a, body);
      const ok = await activations.approve(a.id, user.id, new Date(Date.now() + ACT_APPROVED_HOURS * 3600e3));
      if (!ok) throw invalid('คำขอนี้ไม่ได้อยู่ในสถานะรออนุมัติแล้ว');
      const fresh = await activations.findById(a.id);
      if (fresh.user_id) await residentUsers.pinUnlock(fresh.user_id);
      await audit.log(user.id, `resident.activation.approve.${a.purpose}`, a.id).catch(() => {});
      return { ok: true };
    },
    async rejectActivation(user, id, { reason } = {}) {
      const a = await managedActivation(user, id);
      const ok = await activations.reject(a.id, user.id, String(reason || '').trim().slice(0, 200) || null);
      if (!ok) throw invalid('คำขอนี้ไม่ได้อยู่ในสถานะรออนุมัติแล้ว');
      await audit.log(user.id, 'resident.activation.reject', a.id).catch(() => {});
      return { ok: true };
    },

    purge: async () => { await otps.purge(); await activations.expire(); await activations.purge(); },
  };
}
