// ชนิดอุปกรณ์ทั้งหมดที่บ้าน 3D รู้จัก + ค่าที่สั่งได้ของแต่ละชนิด
// เพิ่มชนิดใหม่ได้ที่ DEVICE_TYPES ที่เดียว (หน้าเว็บมีชุดเดียวกันใน resident-web/src/utils/deviceTypes.ts)
import { invalid } from './errors.js';

const bool = (v, k) => { if (typeof v !== 'boolean') throw invalid(`${k} ต้องเป็น true/false`); return v; };
const int = (min, max) => (v, k) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw invalid(`${k} ต้องอยู่ระหว่าง ${min}–${max}`);
  return Math.round(n);
};
const oneOf = (...opts) => (v, k) => { if (!opts.includes(v)) throw invalid(`${k} ต้องเป็น ${opts.join(' / ')}`); return v; };
const color = (v, k) => { if (!/^#[0-9a-f]{6}$/i.test(String(v))) throw invalid(`${k} ต้องเป็นสี #RRGGBB`); return String(v).toLowerCase(); };

const F = {
  on: bool, brightness: int(1, 100), color, position: int(0, 100), locked: bool, volume: int(0, 100), speed: int(0, 100),
  mode: oneOf('cool', 'dry', 'fan', 'auto', 'heat'), fan: oneOf('auto', 'low', 'mid', 'high'),
};

/** kind → { label, controls: { field: validator } , sensor: true = อ่านค่าอย่างเดียว } */
export const DEVICE_TYPES = {
  light: { label: 'ไฟ', controls: { on: F.on, brightness: F.brightness, color: F.color } },
  switch: { label: 'สวิตช์', controls: { on: F.on } },
  plug: { label: 'ปลั๊กอัจฉริยะ', controls: { on: F.on } },
  ac: { label: 'เครื่องปรับอากาศ', controls: { on: F.on, temp: int(16, 30), mode: F.mode, fan: F.fan } },
  fan: { label: 'พัดลม', controls: { on: F.on, speed: F.speed } },
  curtain: { label: 'ม่าน', controls: { position: F.position } },
  garage_door: { label: 'ประตูโรงรถ', controls: { position: F.position } },
  lock: { label: 'กลอนประตู', controls: { locked: F.locked } },
  tv: { label: 'ทีวี', controls: { on: F.on, volume: F.volume } },
  speaker: { label: 'ลำโพง', controls: { on: F.on, volume: F.volume } },
  vacuum: { label: 'หุ่นยนต์ดูดฝุ่น', controls: { action: oneOf('start', 'stop', 'dock') } },
  heater: { label: 'เครื่องทำน้ำอุ่น', controls: { on: F.on, temp: int(30, 75) } },
  humidifier: { label: 'เครื่องเพิ่มความชื้น', controls: { on: F.on } },
  air_purifier: { label: 'เครื่องฟอกอากาศ', controls: { on: F.on, speed: F.speed } },
  valve: { label: 'วาล์วน้ำ', controls: { on: F.on } },
  siren: { label: 'ไซเรน', controls: { on: F.on } },
  camera: { label: 'กล้อง', sensor: true },
  motion: { label: 'เซนเซอร์ตรวจจับ', sensor: true },
  door: { label: 'เซนเซอร์ประตู/หน้าต่าง', sensor: true },
  smoke: { label: 'เซนเซอร์ควัน/แก๊ส', sensor: true },
  water_leak: { label: 'เซนเซอร์น้ำรั่ว', sensor: true },
  temperature: { label: 'เซนเซอร์อุณหภูมิ', sensor: true },
  power_meter: { label: 'มิเตอร์ไฟฟ้า', sensor: true },
  sensor: { label: 'เซนเซอร์อื่นๆ', sensor: true },
  other: { label: 'อุปกรณ์อื่นๆ', controls: { on: F.on } },
};
export const DEVICE_KINDS = Object.keys(DEVICE_TYPES);
export const isDeviceKind = (k) => Object.hasOwn(DEVICE_TYPES, k);
export const controllable = (kind) => !!DEVICE_TYPES[kind]?.controls;
export const CONTROL_SPEC = Object.fromEntries(DEVICE_KINDS.filter(controllable).map((k) => [k, DEVICE_TYPES[k].controls]));

/** ตรวจ patch ของคำสั่ง — คืน patch ที่สะอาดแล้ว (ห้ามมีฟิลด์อื่น) */
export function validatePatch(kind, patch) {
  const spec = DEVICE_TYPES[kind]?.controls;
  if (!spec) throw invalid('อุปกรณ์ชนิดนี้สั่งงานไม่ได้');
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw invalid('รูปแบบคำสั่งไม่ถูกต้อง');
  const out = {};
  for (const [k, v] of Object.entries(patch)) {
    if (!spec[k]) throw invalid(`สั่ง "${k}" กับอุปกรณ์ชนิดนี้ไม่ได้`);
    out[k] = spec[k](v, k);
  }
  if (!Object.keys(out).length) throw invalid('ไม่มีค่าที่จะสั่ง');
  if ((kind === 'curtain' || kind === 'garage_door') && out.position !== undefined) out.open = out.position > 0;
  return out;
}

/** ค่าสถานะหลังสั่งตรงกับที่สั่งหรือยัง (ใช้ยืนยันผลจากอุปกรณ์จริง) */
export function patchSatisfied(patch, state = {}) {
  return Object.entries(patch).every(([k, v]) => {
    if (k === 'action' || k === 'open') return true;
    const s = state[k];
    if (typeof v === 'number') return Math.abs(Number(s) - v) <= (k === 'brightness' || k === 'volume' || k === 'speed' || k === 'position' ? 3 : 0.6);
    if (k === 'color') return String(s || '').toLowerCase() === v;
    return s === v;
  });
}

const AC_MODE = { cool: 'เย็น', dry: 'ลดความชื้น', fan: 'พัดลม', auto: 'อัตโนมัติ', heat: 'อุ่น' };
const ACTION = { start: 'เริ่มทำงาน', stop: 'หยุด', dock: 'กลับแท่นชาร์จ' };
/** ข้อความสั้นของคำสั่ง (ใช้ในประวัติ) */
export function describePatch(kind, p) {
  const parts = [];
  if (p.on !== undefined) parts.push(p.on ? 'เปิด' : 'ปิด');
  if (p.locked !== undefined) parts.push(p.locked ? 'ล็อก' : 'ปลดล็อก');
  if (p.brightness !== undefined) parts.push(`ความสว่าง ${p.brightness}%`);
  if (p.color) parts.push(`สี ${p.color}`);
  if (p.temp !== undefined) parts.push(`${p.temp}°C`);
  if (p.mode) parts.push(`โหมด${AC_MODE[p.mode] || p.mode}`);
  if (p.fan) parts.push(`ลม ${p.fan}`);
  if (p.speed !== undefined) parts.push(`ความแรง ${p.speed}%`);
  if (p.volume !== undefined) parts.push(`เสียง ${p.volume}%`);
  if (p.action) parts.push(ACTION[p.action] || p.action);
  if ((kind === 'curtain' || kind === 'garage_door') && p.position !== undefined) {
    const n = kind === 'curtain' ? 'ม่าน' : 'ประตู';
    parts.push(p.position === 0 ? `ปิด${n}` : p.position === 100 ? `เปิด${n}` : `เปิด${n} ${p.position}%`);
  }
  return parts.join(' · ');
}
