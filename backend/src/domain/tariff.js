// คำนวณค่าไฟฟ้าบ้านอยู่อาศัย (การไฟฟ้าส่วนภูมิภาค/นครหลวง ประเภท 1) — ค่า Ft และ VAT ปรับได้จากตั้งค่าระบบ
// อ้างอิงอัตราฐานที่ประกาศใช้: 1.1.1 (≤150 หน่วย/เดือน), 1.1.2 (>150 หน่วย/เดือน), 1.2.2 อัตรา TOU

export const DEFAULT_TARIFF = Object.freeze({
  ft: 0.1623,            // บาท/หน่วย (งวด ก.ย.–ธ.ค. 2569) — แก้ได้ในหน้า "ตั้งค่าระบบ"
  vatPct: 7,
  buybackRate: 2.2,      // ราคารับซื้อไฟส่วนเกินจากโซลาร์ภาคประชาชน (บาท/หน่วย)
  normalSmall: { service: 8.19, steps: [[15, 2.3488], [10, 2.9882], [10, 3.2405], [65, 3.6237], [50, 3.7171], [250, 4.2218], [Infinity, 4.4217]] },
  normalLarge: { service: 24.62, steps: [[150, 3.2484], [250, 4.2218], [Infinity, 4.4217]] },
  tou: { service: 24.62, peak: 5.7982, offPeak: 2.6369 },
});

const r2 = (n) => Math.round(n * 100) / 100;

function stepped(units, steps) {
  let left = units; let sum = 0;
  for (const [size, rate] of steps) {
    if (left <= 0) break;
    const u = Math.min(left, size);
    sum += u * rate; left -= u;
  }
  return sum;
}

/** ค่าไฟอัตราปกติ (อัตราก้าวหน้า) */
export function billNormal(units, t = DEFAULT_TARIFF) {
  const u = Math.max(0, units);
  const plan = u <= 150 ? t.normalSmall : t.normalLarge;
  const energy = stepped(u, plan.steps);
  return finish(u, energy, plan.service, t, u <= 150 ? '1.1.1' : '1.1.2');
}

/** ค่าไฟอัตรา TOU (On-Peak จันทร์–ศุกร์ 09:00–22:00 นอกนั้น Off-Peak) */
export function billTou(peakUnits, offPeakUnits, t = DEFAULT_TARIFF) {
  const p = Math.max(0, peakUnits); const o = Math.max(0, offPeakUnits);
  return { ...finish(p + o, p * t.tou.peak + o * t.tou.offPeak, t.tou.service, t, '1.2.2 TOU'), peakUnits: r2(p), offPeakUnits: r2(o) };
}

function finish(units, energy, service, t, scheme) {
  const ft = units * t.ft;
  const before = energy + service + ft;
  const vat = before * (t.vatPct / 100);
  return { scheme, units: r2(units), energy: r2(energy), service: r2(service), ft: r2(ft), vat: r2(vat), total: r2(before + vat) };
}

/** ชั่วโมงนี้เป็น On-Peak ไหม (ไม่รวมวันหยุดนักขัตฤกษ์ — ถือเป็นค่าประมาณ) */
export function isPeak(date) {
  const d = new Date(date.getTime() + 7 * 3600e3); // เวลาไทย
  const day = d.getUTCDay(); const h = d.getUTCHours();
  return day >= 1 && day <= 5 && h >= 9 && h < 22;
}

export function mergeTariff(stored) {
  if (!stored) return DEFAULT_TARIFF;
  return { ...DEFAULT_TARIFF, ...stored, normalSmall: DEFAULT_TARIFF.normalSmall, normalLarge: DEFAULT_TARIFF.normalLarge, tou: { ...DEFAULT_TARIFF.tou, ...(stored.tou || {}) } };
}
