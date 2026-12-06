import { forbidden, invalid } from '../domain/errors.js';
import { FURNITURE, FURNITURE_KINDS, OPENINGS, footprintOf } from '../domain/furnitureCatalog.js';
import { TEMPLATE_KEYS, buildTemplate, templateList } from '../domain/layoutTemplates.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROOM_KINDS = ['living', 'dining', 'kitchen', 'bedroom', 'bathroom', 'hall', 'work', 'garage', 'other'];
const MIN_ROOM = 1.2;          // ห้องเล็กสุด 1.2 × 1.2 ม.
const EPS = 0.01;
const num = (v) => Math.round(Number(v) * 100) / 100;

/**
 * จัดบ้านของฉัน (เจ้าของบ้านเท่านั้น): ขนาดบ้าน · จำนวนชั้น · ห้อง · เฟอร์นิเจอร์ · ตำแหน่งอุปกรณ์
 * ตรวจที่หลังบ้าน: ห้องอยู่ในขอบบ้าน ไม่ซ้อนกันในชั้นเดียวกัน เฟอร์นิเจอร์อยู่ในขอบบ้าน อุปกรณ์เป็นของบ้านนี้
 */
export function createResidentLayoutService({ layout, rooms, smartDevices, access, audit, bus, ensureHouse }) {
  const houseOf = (q) => {
    const id = String(q?.house_id || '');
    if (!UUID_RE.test(id)) throw invalid('ต้องระบุ house_id');
    return id;
  };

  async function current(houseId) {
    await ensureHouse(houseId);
    const [lay, rs, furn, devs] = await Promise.all([layout.get(houseId), rooms.list(houseId), layout.furniture(houseId), smartDevices.list(houseId)]);
    const fpRooms = { w: Math.max(0, ...rs.map((r) => r.x + r.w)), d: Math.max(0, ...rs.map((r) => r.z + r.d)) };
    return {
      footprint: lay ? { w: lay.width, d: lay.depth } : { w: num(Math.max(fpRooms.w, 4)), d: num(Math.max(fpRooms.d, 4)) },
      floors: lay ? lay.floors : Math.max(1, ...rs.map((r) => r.floor)),
      customized: !!lay,
      updated_at: lay?.updated_at || null,
      rooms: rs.map((r) => ({ id: r.id, name: r.name, kind: r.kind, floor: r.floor, x: r.x, z: r.z, w: r.w, d: r.d })),
      // null = ยังไม่จัดเอง → หน้าเว็บวางเฟอร์นิเจอร์ให้อัตโนมัติตามประเภทห้อง
      furniture: lay?.furnished ? furn.map((f) => ({ id: f.id, kind: f.kind, floor: f.floor, x: f.x, z: f.z, rot: f.rot, color: f.color })) : null,
      devices: devs.map((d) => ({ id: d.id, kind: d.kind, name: d.name, room_id: d.room_id, x: d.pos_x, y: d.pos_y, z: d.pos_z, camera: !!d.camera_device_id })),
    };
  }

  function validate(body, devsById) {
    const W = num(body?.footprint?.w); const D = num(body?.footprint?.d);
    if (!(W >= 4 && W <= 40 && D >= 4 && D <= 40)) throw invalid('ขนาดบ้านต้องอยู่ระหว่าง 4–40 เมตร');
    const floors = Number(body.floors);
    if (!Number.isInteger(floors) || floors < 1 || floors > 4) throw invalid('จำนวนชั้น 1–4 ชั้น');
    const rs = Array.isArray(body.rooms) ? body.rooms : [];
    if (!rs.length) throw invalid('ต้องมีอย่างน้อย 1 ห้อง');
    if (rs.length > 40) throw invalid('ห้องได้สูงสุด 40 ห้อง');
    const ids = new Set();
    const cleanRooms = rs.map((r, i) => {
      const name = String(r?.name || '').trim().slice(0, 40);
      if (!name) throw invalid(`ห้องที่ ${i + 1} ยังไม่มีชื่อ`);
      if (!ROOM_KINDS.includes(r.kind)) throw invalid(`ประเภทห้อง "${name}" ไม่ถูกต้อง`);
      const f = Number(r.floor);
      if (!Number.isInteger(f) || f < 1 || f > floors) throw invalid(`ห้อง "${name}" อยู่ชั้นที่ไม่มี`);
      const x = num(r.x); const z = num(r.z); const w = num(r.w); const d = num(r.d);
      if (![x, z, w, d].every(Number.isFinite)) throw invalid(`ขนาดห้อง "${name}" ไม่ถูกต้อง`);
      if (w < MIN_ROOM || d < MIN_ROOM) throw invalid(`ห้อง "${name}" เล็กเกินไป (อย่างน้อย ${MIN_ROOM} ม.)`);
      if (x < -EPS || z < -EPS || x + w > W + EPS || z + d > D + EPS) throw invalid(`ห้อง "${name}" เกินขอบบ้าน`);
      const id = String(r.id || `new-${i}`);
      if (ids.has(id)) throw invalid('รหัสห้องซ้ำ');
      ids.add(id);
      return { id, existing: UUID_RE.test(id), name, kind: r.kind, floor: f, x, z, w, d };
    });
    for (let i = 0; i < cleanRooms.length; i++) for (let j = i + 1; j < cleanRooms.length; j++) {
      const a = cleanRooms[i]; const b = cleanRooms[j];
      if (a.floor !== b.floor) continue;
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const oz = Math.min(a.z + a.d, b.z + b.d) - Math.max(a.z, b.z);
      if (ox > 0.05 && oz > 0.05) throw invalid(`ห้อง "${a.name}" ซ้อนกับ "${b.name}" (ชั้น ${a.floor})`);
    }
    const fs = Array.isArray(body.furniture) ? body.furniture : [];
    if (fs.length > 300) throw invalid('เฟอร์นิเจอร์ได้สูงสุด 300 ชิ้น');
    const cleanFurn = fs.map((f) => {
      if (!FURNITURE_KINDS.includes(f?.kind)) throw invalid('มีเฟอร์นิเจอร์ที่ไม่รู้จัก');
      const rot = [0, 90, 180, 270].includes(Number(f.rot)) ? Number(f.rot) : 0;
      const fl = Number(f.floor);
      if (!Number.isInteger(fl) || fl < 1 || fl > floors) throw invalid(`${FURNITURE[f.kind].name} อยู่ชั้นที่ไม่มี`);
      const s = footprintOf(f.kind, rot);
      const x = num(f.x); const z = num(f.z);
      // รถ/ต้นไม้วางนอกตัวบ้านได้เล็กน้อย (ลานจอด สวน) — ที่เหลือต้องอยู่ในบ้าน
      const out = f.kind === 'car' || f.kind === 'plant' ? 6 : OPENINGS.includes(f.kind) ? 0.3 : 0;
      if (x - s.w / 2 < -out - EPS || z - s.d / 2 < -out - EPS || x + s.w / 2 > W + out + EPS || z + s.d / 2 > D + out + EPS) throw invalid(`${FURNITURE[f.kind].name} เกินขอบบ้าน`);
      const color = /^#[0-9a-f]{6}$/i.test(String(f.color || '')) ? String(f.color).toLowerCase() : null;
      return { kind: f.kind, floor: fl, x, z, rot, color };
    });
    const ds = Array.isArray(body.devices) ? body.devices : [];
    const cleanDevs = ds.map((dv) => {
      const dev = devsById.get(String(dv?.id));
      if (!dev) throw invalid('มีอุปกรณ์ที่ไม่ได้อยู่ในบ้านนี้');
      const x = num(dv.x); const z = num(dv.z);
      if (!Number.isFinite(x) || !Number.isFinite(z) || x < -8 || z < -8 || x > W + 8 || z > D + 8) throw invalid(`ตำแหน่ง ${dev.name} ไม่ถูกต้อง`);
      const roomId = dv.room_id == null || dv.room_id === '' ? null : String(dv.room_id);
      if (roomId && !ids.has(roomId)) throw invalid(`${dev.name} อยู่ในห้องที่ไม่มีในผัง`);
      return { id: dev.id, x, z, room_id: roomId };
    });
    return { footprint: { w: W, d: D }, floors, rooms: cleanRooms, furniture: cleanFurn, devices: cleanDevs };
  }

  return {
    async get(user, q) {
      const houseId = houseOf(q);
      const role = await access.requireMember(user, houseId);
      return { ...(await current(houseId)), editable: role === 'owner', templates: templateList() };
    },
    async template(user, key, q) {
      const houseId = houseOf(q);
      await access.requireOwner(user, houseId);
      if (!TEMPLATE_KEYS.includes(key)) throw invalid('ไม่พบแบบบ้านนี้');
      return buildTemplate(key);
    },
    async save(user, q, body = {}) {
      const houseId = houseOf(q);
      if ((await access.requireMember(user, houseId)) !== 'owner') throw forbidden('เฉพาะเจ้าของบ้านจัดผังบ้านได้');
      const devsById = new Map((await smartDevices.list(houseId)).map((d) => [d.id, d]));
      const clean = validate(body, devsById);
      const r = await layout.save(houseId, clean, user.id);
      await audit.log(user.id, 'resident.layout.save', houseId).catch(() => {});
      bus.toHouse(houseId, 'layout', { at: new Date().toISOString() });
      return { ok: true, ...r, layout: await current(houseId) };
    },
    /** สำหรับหน้าแรก (บ้าน 3D) */
    async forDashboard(houseId) {
      const lay = await layout.get(houseId);
      if (!lay) return null;
      return { footprint: { w: lay.width, d: lay.depth }, floors: lay.floors, furniture: lay.furnished ? await layout.furniture(houseId) : null };
    },
  };
}
