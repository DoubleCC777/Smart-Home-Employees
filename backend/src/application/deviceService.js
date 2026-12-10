import { invalid, notFound, paymentRequired } from '../domain/errors.js';

export const DEVICE_KINDS = ['camera', 'doorbell', 'inverter', 'meter', 'hub', 'sensor', 'light', 'switch', 'lock', 'siren', 'ac', 'fan', 'curtain', 'pump', 'heater', 'gate'];

/** อุปกรณ์ที่สั่งงานได้: ชนิด -> คำสั่งที่รองรับ และสถานะที่เกิดขึ้นหลังสั่ง */
export const CONTROLS = {
  light:  { on: { on: true }, off: { on: false } },
  switch: { on: { on: true }, off: { on: false } },
  lock:   { lock: { locked: true }, unlock: { locked: false } },
  siren:  { on: { on: true }, off: { on: false } },
  // เพิ่มเติม: แอร์ พัดลม ม่านไฟฟ้า ปั๊มน้ำ เครื่องทำน้ำอุ่น ประตูรั้วไฟฟ้า — เปิด/ปิดแบบเดียวกับไฟ (ปิด = ออฟไลน์)
  ac:      { on: { on: true }, off: { on: false } },
  fan:     { on: { on: true }, off: { on: false } },
  curtain: { on: { on: true }, off: { on: false } },
  pump:    { on: { on: true }, off: { on: false } },
  heater:  { on: { on: true }, off: { on: false } },
  gate:    { on: { on: true }, off: { on: false } },
};
const ACTION_TH = { on: 'เปิด', off: 'ปิด', lock: 'ล็อก', unlock: 'ปลดล็อก' };
const clean = (v, n = 120) => (v === undefined ? undefined : v === null || v === '' ? null : String(v).trim().slice(0, n));

export function createDeviceService({ devices, billing, access, audit, events, commands, settings, users, notify = () => {} }) {
  /** แจ้งทุกหน้าที่เปิดอยู่ว่าอุปกรณ์เปลี่ยน (เรียลไทม์) — ไม่ให้ความผิดพลาดตรงนี้กระทบงานหลัก */
  const changed = async (houseId, deviceId, extra = {}) => {
    try { const d = deviceId ? await devices.findById(deviceId) : null; notify(houseId, { id: deviceId, status: d?.status, state: d?.state, last_seen: d?.last_seen, ...extra }); } catch { /* ข้าม */ }
  };
  async function checkCameraLimit(houseId, extra = 1) {
    const plan = await billing.activePlan(houseId);
    if (!plan) throw paymentRequired('บ้านนี้ยังไม่มีแพ็กเกจ — ตั้งแพ็กเกจก่อนเพิ่มกล้อง');
    if ((await devices.countCameras(houseId)) + extra > plan.camera_limit) throw paymentRequired(`แพ็กเกจ ${plan.name} รองรับกล้องสูงสุด ${plan.camera_limit} ตัว`);
  }
  const conflictOffline = () => Object.assign(new Error('อุปกรณ์ออฟไลน์ สั่งงานไม่ได้'), { status: 409 });
  async function finish(commandId, ok, message) {
    const c = await commands.finish(commandId, ok ? 'done' : 'failed', message);
    if (!c) return commands.findById(commandId); // มีผลแล้ว
    if (ok) {
      const d = await devices.findById(c.device_id); const st = CONTROLS[d.kind]?.[c.action];
      if (st) await commands.setState(d.id, { ...(d.state || {}), ...st });
      if (st && 'on' in st) await devices.setPower(d.id, st.on); // ปิด = ออฟไลน์ · เปิด = ออนไลน์ (เห็นตรงกันทุกหน้า รวมหน้าแอดมิน)
      if (st && 'locked' in st) await devices.setPower(d.id, st.locked); // กลอนประตู: ล็อก (ประตูปิด) = ออนไลน์ · ไม่ได้ล็อก = ออฟไลน์
      await changed(d.house_id, d.id);
    }
    return c;
  }
  const fields = (b) => ({ name: clean(b.name), model: clean(b.model), serial: clean(b.serial, 60), firmware: clean(b.firmware, 40), location: clean(b.location), ip: clean(b.ip, 60) });

  return {
    kinds: DEVICE_KINDS,
    async list(user, houseId) { await access.requireAccess(user, houseId); return devices.list(houseId); },
    async add(user, houseId, b = {}) {
      await access.requireOwnerOrManager(user, houseId);
      if (!DEVICE_KINDS.includes(b.kind) || !String(b.name || '').trim()) throw invalid('ต้องระบุชนิดและชื่ออุปกรณ์');
      if (['camera', 'doorbell'].includes(b.kind)) await checkCameraLimit(houseId);
      // ปุ่มเปิด-ปิดในกรอบควบคุมอุปกรณ์: เลือกได้ตอนเพิ่ม (ค่าเริ่มต้น = มี) · ชนิดที่สั่งงานไม่ได้ไม่มีปุ่ม
      const d = await devices.create({ houseId, kind: b.kind, streamUrl: clean(b.stream_url, 500), ...fields(b), showControl: !!CONTROLS[b.kind] }); // อุปกรณ์ที่สั่งได้มีปุ่มควบคุมเสมอ
      await audit.log(user.id, 'device.create', d.id);
      await changed(houseId, d.id, { action: 'added' });
      return d;
    },
    async update(user, deviceId, b = {}) {
      const d = await devices.findById(deviceId);
      if (!d) throw notFound('device not found');
      await access.requireOwnerOrManager(user, d.house_id);
      const f = fields(b);
      if (f.name === null) throw invalid('ต้องมีชื่ออุปกรณ์');
      const out = await devices.update(deviceId, Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined)));
      await audit.log(user.id, 'device.update', deviceId);
      await changed(d.house_id, deviceId);
      return out;
    },
    async remove(user, deviceId) {
      const d = await devices.findById(deviceId);
      if (!d) throw notFound('device not found');
      await access.requireOwnerOrManager(user, d.house_id);
      await devices.remove(deviceId);
      await audit.log(user.id, 'device.delete', deviceId);
      notify(d.house_id, { id: deviceId, action: 'removed' });
      return { ok: true };
    },
    /**
     * ตรวจการเชื่อมต่อหลังเพิ่ม/แก้ไขอุปกรณ์ — โหมดเดโม: จำลองว่าอุปกรณ์ส่งสัญญาณแรกมาแล้ว (ขึ้นออนไลน์)
     * โหมดจริง: ไม่แตะสถานะ แค่ตอบสถานะปัจจุบัน (ต้องรอสัญญาณจากตัวอุปกรณ์/ฮับจริง) — หน้าเว็บถามซ้ำจนกว่าจะออนไลน์หรือหมดเวลา
     */
    async connect(user, deviceId) {
      const d = await devices.findById(deviceId);
      if (!d) throw notFound('device not found');
      await access.requireOwnerOrManager(user, d.house_id);
      const demo = !!(await settings.get('app')).demoMode;
      if (demo && d.status !== 'online') { await devices.heartbeat(deviceId); await audit.log(user.id, 'device.connect.demo', deviceId); await changed(d.house_id, deviceId); }
      const now = demo ? await devices.findById(deviceId) : d;
      return { id: deviceId, status: now.status, online: now.status === 'online', last_seen: now.last_seen, demo };
    },
    async heartbeat(user, deviceId) {
      const d = await devices.findById(deviceId);
      if (!d) throw notFound('device not found');
      await access.requireAccess(user, d.house_id);
      await devices.heartbeat(deviceId);
      await changed(d.house_id, deviceId);
      return { ok: true, at: new Date() };
    },
    controls: CONTROLS,
    /**
     * สั่งงานอุปกรณ์ (เปิด/ปิดไฟ ล็อก/ปลดล็อกประตู ไซเรน) — เฉพาะเจ้าของบ้านและลูกบ้าน (ผู้เข้าชั่วคราวสั่งไม่ได้)
     * โหมดเดโม: ทำสำเร็จทันที · โหมดจริง: เข้าคิวให้ฮับ/เอเจนต์ของบ้านมารับไปสั่งฮาร์ดแวร์ แล้วยืนยันผลกลับมา
     */
    async control(user, deviceId, action) {
      const d = await devices.findById(deviceId);
      if (!d) throw notFound('device not found');
      await access.requireResident(user, d.house_id);
      const spec = CONTROLS[d.kind];
      if (!spec) throw invalid('อุปกรณ์ชนิดนี้สั่งงานไม่ได้');
      if (!spec[action]) throw invalid(`คำสั่งไม่ถูกต้อง (รองรับ: ${Object.keys(spec).join(', ')})`);
      // ออฟไลน์เพราะถูกสั่งปิดไว้ ยังสั่งเปิดกลับได้ · ออฟไลน์เพราะติดต่อไม่ได้ สั่งไม่ได้
      const poweredOff = d.state?.on !== true && 'on' in (spec.on || {}); // ยังไม่เคยเปิด = ปิดอยู่
      const unlocked = d.kind === 'lock' && d.state?.locked !== true; // ไม่ได้ล็อก = ออฟไลน์ แต่ยังสั่งล็อกได้
      if (d.status !== 'online' && !(poweredOff && action === 'on') && !(unlocked && action === 'lock')) throw conflictOffline();
      const cmd = await commands.create({ deviceId, houseId: d.house_id, action, requestedBy: user.id });
      await audit.log(user.id, `device.control.${action}`, deviceId);
      const me = await users.findById(user.id);
      await events.record(d.house_id, { type: 'device_control', deviceId, data: { member: me.name, device: d.name, action: ACTION_TH[action] } }, { excludeUserId: user.id });
      if ((await settings.get('app')).demoMode) return finish(cmd.id, true, 'ทำงานแบบจำลอง (โหมดเดโม)');
      return { ...cmd, status: 'pending' };
    },
    /** ฮับ/เอเจนต์ของบ้านดึงคำสั่งที่รอ (ภายใน 5 นาที) ไปสั่งอุปกรณ์จริง */
    async pendingCommands(user, houseId) { await access.requireResident(user, houseId); await commands.expireOld(); return commands.pending(houseId); },
    /** เอเจนต์ยืนยันผลคำสั่ง */
    async ackCommand(user, commandId, { ok = true, message } = {}) {
      const c = await commands.findById(commandId);
      if (!c) throw notFound('command not found');
      await access.requireResident(user, c.house_id);
      return finish(commandId, ok !== false, message);
    },
    async recentCommands(user, houseId) { await access.requireResident(user, houseId); return commands.recent(houseId); },
    /** ทุกอุปกรณ์ในระบบ (แอดมิน) / ในโครงการที่ดูแล (นิติบุคคล) */
    async search(user, q = {}) {
      access.requireManagerRole(user);
      if (user.role !== 'admin') {
        if (!q.projectId) throw invalid('ระบุโครงการ');
        await access.requireProjectAccess(user, q.projectId);
      }
      return devices.search(q);
    },
    /** งานตามรอบ: อุปกรณ์ที่ขาดการติดต่อ -> ออฟไลน์ + แจ้งเตือนกล้องออฟไลน์ */
    async checkStale(minutes) {
      const gone = await devices.markStale(minutes);
      for (const d of gone) notify(d.house_id, { id: d.id, status: d.status, state: d.state, last_seen: d.last_seen });
      for (const d of gone.filter((x) => ['camera', 'doorbell'].includes(x.kind))) {
        await events.record(d.house_id, { type: 'camera_offline', deviceId: d.id, camera: d.location || d.name, at: d.last_seen });
      }
      return gone.length;
    },
  };
}
