// แปลงตัวที่พิมพ์ให้เป็นตัวเลข — รองรับคีย์บอร์ดภาษาไทย (แถวตัวเลขพิมพ์ออกมาเป็น ๅ / - ภ ถ ุ ึ ค ต จ)
// และเลขไทย ๑๒๓… เพื่อไม่ให้ตัวเลขที่กดหายไปตอนลืมสลับภาษา
const THAI_ROW = { 'ๅ': '1', '/': '2', '-': '3', 'ภ': '4', 'ถ': '5', 'ุ': '6', 'ึ': '7', 'ค': '8', 'ต': '9', 'จ': '0' };
const THAI_NUM = '๐๑๒๓๔๕๖๗๘๙';

export const toDigits = (v, max = 6) =>
  [...String(v ?? '')]
    .map((c) => THAI_ROW[c] ?? (THAI_NUM.includes(c) ? String(THAI_NUM.indexOf(c)) : c))
    .join('')
    .replace(/\D/g, '')
    .slice(0, max);

// ตัวเลขจากปุ่มที่กด (ดูตำแหน่งปุ่ม ไม่สนว่าตอนนี้เป็นภาษาอะไร)
export const keyDigit = (e) => {
  const m = /^(?:Digit|Numpad)([0-9])$/.exec(e.code || '');
  if (m) return m[1];
  return /^[0-9]$/.test(e.key) ? e.key : null;
};
