// กฎใบแจ้งหนี้ค่าบริการรายเดือน
export const periodOf = (d = new Date()) => new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 7);
export function invoiceNo(period, seq) { return `INV-${period.replace('-', '')}-${String(seq).padStart(5, '0')}`; }
export function priceWithVat(amount, vatPct = 7) {
  const a = Math.round(Number(amount) * 100) / 100;
  const vat = Math.round(a * vatPct) / 100;
  return { amount: a, vat, total: Math.round((a + vat) * 100) / 100 };
}
export function dueDateOf(period, dueDay = 15) {
  const [y, m] = period.split('-').map(Number);
  return `${y}-${String(m).padStart(2, '0')}-${String(dueDay).padStart(2, '0')}`;
}
export function isValidPeriod(p) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(p)); }

/**
 * รอบบิลตามวันเริ่มใช้แพ็กเกจ (เวลาไทย): เริ่มวันที่ 5 → ออกบิลทุกวันที่ 5 ของเดือน
 * เริ่มวันที่ 29–31 แต่เดือนนั้นสั้นกว่า → ใช้วันสุดท้ายของเดือน
 * คืน null ถ้าเดือนนี้ยังไม่ถึงวันออกบิล หรือยังไม่ถึงเดือนที่เริ่มใช้
 */
const ymd = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export function billingCycle(startedAt, now = new Date()) {
  const s = new Date(new Date(startedAt).getTime() + 7 * 3600e3);
  const n = new Date(now.getTime() + 7 * 3600e3);
  const y = n.getUTCFullYear(); const m = n.getUTCMonth() + 1;
  const sy = s.getUTCFullYear(); const sm = s.getUTCMonth() + 1; const sd = s.getUTCDate();
  if (y * 12 + m < sy * 12 + sm) return null;
  const billDay = Math.min(sd, lastDay(y, m));
  if (n.getUTCDate() < billDay) return null;
  const ny = m === 12 ? y + 1 : y; const nm = m === 12 ? 1 : m + 1;
  return { period: ymd(y, m, 1).slice(0, 7), billDate: ymd(y, m, billDay), nextDate: ymd(ny, nm, Math.min(sd, lastDay(ny, nm))) };
}
/** วันออกบิลครั้งถัดไป (แสดงในหน้าบ้าน) */
export function nextBillDate(startedAt, now = new Date()) {
  const c = billingCycle(startedAt, now);
  if (c) return c.nextDate;
  const s = new Date(new Date(startedAt).getTime() + 7 * 3600e3);
  const n = new Date(now.getTime() + 7 * 3600e3);
  const base = s > n ? s : n; const y = base.getUTCFullYear(); const m = base.getUTCMonth() + 1;
  return ymd(y, m, Math.min(s.getUTCDate(), lastDay(y, m)));
}
