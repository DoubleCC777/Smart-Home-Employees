import crypto from 'node:crypto';
import { forbidden, invalid, notFound, unauthorized } from '../domain/errors.js';
import { DEVICE_TYPES, isDeviceKind, patchSatisfied } from '../domain/deviceControl.js';
import { CONNECTORS, connectorCatalog, connectorOf } from './connectors/index.js';
import { sign } from './connectors/webhook.js';
import { listTuyaDevices } from './connectors/tuya.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEIGHT = { light: 2.6, ac: 2.3, curtain: 1.6, camera: 2.7, siren: 2.4, smoke: 2.7 };
const eqSecret = (a, b) => {
  const x = Buffer.from(String(a || '')); const y = Buffer.from(String(b || ''));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
};

/**
 * ตัวเชื่อมอุปกรณ์สมาร์ทโฮม (เพิ่มได้เรื่อยๆ ต่อบ้าน): Home Assistant · MQTT · Webhook/HTTP · ฮับในบ้าน
 * - เจ้าของบ้านเพิ่ม/แก้/ลบตัวเชื่อม นำเข้าอุปกรณ์ และเพิ่มอุปกรณ์เองได้ · สมาชิกดูรายการได้
 * - ค่าลับ (โทเคน รหัสผ่าน) เข้ารหัสไว้ ไม่ส่งกลับหน้าเว็บ · ที่อยู่ปลายทางต้องเป็นเครื่องบนอินเทอร์เน็ต (กัน SSRF)
 * - คำสั่งไปอุปกรณ์จริง: ส่งผ่านตัวเชื่อม → รอสถานะจริงกลับมาตรงกับที่สั่ง จึงยืนยัน (ไม่เดาว่าสำเร็จ)
 */
export function createIntegrationService({ integrations, smartDevices, smartCommands, rooms, access, audit, secretBox, net, control, config = {}, houses = null }) {
  const platform = { tuya: config.tuyaAccessId ? { accessId: config.tuyaAccessId, accessSecret: config.tuyaAccessSecret, region: config.tuyaRegion || 'us' } : null, tuyaBase: config.tuyaBaseOverride || '' };
  const lastPoll = new Map();
  const hubFound = new Map(); // integration id → อุปกรณ์ที่ฮับค้นเจอล่าสุด
  const pairs = new Map();    // hub_id → { code, secretHash, exp, claimed? } (รอเจ้าของบ้านกรอกรหัสจับคู่)
  const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;
  const normCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const sha = (x) => crypto.createHash('sha256').update(String(x)).digest('hex');
  const prunePairs = () => { const now = Date.now(); for (const [k, v] of pairs) if (v.exp < now) pairs.delete(k); };
  const live = new Map(); // integration id → { handle, promise } (การเชื่อมต่อค้างไว้ เช่น MQTT)

  const houseOf = (q) => {
    const id = String(q?.house_id || '');
    if (!UUID_RE.test(id)) throw invalid('ต้องระบุ house_id');
    return id;
  };
  const present = (row) => {
    const c = connectorOf(row.kind);
    return {
      id: row.id, kind: row.kind, name: row.name, label: c?.label || row.kind, icon: c?.icon || 'mdi-connection',
      status: row.status, last_error: row.last_error, last_sync_at: row.last_sync_at, devices: row.devices ?? undefined,
      config: row.config || {}, has_secret: !!row.secret, discover: !!c?.discover, manual: !!c?.manual,
      managed: row.config?.managed === '1',
    };
  };
  async function ownRow(user, id) {
    const row = UUID_RE.test(String(id)) ? await integrations.get(id) : null;
    if (!row) throw notFound('ไม่พบตัวเชื่อม');
    if ((await access.requireMember(user, row.house_id)) !== 'owner') throw forbidden('เฉพาะเจ้าของบ้านจัดการตัวเชื่อมอุปกรณ์ได้');
    return row;
  }
  const setOk = (row) => integrations.setStatus(row.id, 'ok', null).catch(() => {});
  const setErr = (row, m) => integrations.setStatus(row.id, 'error', m).catch(() => {});

  /** ข้อมูลที่ตัวเชื่อมใช้ทำงาน (รวมค่าลับที่ถอดรหัสแล้ว — อยู่ในหน่วยความจำเท่านั้น) */
  function ctxFor(row) {
    return {
      id: row.id,
      config: { ...(row.config || {}), ...secretBox.open(row.secret) },
      net,
      platform,
      found: hubFound.get(row.id) || [],
      satisfied: patchSatisfied,
      report: (ext, state, online) => { onReport(row, ext, state, online).catch(() => {}); },
      ok: () => setOk(row),
      error: (m) => setErr(row, m),
    };
  }
  async function onReport(row, ext, state, online) {
    const d = await smartDevices.byExternal(row.id, String(ext));
    if (d) await control.reportState(d.id, state, online);
  }
  async function ensureLive(row) {
    const c = connectorOf(row.kind);
    if (!c?.persistent) return null;
    let l = live.get(row.id);
    if (!l) {
      l = { promise: c.connect(ctxFor(row)).then((h) => { l.handle = h; setOk(row); return h; }).catch((e) => { live.delete(row.id); setErr(row, e.message); throw e; }) };
      live.set(row.id, l);
    }
    return l.handle || l.promise;
  }
  async function stopLive(id) {
    const l = live.get(id); live.delete(id);
    if (l) { try { await (l.handle || (await l.promise.catch(() => null)))?.close(); } catch { /* ปิดไม่ได้ก็ข้าม */ } }
  }

  function readFields(c, body, prevConfig = {}, prevSecret = {}) {
    const config = { ...prevConfig }; const secret = { ...prevSecret };
    for (const f of c.fields) {
      const raw = body?.config?.[f.key];
      const v = raw == null ? '' : String(raw).trim().slice(0, 500);
      if (f.secret) { if (v) secret[f.key] = v; else if (f.required && !secret[f.key]) throw invalid(`กรอก ${f.label}`); continue; }
      if (!v) { if (f.required) throw invalid(`กรอก ${f.label}`); delete config[f.key]; continue; }
      if (f.type === 'url') { try { new URL(v); } catch { throw invalid(`${f.label} ไม่ใช่ URL ที่ถูกต้อง`); } }
      if (f.type === 'select' && !f.options.some(([k]) => k === v)) throw invalid(`${f.label} ไม่ถูกต้อง`);
      config[f.key] = v;
    }
    return { config, secret };
  }

  async function placeIn(houseId, roomId, kind) {
    const room = roomId ? (await rooms.list(houseId)).find((r) => r.id === roomId) : null;
    if (roomId && !room) throw invalid('ไม่พบห้องนี้ในบ้าน');
    const y = HEIGHT[kind] ?? 1.0;
    if (room) return { roomId: room.id, x: room.x + room.w * (0.3 + Math.random() * 0.4), y, z: room.z + room.d * (0.3 + Math.random() * 0.4) };
    return { roomId: null, x: -0.3, y, z: -0.3 };
  }

  return {
    catalog: () => connectorCatalog().map((c) => (c.kind === 'tuya' ? { ...c, managed_available: !!platform.tuya } : c)),
    types: () => Object.entries(DEVICE_TYPES).map(([kind, t]) => ({ kind, label: t.label, sensor: !!t.sensor, controls: t.controls ? Object.keys(t.controls) : [] })),

    async list(user, q) {
      const houseId = houseOf(q);
      await access.requireMember(user, houseId);
      return (await integrations.list(houseId)).map(present);
    },

    async create(user, q, body = {}) {
      const houseId = houseOf(q);
      if ((await access.requireMember(user, houseId)) !== 'owner') throw forbidden('เฉพาะเจ้าของบ้านเพิ่มตัวเชื่อมอุปกรณ์ได้');
      const c = connectorOf(body.kind);
      if (!c) throw invalid('ไม่รู้จักตัวเชื่อมชนิดนี้');
      if ((await integrations.list(houseId)).length >= 20) throw invalid('ตัวเชื่อมได้สูงสุด 20 ตัวต่อบ้าน');
      const name = String(body.name || c.label).trim().slice(0, 60) || c.label;
      const { config, secret } = readFields(c, body);
      let once = null;
      if (c.generatedSecret) { secret[c.generatedSecret] = crypto.randomBytes(24).toString('base64url'); once = secret[c.generatedSecret]; }
      // ทดสอบก่อนบันทึก (ยกเว้นตัวที่รอฝั่งบ้านมาหาเรา)
      const row0 = { id: crypto.randomUUID(), kind: c.kind, config, secret: secretBox.seal(secret) };
      if (c.persistent) { const h = await c.connect(ctxFor(row0)); await h.close(); } else if (c.test && !c.generatedSecret) await c.test(ctxFor(row0)); // ตัวที่ใช้รหัสลับที่ระบบสร้าง ทดสอบหลังผู้ใช้นำรหัสไปตั้งแล้ว
      const row = await integrations.create({ houseId, kind: c.kind, name, config, secret: secretBox.seal(secret), userId: user.id });
      await integrations.setStatus(row.id, c.kind === 'hub' || c.kind === 'webhook' ? 'new' : 'ok', null);
      await audit.log(user.id, `integration.create.${c.kind}`, row.id).catch(() => {});
      if (c.persistent) ensureLive(row).catch(() => {});
      return {
        ...present({ ...row, status: 'ok' }),
        // แสดงครั้งเดียว — ระบบเก็บแบบเข้ารหัส ดูซ้ำไม่ได้
        once: once ? { secret: once, report_path: `/api/integrations/${row.id}/report`, ...(c.kind === 'hub' ? { pending_path: `/api/integrations/${row.id}/hub/pending`, ack_path: `/api/integrations/${row.id}/hub/ack` } : {}) } : null,
      };
    },

    async update(user, id, body = {}) {
      const row = await ownRow(user, id);
      const c = connectorOf(row.kind);
      if (row.config?.managed === '1') { // ตั้งค่าโดยทีมงานโครงการ — เจ้าของบ้านเปลี่ยนได้แค่ชื่อ
        const next = await integrations.update(row.id, { name: String(body.name || row.name).trim().slice(0, 60) || row.name, config: row.config, secret: row.secret });
        return present(next);
      }
      const { config, secret } = readFields(c, body, row.config, secretBox.open(row.secret));
      const name = String(body.name || row.name).trim().slice(0, 60) || row.name;
      const next = await integrations.update(row.id, { name, config, secret: secretBox.seal(secret) });
      if (c.persistent) { await stopLive(row.id); ensureLive(next).catch(() => {}); }
      await audit.log(user.id, 'integration.update', row.id).catch(() => {});
      return present(next);
    },

    async remove(user, id) {
      const row = await ownRow(user, id);
      await stopLive(row.id);
      await integrations.remove(row.id); // อุปกรณ์ของตัวเชื่อมนี้ถูกลบตาม
      await audit.log(user.id, 'integration.delete', row.id).catch(() => {});
      return { ok: true };
    },

    async test(user, id) {
      const row = await ownRow(user, id);
      const c = connectorOf(row.kind);
      try {
        if (c.persistent) { await stopLive(row.id); await ensureLive(row); return { ok: true, message: 'เชื่อมต่อ Broker สำเร็จ' }; }
        const r = await c.test(ctxFor(row));
        await setOk(row);
        return r;
      } catch (e) { await setErr(row, e.message); throw e; }
    },

    /** อุปกรณ์ที่พบผ่านตัวเชื่อม (ติ๊กเลือกนำเข้า) */
    async discover(user, id) {
      const row = await ownRow(user, id);
      const c = connectorOf(row.kind);
      if (!c.discover) throw invalid('ตัวเชื่อมนี้ค้นหาอุปกรณ์อัตโนมัติไม่ได้ — เพิ่มอุปกรณ์เอง');
      let items;
      try { items = c.persistent ? await (await ensureLive(row)).discover() : await c.discover(ctxFor(row)); await setOk(row); }
      catch (e) { await setErr(row, e.message); throw e; }
      const have = new Set((await smartDevices.listByIntegration(row.id)).map((d) => d.external_id));
      return items.slice(0, 500).map((x) => ({ ...x, imported: have.has(x.external_id), label: DEVICE_TYPES[x.kind]?.label || x.kind }));
    },

    /** นำเข้าหลายอุปกรณ์ / เพิ่มอุปกรณ์เอง (รหัสอุปกรณ์ในระบบปลายทาง + ชนิด + ห้อง) */
    async importDevices(user, id, body = {}) {
      const row = await ownRow(user, id);
      const items = Array.isArray(body.items) ? body.items.slice(0, 200) : [];
      if (!items.length) throw invalid('ยังไม่ได้เลือกอุปกรณ์');
      const existing = new Set((await smartDevices.listByIntegration(row.id)).map((d) => d.external_id));
      const out = [];
      for (const it of items) {
        const ext = String(it.external_id || '').trim().slice(0, 200);
        if (!ext) throw invalid('ต้องมีรหัสอุปกรณ์');
        if (existing.has(ext)) continue;
        if (!isDeviceKind(it.kind)) throw invalid(`ไม่รู้จักชนิดอุปกรณ์ "${it.kind}"`);
        const name = String(it.name || ext).trim().slice(0, 60) || ext;
        const p = await placeIn(row.house_id, it.room_id || null, it.kind);
        const d = await smartDevices.createLinked(row.house_id, { ...p, kind: it.kind, name, state: it.state && typeof it.state === 'object' ? it.state : {}, online: it.online !== false, integration: row.kind, integrationId: row.id, externalId: ext });
        existing.add(ext); out.push(d.id);
      }
      await audit.log(user.id, 'integration.import', row.id).catch(() => {});
      if (connectorOf(row.kind)?.persistent) ensureLive(row).catch(() => {});
      return { imported: out.length };
    },

    async updateDevice(user, deviceId, body = {}) {
      const d = UUID_RE.test(String(deviceId)) ? await smartDevices.findById(deviceId) : null;
      if (!d) throw notFound('ไม่พบอุปกรณ์');
      if ((await access.requireMember(user, d.house_id)) !== 'owner') throw forbidden('เฉพาะเจ้าของบ้าน');
      const name = String(body.name ?? d.name).trim().slice(0, 60) || d.name;
      let roomId = d.room_id; let pos = null;
      if (body.room_id !== undefined && body.room_id !== d.room_id) { const p = await placeIn(d.house_id, body.room_id || null, d.kind); roomId = p.roomId; pos = { x: p.x, z: p.z }; }
      return smartDevices.rename(d.id, name, roomId, pos);
    },

    async removeDevice(user, deviceId) {
      const d = UUID_RE.test(String(deviceId)) ? await smartDevices.findById(deviceId) : null;
      if (!d) throw notFound('ไม่พบอุปกรณ์');
      if ((await access.requireMember(user, d.house_id)) !== 'owner') throw forbidden('เฉพาะเจ้าของบ้าน');
      if (d.camera_device_id) throw invalid('กล้องของโครงการลบที่นี่ไม่ได้ — ติดต่อนิติบุคคล');
      await smartDevices.remove(d.id);
      await audit.log(user.id, 'resident.device.delete', d.id).catch(() => {});
      return { ok: true };
    },

    /** ส่งคำสั่งไปอุปกรณ์จริง (เรียกจาก residentControlService) */
    async dispatch(d, patch, commandId) {
      const row = await integrations.get(d.integration_id);
      const c = row && connectorOf(row.kind);
      if (!c) return control.finishCommand(commandId, false, 'ไม่พบตัวเชื่อมของอุปกรณ์นี้');
      try {
        if (c.persistent) {
          const h = await ensureLive(row);
          await h.publish(d.external_id, patch); // ยืนยันเมื่ออุปกรณ์รายงานสถานะตรงกับที่สั่ง (reportState)
          return;
        }
        const r = await c.send(ctxFor(row), d, patch, commandId);
        if (r?.confirmed) await control.finishCommand(commandId, true, 'อุปกรณ์ยืนยันแล้ว', r.state);
        else if (r?.failed) await control.finishCommand(commandId, false, r.message);
      } catch (e) {
        await setErr(row, e.message);
        await control.finishCommand(commandId, false, e.message);
      }
    },

    /** อ่านสถานะจากระบบที่ดึงได้ (Home Assistant) เป็นรอบ */
    async pollAll() {
      for (const row of await integrations.allOfKinds(Object.values(CONNECTORS).filter((c) => c.poll).map((c) => c.kind))) {
        const every = connectorOf(row.kind).pollEveryMs || 0;
        if (every && Date.now() - (lastPoll.get(row.id) || 0) < every - 2000) continue;
        lastPoll.set(row.id, Date.now());
        const devs = await smartDevices.listByIntegration(row.id);
        if (!devs.length) continue;
        try {
          const all = await connectorOf(row.kind).readAll(ctxFor(row));
          const byId = new Map(all.map((x) => [x.external_id, x]));
          for (const d of devs) {
            const m = byId.get(d.external_id);
            if (!m) { if (d.online) await control.reportState(d.id, null, false); continue; }
            const changed = Object.entries(m.state).some(([k, v]) => JSON.stringify(d.state?.[k]) !== JSON.stringify(v)) || d.online !== m.online;
            if (changed) await control.reportState(d.id, m.state, m.online);
          }
          await setOk(row);
        } catch (e) { await setErr(row, e.message); }
      }
    },
    async startAll() {
      for (const row of await integrations.allOfKinds(Object.values(CONNECTORS).filter((c) => c.persistent).map((c) => c.kind))) ensureLive(row).catch(() => {});
    },
    async stopAll() { for (const id of [...live.keys()]) await stopLive(id); },

    // ---------- บัญชี Smart Life/Tuya ของโครงการ (แอดมินจับคู่บัญชีแอปกับบ้าน)
    tuyaStatus(user) { access.requireAdmin(user); return { configured: !!platform.tuya, region: platform.tuya?.region || null }; },
    async tuyaAccounts(user) {
      access.requireAdmin(user);
      if (!platform.tuya) throw invalid('ยังไม่ได้ตั้งค่า TUYA_ACCESS_ID / TUYA_ACCESS_SECRET ของโครงการ');
      const devs = await listTuyaDevices({ config: { managed: '1' }, platform, net });
      const assigned = await integrations.managedTuya();
      const byUid = new Map();
      for (const d of devs) {
        const a = byUid.get(d.uid) || { uid: d.uid, devices: 0, online: 0, names: [] };
        a.devices += 1; if (d.online) a.online += 1; if (a.names.length < 6) a.names.push(d.name);
        byUid.set(d.uid, a);
      }
      for (const x of assigned) if (!byUid.has(x.uid)) byUid.set(x.uid, { uid: x.uid, devices: 0, online: 0, names: [] });
      return [...byUid.values()].map((a) => ({ ...a, houses: assigned.filter((x) => x.uid === a.uid).map((x) => ({ integration_id: x.id, house_id: x.house_id, unit_no: x.unit_no, project: x.project })) }));
    },
    async tuyaAssign(user, body = {}) {
      access.requireAdmin(user);
      if (!platform.tuya) throw invalid('ยังไม่ได้ตั้งค่าบัญชี Tuya ของโครงการ');
      const uid = String(body.uid || '').trim();
      const houseId = String(body.house_id || '');
      if (!uid || uid.length > 80) throw invalid('ต้องระบุ UID ของบัญชีแอป');
      if (!UUID_RE.test(houseId) || (houses && !(await houses.houseExists(houseId)))) throw invalid('ไม่พบบ้านนี้');
      if ((await integrations.managedTuya()).some((x) => x.uid === uid && x.house_id === houseId)) throw invalid('บัญชีนี้ผูกกับบ้านนี้อยู่แล้ว');
      const row = await integrations.create({ houseId, kind: 'tuya', name: String(body.name || 'Smart Life').slice(0, 60), config: { managed: '1', uid }, secret: secretBox.seal({}), userId: user.id });
      await integrations.setStatus(row.id, 'ok', null);
      await audit.log(user.id, 'integration.tuya.assign', row.id).catch(() => {});
      return { ok: true, integration_id: row.id };
    },
    async tuyaUnassign(user, integrationId) {
      access.requireAdmin(user);
      const row = UUID_RE.test(String(integrationId)) ? await integrations.get(integrationId) : null;
      if (!row || row.kind !== 'tuya' || row.config?.managed !== '1') throw notFound('ไม่พบการผูกบัญชีนี้');
      await integrations.remove(row.id);
      await audit.log(user.id, 'integration.tuya.unassign', row.id).catch(() => {});
      return { ok: true };
    },

    // ---------- จับคู่กล่องฮับด้วยรหัส 6 ตัว (กล่องแสดงรหัส → เจ้าของบ้านกรอกในเว็บ → กล่องได้โทเคนอัตโนมัติ)
    hubAnnounce(body = {}) {
      prunePairs();
      const hubId = String(body.hub_id || ''); const secret = String(body.secret || ''); const code = normCode(body.code);
      if (!/^[A-Za-z0-9_-]{16,64}$/.test(hubId) || secret.length < 32 || secret.length > 128 || !CODE_RE.test(code)) throw invalid('ข้อมูลจับคู่ไม่ถูกต้อง');
      const cur = pairs.get(hubId);
      if (cur && cur.secretHash !== sha(secret)) throw forbidden();
      for (const [k, v] of pairs) if (k !== hubId && v.code === code) throw Object.assign(new Error('รหัสซ้ำ สุ่มใหม่'), { status: 409 });
      if (pairs.size > 5000 && !cur) throw Object.assign(new Error('busy'), { status: 503 });
      pairs.set(hubId, { ...(cur || {}), code, secretHash: sha(secret), exp: Date.now() + 30 * 60_000, model: String(body.model || '').slice(0, 60) });
      return { ok: true, expires_in: 1800 };
    },
    hubPairStatus(q = {}) {
      const p = pairs.get(String(q.hub_id || ''));
      if (!p || p.secretHash !== sha(q.secret || '')) throw notFound('not found');
      if (!p.claimed) return { status: 'waiting' };
      pairs.delete(String(q.hub_id));
      return { status: 'claimed', ...p.claimed };
    },
    async hubClaim(user, q, body = {}) {
      const houseId = houseOf(q);
      if ((await access.requireMember(user, houseId)) !== 'owner') throw forbidden('เฉพาะเจ้าของบ้านจับคู่กล่องฮับได้');
      prunePairs();
      const code = normCode(body.code);
      const entry = [...pairs.entries()].find(([, v]) => v.code === code && !v.claimed);
      if (!CODE_RE.test(code) || !entry) throw invalid('ไม่พบรหัสนี้ — ตรวจว่ากล่องฮับเปิดอยู่และต่ออินเทอร์เน็ตแล้ว แล้วกรอกรหัสบนหน้าจอกล่องอีกครั้ง');
      const tokenValue = crypto.randomBytes(24).toString('base64url');
      const row = await integrations.create({ houseId, kind: 'hub', name: String(body.name || 'กล่องฮับในบ้าน').trim().slice(0, 60) || 'กล่องฮับในบ้าน', config: { paired: '1', model: entry[1].model || '' }, secret: secretBox.seal({ hub_token: tokenValue }), userId: user.id });
      await integrations.setStatus(row.id, 'new', null);
      entry[1].claimed = { integration_id: row.id, token: tokenValue };
      entry[1].exp = Date.now() + 10 * 60_000;
      await audit.log(user.id, 'integration.hub.pair', row.id).catch(() => {});
      return present(row);
    },
    async hubDiscovered(id, headers, body = {}) {
      const row = UUID_RE.test(String(id)) ? await integrations.get(id) : null;
      if (!row || row.kind !== 'hub' || !eqSecret(String(headers.authorization || '').replace(/^Bearer\s+/i, ''), secretBox.open(row.secret).hub_token)) throw unauthorized();
      const list = (Array.isArray(body.devices) ? body.devices : []).slice(0, 300).flatMap((d) => {
        const ext = String(d?.external_id || '').slice(0, 200);
        if (!ext) return [];
        return [{ external_id: ext, name: String(d.name || ext).slice(0, 60), kind: isDeviceKind(d.kind) ? d.kind : 'other', state: d.state && typeof d.state === 'object' ? d.state : {}, online: d.online !== false, via: String(d.via || '').slice(0, 30) }];
      });
      hubFound.set(row.id, list);
      await setOk(row);
      return { ok: true, count: list.length };
    },

    // ---------- ปลายทางที่ระบบในบ้านเรียกเข้ามา (ไม่ใช้บัญชีผู้ใช้ — ใช้รหัสลับ/โทเคนของตัวเชื่อม)
    async inboundReport(id, headers, rawBody, body) {
      const row = UUID_RE.test(String(id)) ? await integrations.get(id) : null;
      if (!row || !['webhook', 'hub'].includes(row.kind)) throw notFound('not found');
      const sec = secretBox.open(row.secret);
      const bearer = String(headers.authorization || '').replace(/^Bearer\s+/i, '');
      const okSig = row.kind === 'webhook' && eqSecret(String(headers['x-signature'] || ''), sign(sec.webhook_secret, rawBody || ''));
      const okTok = (row.kind === 'hub' && eqSecret(bearer, sec.hub_token)) || (row.kind === 'webhook' && eqSecret(bearer, sec.webhook_secret));
      if (!okSig && !okTok) throw unauthorized();
      const list = Array.isArray(body?.reports) ? body.reports : [body];
      let n = 0;
      for (const r of list.slice(0, 200)) {
        if (!r || typeof r !== 'object') continue;
        const d = r.device ? await smartDevices.byExternal(row.id, String(r.device)) : null;
        if (d && (r.state || r.online !== undefined)) { await control.reportState(d.id, r.state && typeof r.state === 'object' ? r.state : null, r.online !== false); n++; }
        if (r.command_id && UUID_RE.test(String(r.command_id)) && d) {
          const c = (await smartCommands.pendingForDevice(d.id)).find((x) => x.id === r.command_id);
          if (c) await control.finishCommand(c.id, r.ok !== false, r.message ? String(r.message).slice(0, 200) : null, r.state);
        }
      }
      await setOk(row);
      return { ok: true, updated: n };
    },
    async hubPending(id, headers) {
      const row = UUID_RE.test(String(id)) ? await integrations.get(id) : null;
      if (!row || row.kind !== 'hub' || !eqSecret(String(headers.authorization || '').replace(/^Bearer\s+/i, ''), secretBox.open(row.secret).hub_token)) throw unauthorized();
      await setOk(row);
      return (await smartCommands.pendingForIntegration(row.id)).map((c) => ({ id: c.id, device: c.external_id, patch: c.patch, created_at: c.created_at }));
    },
    async hubAck(id, headers, body = {}) {
      const row = UUID_RE.test(String(id)) ? await integrations.get(id) : null;
      if (!row || row.kind !== 'hub' || !eqSecret(String(headers.authorization || '').replace(/^Bearer\s+/i, ''), secretBox.open(row.secret).hub_token)) throw unauthorized();
      const pend = await smartCommands.pendingForIntegration(row.id);
      const c = pend.find((x) => x.id === body.command_id);
      if (!c) throw notFound('ไม่พบคำสั่งที่รอ (อาจหมดเวลาแล้ว)');
      await control.finishCommand(c.id, body.ok !== false, body.message ? String(body.message).slice(0, 200) : null, body.state);
      return { ok: true };
    },
  };
}
