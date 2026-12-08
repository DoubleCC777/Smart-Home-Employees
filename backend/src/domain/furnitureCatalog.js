// แคตตาล็อกเฟอร์นิเจอร์ (ขนาดจริงโดยประมาณ เมตร: w = กว้างแนว x, d = ลึกแนว z ก่อนหมุน)
// หน้าเว็บมีชุดเดียวกันใน resident-web/src/components/dollhouse/furniture.ts
export const FURNITURE = {
  bed_double: { name: 'เตียงคู่', w: 1.6, d: 2.05, cat: 'bedroom' },
  bed_single: { name: 'เตียงเดี่ยว', w: 1.0, d: 2.0, cat: 'bedroom' },
  wardrobe: { name: 'ตู้เสื้อผ้า', w: 1.2, d: 0.6, cat: 'bedroom' },
  nightstand: { name: 'โต๊ะข้างเตียง', w: 0.45, d: 0.4, cat: 'bedroom' },
  sofa: { name: 'โซฟา', w: 2.1, d: 0.9, cat: 'living' },
  armchair: { name: 'อาร์มแชร์', w: 0.85, d: 0.85, cat: 'living' },
  coffee_table: { name: 'โต๊ะกลาง', w: 1.0, d: 0.6, cat: 'living' },
  tv: { name: 'ทีวี + ชั้นวาง', w: 1.6, d: 0.45, cat: 'living' },
  rug: { name: 'พรม', w: 2.0, d: 1.4, cat: 'living' },
  bookshelf: { name: 'ชั้นหนังสือ', w: 1.0, d: 0.35, cat: 'living' },
  plant: { name: 'ต้นไม้', w: 0.45, d: 0.45, cat: 'living' },
  dining_table: { name: 'โต๊ะอาหาร', w: 1.6, d: 0.9, cat: 'dining' },
  chair: { name: 'เก้าอี้', w: 0.45, d: 0.45, cat: 'dining' },
  counter: { name: 'เคาน์เตอร์ครัว', w: 2.4, d: 0.6, cat: 'kitchen' },
  fridge: { name: 'ตู้เย็น', w: 0.75, d: 0.7, cat: 'kitchen' },
  stove: { name: 'เตา', w: 0.6, d: 0.6, cat: 'kitchen' },
  desk: { name: 'โต๊ะทำงาน', w: 1.3, d: 0.65, cat: 'work' },
  office_chair: { name: 'เก้าอี้ทำงาน', w: 0.6, d: 0.6, cat: 'work' },
  toilet: { name: 'ชักโครก', w: 0.42, d: 0.7, cat: 'bathroom' },
  sink: { name: 'อ่างล้างหน้า', w: 0.6, d: 0.45, cat: 'bathroom' },
  bathtub: { name: 'อ่างอาบน้ำ', w: 1.6, d: 0.75, cat: 'bathroom' },
  shower: { name: 'ที่อาบน้ำ', w: 0.9, d: 0.9, cat: 'bathroom' },
  washer: { name: 'เครื่องซักผ้า', w: 0.6, d: 0.6, cat: 'bathroom' },
  stairs: { name: 'บันได', w: 1.0, d: 2.8, cat: 'other' },
  car: { name: 'รถยนต์', w: 1.85, d: 4.5, cat: 'other' },
  // ประตู/หน้าต่าง: วางทับแนวผนัง (หน้าเว็บดูดเข้าผนังที่ใกล้ที่สุดให้เอง)
  door: { name: 'ประตู', w: 0.9, d: 0.2, cat: 'opening' },
  glass_door: { name: 'ประตูกระจกบานเลื่อน', w: 1.8, d: 0.2, cat: 'opening' },
  window: { name: 'หน้าต่าง', w: 1.2, d: 0.2, cat: 'opening' },
};
export const OPENINGS = ['door', 'glass_door', 'window'];
export const FURNITURE_KINDS = Object.keys(FURNITURE);

/** ขนาดหลังหมุน */
export const footprintOf = (kind, rot = 0) => {
  const f = FURNITURE[kind];
  return rot % 180 === 0 ? { w: f.w, d: f.d } : { w: f.d, d: f.w };
};

// ชุดเฟอร์นิเจอร์เริ่มต้นตามประเภทห้อง: [ชนิด, ตำแหน่งสัดส่วน fx, fz, หมุน]
const SETS = {
  living: [['rug', 0.5, 0.55, 0], ['sofa', 0.5, 0.85, 180], ['coffee_table', 0.5, 0.55, 0], ['tv', 0.5, 0.08, 0], ['plant', 0.9, 0.88, 0]],
  dining: [['dining_table', 0.5, 0.5, 0], ['chair', 0.3, 0.5, 0], ['chair', 0.7, 0.5, 0], ['chair', 0.5, 0.22, 0], ['chair', 0.5, 0.78, 0]],
  kitchen: [['counter', 0.5, 0.1, 0], ['fridge', 0.88, 0.85, 0], ['stove', 0.2, 0.1, 0]],
  bedroom: [['bed_double', 0.45, 0.45, 0], ['nightstand', 0.12, 0.15, 0], ['wardrobe', 0.85, 0.9, 0]],
  bathroom: [['toilet', 0.25, 0.2, 0], ['sink', 0.7, 0.12, 0], ['shower', 0.75, 0.75, 0]],
  work: [['desk', 0.5, 0.15, 0], ['office_chair', 0.5, 0.4, 0], ['bookshelf', 0.15, 0.9, 0]],
  hall: [['stairs', 0.5, 0.5, 0]],
  garage: [['car', 0.5, 0.5, 0]],
};

const r2 = (n) => Math.round(n * 100) / 100;

/** วางเฟอร์นิเจอร์เริ่มต้นในห้อง (ย่อชุดให้พอดีห้อง: ข้ามชิ้นที่ใหญ่เกินห้อง) */
export function furnishRoom(room) {
  const out = [];
  for (const [kind, fx, fz, rot] of SETS[room.kind] || []) {
    const s = footprintOf(kind, rot);
    if (s.w > room.w - 0.2 || s.d > room.d - 0.2) continue;
    const x = Math.min(Math.max(room.x + fx * room.w, room.x + s.w / 2 + 0.05), room.x + room.w - s.w / 2 - 0.05);
    const z = Math.min(Math.max(room.z + fz * room.d, room.z + s.d / 2 + 0.05), room.z + room.d - s.d / 2 - 0.05);
    out.push({ kind, floor: room.floor, x: r2(x), z: r2(z), rot });
  }
  return out;
}
