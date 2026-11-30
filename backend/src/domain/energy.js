// การวิเคราะห์พลังงาน (ฟังก์ชันล้วน): รับข้อมูลรายชั่วโมงเป็นอาร์เรย์ { at, load, solar }
import { billNormal, billTou, isPeak } from './tariff.js';

export const round1 = (n) => Math.round(n * 10) / 10;
export const round2 = (n) => Math.round(n * 100) / 100;

/** แยกพลังงานรายชั่วโมงเป็น ใช้เอง / ซื้อจากการไฟฟ้า / ขายคืน */
export function splitHour({ load, solar }) {
  const self = Math.min(load, solar);
  return { self, grid: Math.max(load - solar, 0), export: Math.max(solar - load, 0) };
}

/** สรุปช่วงเวลา: ยอดรวม ใช้เอง ซื้อ ขาย และแยก Peak/Off-Peak ของไฟที่ซื้อ */
export function summarize(hours) {
  const s = { load: 0, solar: 0, self: 0, grid: 0, export: 0, peakGrid: 0, offPeakGrid: 0, peakLoad: 0, offPeakLoad: 0 };
  for (const h of hours) {
    const x = splitHour(h);
    s.load += h.load; s.solar += h.solar; s.self += x.self; s.grid += x.grid; s.export += x.export;
    if (isPeak(new Date(h.at))) { s.peakGrid += x.grid; s.peakLoad += h.load; } else { s.offPeakGrid += x.grid; s.offPeakLoad += h.load; }
  }
  for (const k of Object.keys(s)) s[k] = round2(s[k]);
  s.selfUsePct = s.solar ? Math.round((s.self / s.solar) * 100) : 0;     // โซลาร์ที่ใช้เอง
  s.solarSharePct = s.load ? Math.round((s.self / s.load) * 100) : 0;    // สัดส่วนไฟบ้านที่มาจากโซลาร์
  return s;
}

/**
 * พยากรณ์ค่าไฟทั้งเดือนจากข้อมูลตั้งแต่ต้นเดือน: ขยายตามจำนวนวันที่เหลือ
 * คืนค่าไฟแบบมีโซลาร์ / ไม่มีโซลาร์ (เพื่อแสดงเงินที่ประหยัด) และเทียบอัตราปกติ vs TOU
 */
export function forecastMonth(monthHours, { daysElapsed, daysInMonth, tariff }) {
  const s = summarize(monthHours);
  const k = daysElapsed > 0 ? daysInMonth / daysElapsed : 1;
  const proj = (v) => v * k;
  const withSolar = billNormal(proj(s.grid), tariff);
  const withoutSolar = billNormal(proj(s.load), tariff);
  const tou = billTou(proj(s.peakGrid), proj(s.offPeakGrid), tariff);
  const exportIncome = round2(proj(s.export) * tariff.buybackRate);
  return {
    monthToDate: s,
    projectedUnits: round1(proj(s.grid)),
    projectedLoad: round1(proj(s.load)),
    normal: withSolar,
    tou,
    withoutSolar,
    solarSaving: round2(withoutSolar.total - withSolar.total),
    exportIncome,
    better: tou.total < withSolar.total ? 'tou' : 'normal',
  };
}

/** ใช้ไฟวันนี้สูงผิดปกติไหม (เทียบค่าเฉลี่ยวันก่อนหน้า) */
export function abnormalUsage(todayKwh, pastDailyKwh, thresholdPct = 40) {
  if (pastDailyKwh.length < 5) return null;
  const avg = pastDailyKwh.reduce((a, b) => a + b, 0) / pastDailyKwh.length;
  if (!avg) return null;
  const pct = Math.round(((todayKwh - avg) / avg) * 100);
  return pct >= thresholdPct ? { pct, avg: round1(avg) } : null;
}

/** โปรไฟล์ไฟรายชั่วโมงจำลองที่สมจริง (ใช้กับข้อมูลเดโม): ช่วงเช้า-เย็นใช้ไฟมาก โซลาร์ตามแดด */
export function simulateHour(date, { solarKwp = 5, baseLoad = 0.32, ac = 1.0, rnd = Math.random } = {}) {
  const d = new Date(date.getTime() + 7 * 3600e3);
  const h = d.getUTCHours(); const weekend = [0, 6].includes(d.getUTCDay());
  let load = baseLoad;
  if (h >= 6 && h < 9) load += 0.9;
  if (h >= 18 && h < 23) load += 1.2;
  if (h >= 21 || h < 5) load += ac;              // แอร์ตอนนอน
  if (weekend && h >= 10 && h < 17) load += 1.1;   // วันหยุดอยู่บ้าน
  load *= 0.8 + rnd() * 0.45;
  const sun = h >= 6 && h <= 18 ? Math.sin(((h - 6) / 12) * Math.PI) : 0;
  const cloud = 0.55 + rnd() * 0.45;
  const solar = solarKwp * 0.82 * sun * cloud;
  return { load: round2(load), solar: round2(solar) };
}
