/**
 * Thai QR Payment (พร้อมเพย์) ตามมาตรฐาน EMVCo — สแกนจ่ายได้ทุกแอปธนาคารไทย
 * รหัสพร้อมเพย์: เบอร์มือถือ 10 หลัก · เลขประจำตัวผู้เสียภาษี/บัตรประชาชน 13 หลัก · e-Wallet 15 หลัก
 */
const f = (id, v) => `${id}${String(v.length).padStart(2, '0')}${v}`;

/** CRC16-CCITT (0x1021, เริ่ม 0xFFFF) ที่มาตรฐาน EMVCo ใช้ปิดท้าย */
export function crc16(s) {
  let crc = 0xffff;
  for (let i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** ตรวจ/จัดรูปรหัสพร้อมเพย์ → { tag, value } หรือ null ถ้าไม่ถูกต้อง */
export function normalizePromptPayId(id) {
  const d = String(id || '').replace(/\D/g, '');
  if (d.length === 10 && d.startsWith('0')) return { tag: '01', value: `0066${d.slice(1)}`.padStart(13, '0'), kind: 'phone' };
  if (d.length === 13) return { tag: '02', value: d, kind: 'taxid' };
  if (d.length === 15) return { tag: '03', value: d, kind: 'ewallet' };
  return null;
}

/** ข้อความสำหรับสร้าง QR · amount > 0 = ล็อกยอดเงินไว้ในคิวอาร์ */
export function promptPayPayload(id, amount) {
  const p = normalizePromptPayId(id);
  if (!p) return null;
  const amt = Number(amount) > 0 ? Number(amount).toFixed(2) : null;
  const body = f('00', '01') + f('01', amt ? '12' : '11')
    + f('29', f('00', 'A000000677010111') + f(p.tag, p.value))
    + f('53', '764') + (amt ? f('54', amt) : '') + f('58', 'TH') + '6304';
  return body + crc16(body);
}
