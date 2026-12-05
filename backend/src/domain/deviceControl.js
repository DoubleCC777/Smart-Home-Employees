// สั่งงานอุปกรณ์ในบ้าน 3D: ตรวจค่าที่ส่งมาตามชนิดอุปกรณ์ แล้วคืน "patch" ของสถานะที่ต้องการ
import { invalid } from './errors.js';

const bool = (v, k) => { if (typeof v !== 'boolean') throw invalid(`${k} ต้องเป็น true/false`); return v; };
const int = (min, max) => (v, k) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw invalid(`${k} ต้องอยู่ระหว่าง ${min}–${max}`);
  return Math.round(n);
};
const oneOf = (...opts) => (v, k) => { if (!opts.includes(v)) throw invalid(`${k} ต้องเป็น ${opts.join(' / ')}`); return v; };
const color = (v, k) => { if (!/^#[0-9a-f]{6}$/i.test(String(v))) throw invalid(`${k} ต้องเป็นสี #RRGGBB`); return String(v).toLowerCase(); };

/** ชนิด → ฟิลด์ที่สั่งได้ */
export const CONTROL_SPEC = {
  light: { on: bool, brightness: int(1, 100), color },
  plug: { on: bool },
  ac: { on: bool, temp: int(16, 30), mode: oneOf('cool', 'dry', 'fan', 'auto'), fan: oneOf('auto', 'low', 'mid', 'high') },
  curtain: { position: int(0, 100) },
};
export const controllable = (kind) => !!CONTROL_SPEC[kind];

/** ตรวจ patch ของคำสั่ง — คืน patch ที่สะอาดแล้ว (ห้ามมีฟิลด์อื่น) */
export function validatePatch(kind, patch) {
  const spec = CONTROL_SPEC[kind];
  if (!spec) throw invalid('อุปกรณ์ชนิดนี้สั่งงานไม่ได้');
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw invalid('รูปแบบคำสั่งไม่ถูกต้อง');
  const out = {};
  for (const [k, v] of Object.entries(patch)) {
    if (!spec[k]) throw invalid(`สั่ง "${k}" กับอุปกรณ์ชนิดนี้ไม่ได้`);
    out[k] = spec[k](v, k);
  }
  if (!Object.keys(out).length) throw invalid('ไม่มีค่าที่จะสั่ง');
  // ม่าน: open = position 100
  if (kind === 'curtain') out.open = out.position > 0;
  return out;
}

const AC_MODE = { cool: 'เย็น', dry: 'ลดความชื้น', fan: 'พัดลม', auto: 'อัตโนมัติ' };
/** ข้อความสั้นของคำสั่ง (ใช้ในประวัติ) */
export function describePatch(kind, p) {
  const parts = [];
  if (p.on !== undefined) parts.push(p.on ? 'เปิด' : 'ปิด');
  if (p.brightness !== undefined) parts.push(`ความสว่าง ${p.brightness}%`);
  if (p.color) parts.push(`สี ${p.color}`);
  if (p.temp !== undefined) parts.push(`${p.temp}°C`);
  if (p.mode) parts.push(`โหมด${AC_MODE[p.mode] || p.mode}`);
  if (p.fan) parts.push(`ลม ${p.fan}`);
  if (kind === 'curtain' && p.position !== undefined) parts.push(p.position === 0 ? 'ปิดม่าน' : p.position === 100 ? 'เปิดม่าน' : `เปิดม่าน ${p.position}%`);
  return parts.join(' · ');
}
