import { forbidden, invalid, notFound } from '../domain/errors.js';
import { controllable, describePatch, patchSatisfied, validatePatch } from '../domain/deviceControl.js';
import { SCENES, SCENE_KEYS, defaultActions } from '../domain/scenes.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const COMMAND_TIMEOUT_S = 15;       // ไม่มีการยืนยันภายใน 15 วิ = "อุปกรณ์ไม่ตอบ"
const SIM_DELAY_MS = 700;           // อุปกรณ์ทดลอง: ตอบกลับหลัง 0.7 วิ (ทำเหมือนอุปกรณ์จริง)

/**
 * ส่วนที่ 2 + 4 ของเว็บลูกบ้าน
 * - สั่งงานอุปกรณ์: บันทึกคำสั่ง (pending) → อุปกรณ์/ฮับยืนยัน (confirmed/failed) → หน้าจอเปลี่ยนตามผลจริงเท่านั้น
 *   อุปกรณ์ทดลอง (integration=simulated) ระบบยืนยันแทน และหน้าจอแสดงป้าย "อุปกรณ์ทดลอง"
 * - ฉากสำเร็จรูป: สั่งหลายอุปกรณ์ + เปลี่ยนโหมดบ้านครั้งเดียว · ตั้งเวลาอัตโนมัติได้
 * - ส่งผลแบบเรียลไทม์ทาง Socket.IO ให้ทุกเครื่องในบ้านเดียวกัน
 */
export function createResidentControlService({ smartDevices, smartCommands, scenes, rooms, access, audit, users, projects, events, bus, residentPresent }) {
  const houseOf = (q) => {
    const id = String(q?.house_id || q?.houseId || '');
    if (!UUID_RE.test(id)) throw invalid('ต้องระบุ house_id');
    return id;
  };
  const presentCommand = (c, d) => ({
    id: c.id, device_id: c.device_id, patch: c.patch, status: c.status, message: c.message, source: c.source,
    created_at: c.created_at, finished_at: c.finished_at,
    device_name: c.device_name || d?.name, device_kind: c.device_kind || d?.kind,
    requested_by_name: c.requested_by_name, text: describePatch(c.device_kind || d?.kind, c.patch),
  });

  async function emitCommand(c, d) { bus.toHouse(c.house_id, 'command', presentCommand(c, d)); }
  async function emitDevice(d) { bus.toHouse(d.house_id, 'device', residentPresent(d)); }

  /** อุปกรณ์/ฮับ/ระบบจำลอง ยืนยันผล → อัปเดตสถานะจริง แล้วแจ้งทุกเครื่อง */
  let dispatcher = null; // ตัวเชื่อมอุปกรณ์จริง (integrationService) — ตั้งตอนประกอบระบบ
  async function finish(commandId, ok, message, reported) {
    const c = await smartCommands.finish(commandId, ok ? 'confirmed' : 'failed', message);
    if (!c) return smartCommands.findById(commandId); // มีผลไปแล้ว
    let d = await smartDevices.findById(c.device_id);
    if (ok && d) {
      const { action, ...rest } = c.patch || {}; // "action" (เช่น เริ่มดูดฝุ่น) เป็นคำสั่ง ไม่ใช่สถานะ
      const st = { ...rest, ...(reported && typeof reported === 'object' ? reported : {}) };
      if (Object.keys(st).length) d = await smartDevices.applyState(d.id, st);
      await emitDevice(d);
    }
    await emitCommand(c, d);
    return c;
  }

  /** อุปกรณ์จริงรายงานสถานะ → บันทึก แจ้งทุกเครื่อง และยืนยันคำสั่งที่รออยู่ถ้าสถานะตรงกับที่สั่ง */
  async function reportState(deviceId, state, online) {
    let d = await smartDevices.findById(deviceId);
    if (!d) return null;
    if (online !== undefined && !!online !== !!d.online) d = await smartDevices.setOnline(d.id, !!online);
    if (state && typeof state === 'object' && Object.keys(state).length) d = await smartDevices.applyState(d.id, state);
    await emitDevice(d);
    if (state) {
      for (const c of await smartCommands.pendingForDevice(d.id)) {
        if (patchSatisfied(c.patch, d.state || {})) await finish(c.id, true, 'อุปกรณ์รายงานสถานะตรงกับคำสั่ง');
      }
    }
    return d;
  }

  /** สร้างคำสั่ง (ตรวจสิทธิ์แล้ว) */
  async function issue(d, patch, { userId = null, source = 'app' } = {}) {
    const clean = validatePatch(d.kind, patch);
    if (!d.online) throw Object.assign(new Error(`${d.name} ออฟไลน์ สั่งงานไม่ได้`), { status: 409 });
    const c = await smartCommands.create({ houseId: d.house_id, deviceId: d.id, patch: clean, source, requestedBy: userId });
    await emitCommand(c, d);
    if (d.integration === 'simulated') setTimeout(() => { finish(c.id, true, 'อุปกรณ์ทดลองตอบรับ').catch(() => {}); }, SIM_DELAY_MS);
    else if (d.integration_id && dispatcher) Promise.resolve(dispatcher(d, clean, c.id)).catch((e) => finish(c.id, false, e.message).catch(() => {}));
    return c;
  }

  async function sceneList(houseId) {
    const [devs, rs, saved] = await Promise.all([smartDevices.list(houseId), rooms.list(houseId), scenes.list(houseId)]);
    const ctl = devs.filter((d) => controllable(d.kind));
    const roomsById = new Map(rs.map((r) => [r.id, r]));
    const byKey = new Map(saved.map((s) => [s.key, s]));
    const devById = new Map(ctl.map((d) => [d.id, d]));
    return SCENES.map((def) => {
      const s = byKey.get(def.key);
      const custom = s && s.updated_by !== null;
      const actions = (custom ? s.actions : defaultActions(def.key, ctl, roomsById)).filter((a) => devById.has(a.device_id));
      return {
        key: def.key, name: def.name, icon: def.icon, desc: def.desc,
        mode: custom ? s.mode : def.mode,
        actions: actions.map((a) => {
          const d = devById.get(a.device_id);
          return { device_id: a.device_id, patch: a.patch, device_name: d.name, device_kind: d.kind, room: roomsById.get(d.room_id)?.name || null, text: describePatch(d.kind, a.patch) };
        }),
        schedule: { on: !!s?.schedule_on, time: s?.schedule_time || def.defaultTime || null, days: s?.schedule_days || [] },
        customized: !!custom, last_run_at: s?.last_run_at || null,
      };
    });
  }

  /** รันฉาก — userId=null คือรันตามเวลา */
  async function runScene(houseId, key, userId, source) {
    const list = await sceneList(houseId);
    const sc = list.find((x) => x.key === key);
    if (!sc) throw notFound('ไม่พบฉากนี้');
    const results = [];
    for (const a of sc.actions) {
      const d = await smartDevices.findById(a.device_id);
      if (!d || d.house_id !== houseId) continue;
      try { const c = await issue(d, a.patch, { userId, source }); results.push({ device_id: d.id, command_id: c.id, status: 'pending' }); }
      catch (e) { results.push({ device_id: d.id, status: 'skipped', message: e.message }); }
    }
    let modeChanged = false;
    if (sc.mode) {
      const h = await projects.houseInfo(houseId);
      if (h.security_mode !== sc.mode) {
        await projects.setMode(houseId, sc.mode);
        const who = userId ? (await users.findById(userId))?.name : 'ตั้งเวลา';
        await events.record(houseId, { type: 'mode_changed', data: { mode: sc.mode, reason: `ฉาก "${sc.name}" (${who})` } }, { excludeUserId: userId });
        bus.toHouse(houseId, 'mode', { mode: sc.mode });
        modeChanged = true;
      }
    }
    await scenes.markRun(houseId, key);
    bus.toHouse(houseId, 'scene', { key, name: sc.name, at: new Date().toISOString() });
    return { key, name: sc.name, results, modeChanged, mode: sc.mode };
  }

  return {
    presentCommand,
    setDispatcher(fn) { dispatcher = fn; },
    finishCommand: (id, ok, message, state) => finish(id, ok, message, state),
    reportState,

    /** POST /resident/devices/:id/control — เจ้าของบ้านและสมาชิก (ผู้เข้าชั่วคราวดูได้อย่างเดียว) */
    async control(user, deviceId, body = {}) {
      if (!UUID_RE.test(String(deviceId))) throw notFound('ไม่พบอุปกรณ์');
      const d = await smartDevices.findById(deviceId);
      if (!d) throw notFound('ไม่พบอุปกรณ์');
      const role = await access.requireMember(user, d.house_id);
      if (role === 'guest') throw forbidden('ผู้เข้าชั่วคราวดูสถานะได้อย่างเดียว สั่งงานไม่ได้');
      if (!controllable(d.kind)) throw invalid('อุปกรณ์ชนิดนี้สั่งงานไม่ได้');
      const c = await issue(d, body.patch ?? body, { userId: user.id });
      await audit.log(user.id, 'resident.device.control', d.id).catch(() => {});
      return presentCommand(c, d);
    },

    async command(user, id) {
      const c = UUID_RE.test(String(id)) ? await smartCommands.findById(id) : null;
      if (!c) throw notFound('ไม่พบคำสั่ง');
      await access.requireMember(user, c.house_id);
      return presentCommand(c, await smartDevices.findById(c.device_id));
    },

    async history(user, q) {
      const houseId = houseOf(q);
      await access.requireMember(user, houseId);
      return (await smartCommands.recent(houseId, Math.min(Number(q.limit) || 30, 100))).map((c) => presentCommand(c));
    },

    /** ฮับ/เอเจนต์ของบ้าน (อุปกรณ์จริง) ดึงคำสั่งที่รอ แล้วยืนยันผล */
    async pending(user, q) {
      const houseId = houseOf(q);
      const role = await access.requireMember(user, houseId);
      if (role === 'guest') throw forbidden();
      return smartCommands.pending(houseId);
    },
    async ack(user, id, { ok = true, message, state } = {}) {
      const c = UUID_RE.test(String(id)) ? await smartCommands.findById(id) : null;
      if (!c) throw notFound('ไม่พบคำสั่ง');
      const role = await access.requireMember(user, c.house_id);
      if (role === 'guest') throw forbidden();
      const r = await finish(c.id, ok !== false, message ? String(message).slice(0, 200) : null);
      // ฮับรายงานสถานะจริงเพิ่มได้ (เช่นอุณหภูมิห้อง)
      if (state && typeof state === 'object') { const d = await smartDevices.applyState(c.device_id, state); if (d) await emitDevice(d); }
      return presentCommand(r);
    },

    // ---------- ฉาก
    async scenes(user, q) {
      const houseId = houseOf(q);
      await access.requireMember(user, houseId);
      return sceneList(houseId);
    },
    async runScene(user, key, q) {
      const houseId = houseOf(q);
      const role = await access.requireMember(user, houseId);
      if (role === 'guest') throw forbidden('ผู้เข้าชั่วคราวใช้ฉากไม่ได้');
      if (!SCENE_KEYS.includes(key)) throw notFound('ไม่พบฉากนี้');
      const r = await runScene(houseId, key, user.id, `scene:${key}`);
      await audit.log(user.id, `resident.scene.${key}`, houseId).catch(() => {});
      return r;
    },
    async saveScene(user, key, q, body = {}) {
      const houseId = houseOf(q);
      const role = await access.requireMember(user, houseId);
      if (role === 'guest') throw forbidden();
      if (!SCENE_KEYS.includes(key)) throw notFound('ไม่พบฉากนี้');
      const devs = new Map((await smartDevices.list(houseId)).map((d) => [d.id, d]));
      const actions = (Array.isArray(body.actions) ? body.actions : []).slice(0, 60).map((a) => {
        const d = devs.get(String(a?.device_id));
        if (!d) throw invalid('มีอุปกรณ์ที่ไม่ได้อยู่ในบ้านนี้');
        return { device_id: d.id, patch: validatePatch(d.kind, a.patch) };
      });
      const mode = body.mode == null || body.mode === '' ? null : String(body.mode);
      if (mode && !['home', 'away', 'off'].includes(mode)) throw invalid('โหมดไม่ถูกต้อง');
      const sch = body.schedule || {};
      const time = sch.time ? String(sch.time) : null;
      if (sch.on && !TIME_RE.test(time || '')) throw invalid('ตั้งเวลาเป็น HH:MM');
      const days = (Array.isArray(sch.days) ? sch.days : []).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
      await scenes.upsert(houseId, key, { actions, mode, schedule_time: time, schedule_days: [...new Set(days)], schedule_on: !!sch.on }, user.id);
      await audit.log(user.id, `resident.scene.save.${key}`, houseId).catch(() => {});
      return (await sceneList(houseId)).find((s) => s.key === key);
    },

    // ---------- งานเบื้องหลัง
    async expireCommands() {
      for (const c of await smartCommands.expire(COMMAND_TIMEOUT_S)) await emitCommand(c, await smartDevices.findById(c.device_id));
    },
    /** ฉากที่ตั้งเวลาไว้ (เวลาไทย) */
    async runScheduled(now = new Date()) {
      const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false })
        .formatToParts(now).map((p) => [p.type, p.value]));
      const hhmm = `${parts.hour === '24' ? '00' : parts.hour}:${parts.minute}`;
      const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
      for (const s of await scenes.due(hhmm, dow)) await runScene(s.house_id, s.key, null, `schedule:${s.key}`).catch((e) => console.error('[scene]', e.message));
    },
    purge: () => smartCommands.purge(),
  };
}
