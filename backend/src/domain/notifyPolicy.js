import { EVENT_TYPES } from './eventTypes.js';

const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };

/** อยู่ในช่วงเวลาห้ามรบกวนไหม (รองรับข้ามเที่ยงคืน เช่น 22:00–07:00) */
export function inQuietHours(prefs, at = new Date()) {
  if (!prefs?.quiet_from || !prefs?.quiet_to) return false;
  const d = new Date(at.getTime() + 7 * 3600e3);
  const now = d.getUTCHours() * 60 + d.getUTCMinutes();
  const f = toMin(prefs.quiet_from); const t = toMin(prefs.quiet_to);
  return f <= t ? now >= f && now < t : now >= f || now < t;
}

/**
 * ตัดสินว่าผู้ใช้คนนี้ควรได้รับแจ้งเตือนเหตุการณ์นี้ทางช่องทางใดบ้าง
 * กฎ: ปิดชนิดนั้นไว้ = ไม่แจ้ง · โหมด off = แจ้งเฉพาะ critical/system · คน/รถ/สัตว์ ตอนอยู่บ้านแจ้งเมื่อผู้ใช้ไม่ได้เลือก away_only
 *     ช่วงห้ามรบกวน = เก็บในกล่องข้อความอย่างเดียว ยกเว้นระดับ critical
 */
export function channelsFor({ type, mode, prefs, at = new Date() }) {
  const meta = EVENT_TYPES[type];
  if (!meta) return [];
  const p = prefs || {};
  if ((p.event_types || []).includes(type)) return [];
  if (mode === 'off' && meta.severity !== 'critical' && meta.category !== 'system') return [];
  if (meta.awayOnly && mode === 'home' && p.away_only !== false) return [];
  const ch = { inapp: true, push: true, line: true, ...(p.channels || {}) };
  const out = ch.inapp === false ? [] : ['inapp'];
  if (inQuietHours(p, at) && meta.severity !== 'critical') return ['inapp'];
  if (ch.push) out.push('push');
  if (ch.line) out.push('line');
  return out.length ? out : ['inapp'];
}
