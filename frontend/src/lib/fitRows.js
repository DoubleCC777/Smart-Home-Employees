// v-fit-rows: ใส่ที่การ์ดที่มีตารางแบบ .fit-screen — วัดที่ว่างจริงบนจอ แล้วตั้งความสูงแถว (--fit-row)
// ให้ 10 แถว + หัวตาราง + ปุ่มเปลี่ยนหน้า จบพอดีขอบล่างจอ ไม่ต้องเลื่อนหน้า ทุกขนาดจอ
// (เลือกแสดง 20/50/100 แถว ก็สูงแถวละเท่าเดิม แล้วเลื่อนดูต่อ)
// ค่าที่ส่งให้ = ความสูงแถวต่ำสุด เช่น v-fit-rows="44" (ค่าเริ่มต้น 40)
const ROWS = 10;
const MAX = 90;

function fit(el) {
  const tb = el.querySelector('.fit-screen tbody');
  if (!tb || !el.offsetParent) return;
  const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
  const card = el.getBoundingClientRect();
  const body = tb.getBoundingClientRect();
  // ระยะท้ายหน้าที่เหลือใต้การ์ด = ระยะเว้นล่างของหน้า + ระยะขอบล่างของการ์ด (ติดลบได้)
  const box = el.closest('.v-container');
  const gap = (box ? parseFloat(getComputedStyle(box).paddingBottom) || 0 : 0) + (parseFloat(getComputedStyle(el).marginBottom) || 0);
  const top = (body.top + window.scrollY) / z; // ขอบบนแถวแรก (หน่วยของหน้า)
  const tail = (card.bottom - body.bottom) / z; // จากแถวสุดท้ายถึงขอบล่างการ์ด (ปุ่มเปลี่ยนหน้า + ขอบ)
  const free = window.innerHeight / z - gap - top - tail - 2; // -2 กันเศษทศนิยมจากการย่อขยายจอ
  const exact = free / ROWS;
  let row = Math.max(el._fitMin, Math.min(MAX, Math.floor(exact)));
  // กันแถวสั่นไม่หยุด: บางจอ (ย่อขยาย + ความละเอียดจอ 125–150%) ค่าที่วัดได้แกว่งเศษพิกเซลทุกครั้งที่แถวเปลี่ยนสูง
  // ทำให้สลับ 44 <-> 45 ไปเรื่อย ๆ — ถ้าค่าใหม่ต่างจากค่าเดิมแค่ 1 และที่ว่างจริงแทบไม่ต่าง ให้คงค่าเดิมไว้
  const cur = parseFloat(el.style.getPropertyValue('--fit-row'));
  if (cur && Math.abs(row - cur) === 1 && exact > cur - 0.2 && exact < cur + 1.3) row = cur;
  // เทียบกับค่าที่อยู่บนการ์ดจริง (การ์ดวาดใหม่อาจล้างค่าทิ้ง) — ค่าเดิมซ้ำไม่ต้องตั้ง
  if (el.style.getPropertyValue('--fit-row') !== `${row}px`) el.style.setProperty('--fit-row', `${row}px`);
}

export const vFitRows = {
  mounted(el, { value }) {
    el._fitMin = Number(value) || 40;
    el._fitRun = () => requestAnimationFrame(() => fit(el));
    // ขนาดการ์ดเปลี่ยน (โหลดข้อมูล เปลี่ยนหน้า ตัวกรองขึ้นบรรทัดใหม่) หรือหน้าต่างเปลี่ยนขนาด -> วัดใหม่ (ค่าเดิมซ้ำจะหยุดเอง)
    el._fitRo = new ResizeObserver(el._fitRun);
    el._fitRo.observe(el);
    window.addEventListener('resize', el._fitRun);
    el._fitRun();
  },
  updated(el, { value }) { el._fitMin = Number(value) || 40; el._fitRun(); },
  unmounted(el) { el._fitRo?.disconnect(); window.removeEventListener('resize', el._fitRun); },
};
