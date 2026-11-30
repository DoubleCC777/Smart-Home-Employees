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
