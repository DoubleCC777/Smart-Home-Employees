// v-digits — ให้ช่องกรอกรับได้เฉพาะตัวเลข 0-9 เท่านั้น (ห้ามตัวอักษร จุด ลบ e +)
// ใช้กับ <v-text-field v-digits ...> หรือ <input v-digits> ก็ได้
// ใส่ค่าสูงสุดได้: <v-text-field v-digits="5000"> = พิมพ์เกิน 5000 จะถูกปรับเป็น 5000 ทันที
// ใส่จุลภาคคั่นหลักพัน: <input v-digits.comma> = พิมพ์ 34444 แสดงเป็น 34,444
//   (ค่าในช่องจะมี , ปนอยู่ จึงห้ามใช้ v-model.number ตรงๆ — ให้อ่านค่าด้วย parseDigits() แทน ดูตัวอย่างใน Settings.vue)
// - กันตั้งแต่ตอนพิมพ์/วาง (beforeinput) ตัวอักษรจะไม่ขึ้นในช่องเลย
// - ล้างซ้ำตอน input อีกชั้น (เผื่อพิมพ์ภาษาไทยผ่าน IME หรือ autofill) ก่อนที่ v-model จะอ่านค่า

/** "34,444" -> 34444 · ว่าง -> "" */
export const parseDigits = (v) => { const d = String(v ?? '').replace(/\D/g, ''); return d === '' ? '' : Number(d); };
/** 34444 -> "34,444" · ว่าง -> "" */
export const formatDigits = (v) => { const d = String(v ?? '').replace(/\D/g, '').replace(/^0+(?=\d)/, ''); return d.replace(/\B(?=(\d{3})+(?!\d))/g, ','); };

const onBeforeInput = (e) => {
  // ไม่มีตัวเลขเลย (เช่นพิมพ์ "a") = ไม่ให้ขึ้นในช่อง · ถ้าวางข้อความปนกัน เช่น "A12b" จะเก็บเฉพาะ "12" ใน onInput
  if (e.data && /^\D+$/.test(e.data) && !e.isComposing) e.preventDefault();
};
const onInput = (e) => {
  const el = e.target;
  if (!(el instanceof HTMLInputElement)) return;
  const host = e.currentTarget;
  // จำว่าเคอร์เซอร์อยู่หลังตัวเลขตัวที่เท่าไร เพื่อวางกลับที่เดิมหลังใส่/ลบจุลภาค
  const caret = el.selectionStart ?? el.value.length;
  const digitsBefore = el.value.slice(0, caret).replace(/\D/g, '').length;
  let clean = el.value.replace(/\D/g, '');
  const max = host._digitsMax;
  if (clean !== '' && Number.isFinite(max) && Number(clean) > max) clean = String(max);
  const next = host._digitsComma ? formatDigits(clean) : clean;
  if (next === el.value) return;
  el.value = next;
  let pos = 0; let seen = 0;
  while (pos < next.length && seen < digitsBefore) { if (/\d/.test(next[pos])) seen++; pos++; }
  if (document.activeElement === el) el.setSelectionRange(pos, pos);
};

const setOpts = (el, binding) => {
  const v = binding.value;
  el._digitsMax = v === undefined || v === null || v === '' ? undefined : Number(v);
  el._digitsComma = !!binding.modifiers?.comma;
};

export const vDigits = {
  mounted(el, binding) {
    setOpts(el, binding);
    // ฟังที่ตัวครอบแบบ capture: ทำงานก่อน handler ของ Vuetify/v-model เสมอ
    el.addEventListener('beforeinput', onBeforeInput, true);
    el.addEventListener('input', onInput, true);
    const input = el.tagName === 'INPUT' ? el : el.querySelector('input');
    if (input) input.setAttribute('inputmode', 'numeric'); // มือถือขึ้นแป้นตัวเลข
  },
  updated(el, binding) { setOpts(el, binding); },
  unmounted(el) {
    el.removeEventListener('beforeinput', onBeforeInput, true);
    el.removeEventListener('input', onInput, true);
  },
};
