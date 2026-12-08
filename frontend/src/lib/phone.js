// เบอร์โทร: รับเฉพาะตัวเลข แล้วใส่ขีดให้อัตโนมัติแบบ 3-3-4 เช่น 0222222222 -> 022-222-2222
// ใช้กับ <v-text-field v-model="x" v-phone ...>
const MAX_DIGITS = 10;

export function formatPhone(value) {
  const d = String(value ?? '').replace(/\D/g, '').slice(0, MAX_DIGITS);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
}

const onBeforeInput = (e) => {
  // ปุ่มที่ไม่ใช่ตัวเลข (ตัวอักษร ขีด จุด ...) ไม่ให้ขึ้นในช่อง · ข้อความที่วางปนกันจะเหลือเฉพาะตัวเลขใน onInput
  if (e.data && /^\D+$/.test(e.data) && !e.isComposing) e.preventDefault();
};

const onInput = (e) => {
  const el = e.target;
  if (!(el instanceof HTMLInputElement)) return;
  // จำว่าเคอร์เซอร์อยู่หลังตัวเลขตัวที่เท่าไร เพื่อวางกลับที่เดิมหลังใส่ขีด (แก้กลางเบอร์ได้ไม่กระโดดไปท้าย)
  const caret = el.selectionStart ?? el.value.length;
  const digitsBefore = el.value.slice(0, caret).replace(/\D/g, '').length;
  const formatted = formatPhone(el.value);
  if (formatted === el.value) return;
  el.value = formatted;
  let pos = 0; let seen = 0;
  while (pos < formatted.length && seen < digitsBefore) { if (/\d/.test(formatted[pos])) seen++; pos++; }
  el.setSelectionRange(pos, pos);
};

export const vPhone = {
  mounted(el) {
    // ฟังที่ตัวครอบแบบ capture: ทำงานก่อน v-model เสมอ ค่าที่บันทึกจึงมีขีดแล้ว
    el.addEventListener('beforeinput', onBeforeInput, true);
    el.addEventListener('input', onInput, true);
    const input = el.tagName === 'INPUT' ? el : el.querySelector('input');
    if (input) input.setAttribute('inputmode', 'tel'); // ไม่ใช้ maxlength เพราะจะตัดข้อความที่วางก่อนกรองตัวเลข · จำกัด 10 หลักใน formatPhone แทน
  },
  unmounted(el) {
    el.removeEventListener('beforeinput', onBeforeInput, true);
    el.removeEventListener('input', onInput, true);
  },
};
