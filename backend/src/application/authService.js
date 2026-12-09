import { forbidden, invalid, tooMany, unauthorized } from '../domain/errors.js';

export const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, phone: u.phone ?? null, platform_role: u.platform_role, must_change_password: !!u.must_change_password, has_pin: u.has_pin ?? !!u.pin_hash });
// รหัสผ่านใหม่: ยาว ≥ 8 มีทั้งตัวอักษรและตัวเลข และไม่ใช่รหัสยอดนิยม
const COMMON = new Set(['password1', 'password123', '12345678a', 'qwerty123', 'abc12345', 'admin1234', 'a1234567', 'iloveyou1']);
const strongEnough = (p) => { const s = String(p || ''); return s.length >= 8 && s.length <= 200 && /[A-Za-zก-ฮ]/.test(s) && /[0-9]/.test(s) && !COMMON.has(s.toLowerCase()); };
export const MAX_LOGIN_FAILS = 5;
export const LOCK_MINUTES = 15;
const PIN = /^[0-9]{6}$/;
export const MAX_PIN_FAILS = 5;

export function createAuthService({ users, hasher, tokens, audit }) {
  let dummy; const dummyHash = () => (dummy ??= hasher.hash('dummy-password-for-timing'));
  const session = (u) => ({ token: tokens.signUser(u), user: publicUser(u) });
  // ตรวจสถานะบัญชีทุกคำขอ (ระงับแล้วใช้ต่อไม่ได้ทันที) — แคช 30 วินาทีลดภาระฐานข้อมูล
  const cache = new Map();
  return {
    // ไม่มีการสมัครสมาชิกเอง: บัญชีสร้างโดยผู้ดูแล — ผู้ใช้เข้าด้วยอีเมล+รหัสผ่านครั้งแรก แล้วตั้ง PIN
    async login({ email, password } = {}) {
      const u = await users.findByEmail(String(email || '').trim().toLowerCase());
      if (!u) { await hasher.verify(String(password || ''), await dummyHash()); throw unauthorized('อีเมลหรือรหัสผ่านไม่ถูกต้อง'); } // เวลาตอบใกล้เคียงกัน กันเดาว่ามีอีเมลนี้หรือไม่
      if (u.locked_until && new Date(u.locked_until) > new Date()) {
        throw tooMany(`ใส่รหัสผ่านผิดหลายครั้ง บัญชีถูกล็อกชั่วคราว ลองใหม่ในอีก ${Math.max(1, Math.ceil((new Date(u.locked_until) - Date.now()) / 60000))} นาที`);
      }
      if (!(await hasher.verify(String(password || ''), u.password_hash))) {
        const r = await users.loginFailed(u.id, MAX_LOGIN_FAILS, LOCK_MINUTES);
        if (r && r.login_fails >= MAX_LOGIN_FAILS) { await audit.log(u.id, 'auth.locked', u.id); throw tooMany(`ใส่รหัสผ่านผิดครบ ${MAX_LOGIN_FAILS} ครั้ง บัญชีถูกล็อก ${LOCK_MINUTES} นาที`); }
        throw unauthorized('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
      }
      if (u.status === 'suspended') throw forbidden('บัญชีนี้ถูกระงับ กรุณาติดต่อผู้ดูแลระบบ');
      await users.touchLogin(u.id);
      return session(u);
    },
    /** เข้าสู่ระบบด้วย PIN (หลังเคยเข้าด้วยรหัสผ่านและตั้ง PIN แล้ว) — ผิดครบ MAX_PIN_FAILS ครั้งจะล็อกจนกว่าจะเข้าด้วยรหัสผ่าน */
    async pinLogin({ email, pin } = {}) {
      const bad = () => unauthorized('PIN ไม่ถูกต้อง');
      const u = await users.findByEmail(String(email || '').trim().toLowerCase());
      if (!u || !u.pin_hash || !PIN.test(String(pin || ''))) throw bad();
      if (u.status === 'suspended') throw forbidden('บัญชีนี้ถูกระงับ กรุณาติดต่อผู้ดูแลระบบ');
      if ((u.pin_fails || 0) >= MAX_PIN_FAILS) throw forbidden('PIN ถูกล็อก กรุณาเข้าสู่ระบบด้วยอีเมลและรหัสผ่าน');
      if (!(await hasher.verify(String(pin), u.pin_hash))) {
        const n = await users.pinFailed(u.id);
        if (n >= MAX_PIN_FAILS) await audit.log(u.id, 'auth.pin.locked', u.id);
        if (n >= MAX_PIN_FAILS) throw forbidden('PIN ผิดเกินกำหนด ถูกล็อกแล้ว กรุณาเข้าสู่ระบบด้วยอีเมลและรหัสผ่าน');
        throw unauthorized(`PIN ไม่ถูกต้อง (เหลืออีก ${MAX_PIN_FAILS - n} ครั้ง)`);
      }
      await users.touchLogin(u.id);
      return session(u);
    },
    /**
     * ยืนยันตัวตนด้วย PIN ก่อนทำรายการสำคัญ (เช่น ดาวน์โหลด/ลบไฟล์สำรอง)
     * ใช้ PIN เดียวกับตอนเข้าสู่ระบบ และนับครั้งที่ผิดร่วมกัน — ผิดครบ MAX_PIN_FAILS ครั้งจะล็อก PIN
     * ตอบ 400/403 ไม่ใช่ 401 เพื่อไม่ให้หน้าเว็บตีความว่าเซสชันหมดอายุแล้วเด้งออกจากระบบ
     */
    async verifyPin(user, pin) {
      const u = await users.findAuth(user.id);
      if (!u?.pin_hash) throw invalid('ยังไม่ได้ตั้ง PIN — ตั้งได้ที่หน้า "บัญชีของฉัน"');
      if ((u.pin_fails || 0) >= MAX_PIN_FAILS) throw forbidden('PIN ถูกล็อก กรุณาออกจากระบบแล้วเข้าใหม่ด้วยอีเมลและรหัสผ่าน');
      if (!PIN.test(String(pin || ''))) throw invalid('กรอก PIN ตัวเลข 6 หลัก');
      if (!(await hasher.verify(String(pin), u.pin_hash))) {
        const n = await users.pinFailed(u.id);
        if (n >= MAX_PIN_FAILS) { await audit.log(u.id, 'auth.pin.locked', u.id); throw forbidden('PIN ผิดเกินกำหนด ถูกล็อกแล้ว กรุณาเข้าสู่ระบบใหม่ด้วยอีเมลและรหัสผ่าน'); }
        throw invalid(`PIN ไม่ถูกต้อง (เหลืออีก ${MAX_PIN_FAILS - n} ครั้ง)`);
      }
      if (u.pin_fails) await users.pinReset(u.id);
      return true;
    },
    /** ตั้ง/เปลี่ยน PIN 6 หลัก — ต้องยืนยันด้วยรหัสผ่านทุกครั้ง */
    async setPin(user, { pin, password, currentPin } = {}) {
      if (!PIN.test(String(pin || ''))) throw invalid('PIN ต้องเป็นตัวเลข 6 หลัก');
      // เปลี่ยน PIN: ยืนยันด้วย PIN เดิม (ผิดครบ 5 ครั้งล็อก) — หรือใช้รหัสผ่านแทนถ้าลืม PIN / ตั้งครั้งแรก
      if (currentPin !== undefined && currentPin !== null && currentPin !== '') await this.verifyPin(user, currentPin);
      else {
        const u = await users.findAuth(user.id);
        if (!(await hasher.verify(String(password || ''), u.password_hash))) throw invalid('รหัสผ่านไม่ถูกต้อง');
      }
      // PIN ใหม่ต้องไม่ซ้ำกับ PIN เดิม (ตรวจกับค่าที่เก็บไว้จริง ทั้งกรณียืนยันด้วย PIN และด้วยรหัสผ่าน)
      const cur = await users.findAuth(user.id);
      if (cur?.pin_hash && (await hasher.verify(String(pin), cur.pin_hash))) throw invalid('PIN ใหม่ต้องไม่ซ้ำกับ PIN เดิม');
      await users.setPin(user.id, await hasher.hash(String(pin)));
      await audit.log(user.id, 'user.pin.set', user.id);
      return { ok: true };
    },
    async verifySession(payload) {
      const hit = cache.get(payload.id);
      if (hit && hit.until > Date.now()) return hit.user;
      const u = await users.findSession(payload.id);
      if (!u || u.status !== 'active') throw unauthorized('บัญชีถูกระงับหรือไม่มีอยู่');
      // โทเคนที่ออกก่อนเปลี่ยน/รีเซ็ตรหัสผ่านใช้ไม่ได้อีก
      if (u.sessions_valid_after && payload.iat && payload.iat * 1000 < new Date(u.sessions_valid_after).getTime() - 1000) throw unauthorized('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
      const user = { id: u.id, role: u.platform_role };
      cache.set(payload.id, { user, until: Date.now() + 30e3 });
      return user;
    },
    forget: (id) => cache.delete(id),
    async me(user) { return publicUser(await users.findById(user.id)); },
    async updateMe(user, { name, phone } = {}) {
      if (name !== undefined && !String(name).trim()) throw invalid('ต้องมีชื่อ');
      const u = await users.update(user.id, { ...(name !== undefined ? { name: String(name).trim().slice(0, 80) } : {}), ...(phone !== undefined ? { phone: String(phone).slice(0, 30) || null } : {}) });
      return publicUser(u);
    },
    async changePassword(user, { current, next } = {}) {
      const u = await users.findAuth(user.id);
      if (!(await hasher.verify(String(current || ''), u.password_hash))) throw invalid('รหัสผ่านปัจจุบันไม่ถูกต้อง');
      if (String(next || '') === String(current || '') || (await hasher.verify(String(next || ''), u.password_hash))) throw invalid('รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม');
      if (!strongEnough(next)) throw invalid('รหัสผ่านใหม่ต้องยาวอย่างน้อย 8 ตัว มีทั้งตัวอักษรและตัวเลข และไม่ใช่รหัสที่เดาง่าย');
      await users.setPassword(user.id, await hasher.hash(next), false);
      cache.delete(user.id);
      await audit.log(user.id, 'user.password.change', user.id);
      return { ok: true };
    },
  };
}
