// แบบบ้านสำเร็จรูปสำหรับหน้า "จัดบ้านของฉัน" — สัดส่วน [x, z, w, d] ของขนาดบ้าน
import { furnishRoom } from './furnitureCatalog.js';

const T = {
  two_storey: {
    name: 'บ้านเดี่ยว 2 ชั้น', desc: '3 ห้องนอน 2 ห้องน้ำ', w: 11, d: 9, floors: 2,
    rooms: [
      ['ห้องนั่งเล่น', 'living', 1, [0, 0, 0.55, 0.6]], ['ห้องรับประทานอาหาร', 'dining', 1, [0.55, 0, 0.45, 0.45]],
      ['ห้องครัว', 'kitchen', 1, [0.55, 0.45, 0.45, 0.55]], ['ห้องน้ำชั้นล่าง', 'bathroom', 1, [0, 0.6, 0.25, 0.4]],
      ['โถงบันได', 'hall', 1, [0.25, 0.6, 0.3, 0.4]],
      ['ห้องนอนใหญ่', 'bedroom', 2, [0, 0, 0.55, 0.6]], ['ห้องนอนเล็ก', 'bedroom', 2, [0.55, 0, 0.45, 0.5]],
      ['ห้องน้ำชั้นบน', 'bathroom', 2, [0.55, 0.5, 0.45, 0.5]], ['ห้องทำงาน', 'work', 2, [0, 0.6, 0.55, 0.4]],
    ],
  },
  single_storey: {
    name: 'บ้านชั้นเดียว', desc: '2 ห้องนอน 1 ห้องน้ำ', w: 12, d: 8, floors: 1,
    rooms: [
      ['ห้องนั่งเล่น', 'living', 1, [0, 0, 0.42, 0.6]], ['ห้องครัว', 'kitchen', 1, [0.42, 0, 0.25, 0.45]],
      ['ห้องรับประทานอาหาร', 'dining', 1, [0.42, 0.45, 0.25, 0.55]], ['ห้องน้ำ', 'bathroom', 1, [0, 0.6, 0.2, 0.4]],
      ['โถง', 'hall', 1, [0.2, 0.6, 0.22, 0.4]],
      ['ห้องนอนใหญ่', 'bedroom', 1, [0.67, 0, 0.33, 0.55]], ['ห้องนอนเล็ก', 'bedroom', 1, [0.67, 0.55, 0.33, 0.45]],
    ],
  },
  townhome: {
    name: 'ทาวน์โฮม 3 ชั้น', desc: 'หน้าแคบ ลึก มีที่จอดรถ', w: 6, d: 14, floors: 3,
    rooms: [
      ['ที่จอดรถ', 'garage', 1, [0, 0.6, 1, 0.4]], ['ห้องนั่งเล่น', 'living', 1, [0, 0, 0.65, 0.6]],
      ['ห้องน้ำชั้นล่าง', 'bathroom', 1, [0.65, 0, 0.35, 0.3]], ['ห้องครัว', 'kitchen', 1, [0.65, 0.3, 0.35, 0.3]],
      ['ห้องนอน 2', 'bedroom', 2, [0, 0, 1, 0.45]], ['ห้องทำงาน', 'work', 2, [0, 0.45, 0.6, 0.35]],
      ['ห้องน้ำชั้น 2', 'bathroom', 2, [0.6, 0.45, 0.4, 0.35]],
      ['ห้องนอนใหญ่', 'bedroom', 3, [0, 0, 1, 0.5]], ['ห้องน้ำชั้น 3', 'bathroom', 3, [0, 0.5, 0.45, 0.3]],
      ['โถงบันได', 'hall', 3, [0.45, 0.5, 0.55, 0.3]],
    ],
  },
  blank: { name: 'เริ่มจากผังว่าง', desc: 'มีห้องนั่งเล่นห้องเดียว แล้วเพิ่มเอง', w: 10, d: 8, floors: 1, rooms: [['ห้องนั่งเล่น', 'living', 1, [0, 0, 0.5, 0.6]]] },
};
export const TEMPLATE_KEYS = Object.keys(T);
export const templateList = () => Object.entries(T).map(([key, t]) => ({ key, name: t.name, desc: t.desc, w: t.w, d: t.d, floors: t.floors }));

const r2 = (n) => Math.round(n * 100) / 100;
export function buildTemplate(key) {
  const t = T[key];
  if (!t) return null;
  const rooms = t.rooms.map(([name, kind, floor, [x, z, w, d]], i) => ({
    id: `new-${i + 1}`, name, kind, floor, x: r2(x * t.w), z: r2(z * t.d), w: r2(w * t.w), d: r2(d * t.d),
  }));
  const furniture = key === 'blank' ? [] : rooms.flatMap((r) => furnishRoom(r));
  return { footprint: { w: t.w, d: t.d }, floors: t.floors, rooms, furniture };
}
