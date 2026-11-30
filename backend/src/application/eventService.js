import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { invalid, notFound } from '../domain/errors.js';
import { EVENT_TYPES, isEventType } from '../domain/eventTypes.js';

const DEMO_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets/demo');
const DEMO_IMAGE = { person_dwell: 'person_night.jpg', person: 'person_day.jpg', vehicle: 'vehicle.jpg', pet: 'pet.jpg', parcel: 'parcel.jpg' };

export function createEventService({ events, devices, media, access, tokens, notifications, config }) {
  // รูป/วิดีโอแนบมากับเหตุการณ์ผ่านลิงก์ที่หมดอายุเร็ว (ใช้ได้กับไฟล์นั้นไฟล์เดียว)
  const mediaUrl = (id) => `/api/media/${id}?t=${encodeURIComponent(tokens.signMedia(id))}`;
  const present = (e) => ({
    ...e,
    label: EVENT_TYPES[e.type]?.label || e.type,
    category: EVENT_TYPES[e.type]?.category || 'system',
    snapshotUrl: e.snapshotMediaId ? mediaUrl(e.snapshotMediaId) : null,
    clipUrl: e.clipMediaId ? mediaUrl(e.clipMediaId) : null,
  });

  /** บันทึก + แจ้งเตือน (ใช้ร่วมกับ geofence / อุปกรณ์ / ระบบ) */
  async function record(houseId, { type, data = {}, deviceId, camera, at, snapshotMediaId, clipMediaId }, notifyOpts) {
    const ev = await events.add({ houseId, type, severity: EVENT_TYPES[type]?.severity || 'info', data, deviceId: deviceId || null, camera: camera || null,
      ...(at ? { at: new Date(at) } : {}), ...(snapshotMediaId ? { snapshotMediaId } : {}), ...(clipMediaId ? { clipMediaId } : {}) });
    await notifications.dispatch(ev, notifyOpts);
    return ev;
  }

  async function demoSnapshot(houseId, type) {
    const file = DEMO_IMAGE[type];
    if (!file || !fs.existsSync(path.join(DEMO_DIR, file))) return null;
    const r = await media.saveRaw({ houseId, kind: 'snapshot', contentType: 'image/jpeg', filename: file, stream: fs.createReadStream(path.join(DEMO_DIR, file)) });
    return r.id;
  }

  return {
    mediaUrl, present, record, DEMO_DIR,

    // เหตุการณ์เป็นข้อมูลส่วนตัวของบ้าน: เฉพาะสมาชิกที่ใช้งานอยู่ (ผู้ดูแลแพลตฟอร์มไม่เห็น)
    async add(user, houseId, { type, data, deviceId, camera, at } = {}) {
      await access.requireMember(user, houseId);
      if (!isEventType(type)) throw invalid('ชนิดเหตุการณ์ไม่ถูกต้อง');
      if (deviceId) {
        const d = await devices.findById(deviceId);
        if (!d || d.house_id !== houseId) throw invalid('อุปกรณ์ไม่ใช่ของบ้านนี้');
        camera ||= d.location || d.name;
      }
      return present(await record(houseId, { type, data: data && typeof data === 'object' ? data : {}, deviceId, camera, at }));
    },

    /** จำลองเหตุการณ์พร้อมภาพตัวอย่าง (ทดลองระบบแจ้งเตือนโดยไม่ต้องมีกล้องจริง) */
    async simulate(user, houseId, { type = 'person_dwell' } = {}) {
      await access.requireResident(user, houseId);
      if (!isEventType(type) || ['test'].includes(type)) throw invalid('ชนิดเหตุการณ์ไม่ถูกต้อง');
      const cams = (await devices.list(houseId)).filter((d) => ['camera', 'doorbell'].includes(d.kind));
      const cam = cams[Math.floor(Math.random() * cams.length)];
      const data = { simulated: true };
      if (type === 'person_dwell') data.seconds = 180 + Math.floor(Math.random() * 240);
      if (type === 'energy_high') Object.assign(data, { kwh: 38, pct: 52 });
      const snapshotMediaId = await demoSnapshot(houseId, type);
      return present(await record(houseId, { type, data, deviceId: cam?.id, camera: cam ? cam.location || cam.name : 'หน้าบ้าน', snapshotMediaId }));
    },

    async list(user, houseId, q = {}) {
      await access.requireMember(user, houseId);
      const types = q.types ? String(q.types).split(',').filter(isEventType) : q.category
        ? Object.entries(EVENT_TYPES).filter(([, v]) => v.category === q.category).map(([k]) => k) : null;
      const limit = Math.min(Number(q.limit) || 40, 100);
      const items = await events.list(houseId, { types, from: q.from, to: q.to, deviceId: q.deviceId, hasMedia: q.hasMedia === 'true', unacked: q.unacked === 'true', before: q.before, limit });
      return { items: items.map(present), next: items.length === limit ? items[items.length - 1].at : null };
    },
    async get(user, houseId, id) {
      await access.requireMember(user, houseId);
      const e = await events.findById(id);
      if (!e || e.houseId !== houseId) throw notFound('event not found');
      return present(e);
    },
    async ack(user, houseId, id) {
      await access.requireMember(user, houseId);
      const e = await events.findById(id);
      if (!e || e.houseId !== houseId) throw notFound('event not found');
      await events.ack(id, user.id);
      return { ok: true };
    },
    async ackAll(user, houseId) { await access.requireMember(user, houseId); await events.ackAll(houseId, user.id); return { ok: true }; },
    async stats(user, houseId) {
      await access.requireMember(user, houseId);
      const now = Date.now();
      return {
        today: await events.countByType(houseId, new Date(now - (now + 7 * 3600e3) % 864e5)),
        week: await events.countByType(houseId, new Date(now - 7 * 864e5)),
        byDay: await events.countByDay(new Date(now - 14 * 864e5), houseId),
        unacked: await events.unackedCount(houseId),
      };
    },
    types: () => Object.entries(EVENT_TYPES).filter(([k]) => k !== 'test').map(([type, v]) => ({ type, label: v.label, category: v.category, severity: v.severity })),
  };
}
