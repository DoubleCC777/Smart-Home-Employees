// เฟอร์นิเจอร์สำหรับบ้าน 3D และผัง 2D (ขนาดเมตรตรงกับ backend/src/domain/furnitureCatalog.js)
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export type FurnitureKind =
  | 'bed_double' | 'bed_single' | 'wardrobe' | 'nightstand' | 'sofa' | 'armchair' | 'coffee_table' | 'tv' | 'rug' | 'bookshelf' | 'plant'
  | 'dining_table' | 'chair' | 'counter' | 'fridge' | 'stove' | 'desk' | 'office_chair' | 'toilet' | 'sink' | 'bathtub' | 'shower' | 'washer'
  | 'stairs' | 'car' | 'door' | 'glass_door' | 'window';

export interface FurnitureItem { id?: string; kind: FurnitureKind; floor: number; x: number; z: number; rot: number; color?: string | null }

export interface FurnitureDef { name: string; w: number; d: number; cat: string; icon: string; color: number }

export const FURNITURE: Record<FurnitureKind, FurnitureDef> = {
  bed_double: { name: 'เตียงคู่', w: 1.6, d: 2.05, cat: 'ห้องนอน', icon: 'mdi-bed-king-outline', color: 0xfbf7f2 },
  bed_single: { name: 'เตียงเดี่ยว', w: 1.0, d: 2.0, cat: 'ห้องนอน', icon: 'mdi-bed-single-outline', color: 0xfbf7f2 },
  wardrobe: { name: 'ตู้เสื้อผ้า', w: 1.2, d: 0.6, cat: 'ห้องนอน', icon: 'mdi-wardrobe-outline', color: 0x8b6a52 },
  nightstand: { name: 'โต๊ะข้างเตียง', w: 0.45, d: 0.4, cat: 'ห้องนอน', icon: 'mdi-lamp-outline', color: 0x8b6a52 },
  sofa: { name: 'โซฟา', w: 2.1, d: 0.9, cat: 'นั่งเล่น', icon: 'mdi-sofa-outline', color: 0xd8cbbd },
  armchair: { name: 'อาร์มแชร์', w: 0.85, d: 0.85, cat: 'นั่งเล่น', icon: 'mdi-seat-outline', color: 0xd8cbbd },
  coffee_table: { name: 'โต๊ะกลาง', w: 1.0, d: 0.6, cat: 'นั่งเล่น', icon: 'mdi-table-furniture', color: 0x5e4535 },
  tv: { name: 'ทีวี + ชั้นวาง', w: 1.6, d: 0.45, cat: 'นั่งเล่น', icon: 'mdi-television', color: 0x26262a },
  rug: { name: 'พรม', w: 2.0, d: 1.4, cat: 'นั่งเล่น', icon: 'mdi-rug', color: 0xff8a4c },
  bookshelf: { name: 'ชั้นหนังสือ', w: 1.0, d: 0.35, cat: 'นั่งเล่น', icon: 'mdi-bookshelf', color: 0x8b6a52 },
  plant: { name: 'ต้นไม้', w: 0.45, d: 0.45, cat: 'นั่งเล่น', icon: 'mdi-flower-outline', color: 0x4f7a68 },
  dining_table: { name: 'โต๊ะอาหาร', w: 1.6, d: 0.9, cat: 'ห้องอาหาร/ครัว', icon: 'mdi-table-chair', color: 0x8b6a52 },
  chair: { name: 'เก้าอี้', w: 0.45, d: 0.45, cat: 'ห้องอาหาร/ครัว', icon: 'mdi-chair-rolling', color: 0xff8a4c },
  counter: { name: 'เคาน์เตอร์ครัว', w: 2.4, d: 0.6, cat: 'ห้องอาหาร/ครัว', icon: 'mdi-countertop-outline', color: 0xf2efeb },
  fridge: { name: 'ตู้เย็น', w: 0.75, d: 0.7, cat: 'ห้องอาหาร/ครัว', icon: 'mdi-fridge-outline', color: 0xd8dce8 },
  stove: { name: 'เตา', w: 0.6, d: 0.6, cat: 'ห้องอาหาร/ครัว', icon: 'mdi-stove', color: 0x26262a },
  desk: { name: 'โต๊ะทำงาน', w: 1.3, d: 0.65, cat: 'ห้องทำงาน', icon: 'mdi-desk', color: 0x8b6a52 },
  office_chair: { name: 'เก้าอี้ทำงาน', w: 0.6, d: 0.6, cat: 'ห้องทำงาน', icon: 'mdi-chair-rolling', color: 0x26262a },
  toilet: { name: 'ชักโครก', w: 0.42, d: 0.7, cat: 'ห้องน้ำ', icon: 'mdi-toilet', color: 0xffffff },
  sink: { name: 'อ่างล้างหน้า', w: 0.6, d: 0.45, cat: 'ห้องน้ำ', icon: 'mdi-faucet', color: 0xffffff },
  bathtub: { name: 'อ่างอาบน้ำ', w: 1.6, d: 0.75, cat: 'ห้องน้ำ', icon: 'mdi-bathtub-outline', color: 0xffffff },
  shower: { name: 'ที่อาบน้ำ', w: 0.9, d: 0.9, cat: 'ห้องน้ำ', icon: 'mdi-shower', color: 0x8dd8e8 },
  washer: { name: 'เครื่องซักผ้า', w: 0.6, d: 0.6, cat: 'ห้องน้ำ', icon: 'mdi-washing-machine', color: 0xf2efeb },
  stairs: { name: 'บันได', w: 1.0, d: 2.8, cat: 'อื่นๆ', icon: 'mdi-stairs', color: 0x8b6a52 },
  car: { name: 'รถยนต์', w: 1.85, d: 4.5, cat: 'อื่นๆ', icon: 'mdi-car-side', color: 0x8dd8e8 },
  door: { name: 'ประตู', w: 0.9, d: 0.2, cat: 'ประตู/หน้าต่าง', icon: 'mdi-door', color: 0x6b4a36 },
  glass_door: { name: 'ประตูกระจกบานเลื่อน', w: 1.8, d: 0.2, cat: 'ประตู/หน้าต่าง', icon: 'mdi-door-sliding', color: 0x3a3a3e },
  window: { name: 'หน้าต่าง', w: 1.2, d: 0.2, cat: 'ประตู/หน้าต่าง', icon: 'mdi-window-closed-variant', color: 0x3a3a3e },
};
export const FURNITURE_KINDS = Object.keys(FURNITURE) as FurnitureKind[];
/** ประตู/หน้าต่าง — วางบนแนวผนัง */
export const OPENINGS: string[] = ['door', 'glass_door', 'window'];
export const isOpening = (k: string) => OPENINGS.includes(k);

export const sizeOf = (kind: FurnitureKind, rot = 0) => {
  const f = FURNITURE[kind];
  return rot % 180 === 0 ? { w: f.w, d: f.d } : { w: f.d, d: f.w };
};

const mat = (color: number, opts: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.05, ...opts });

/** สร้างชิ้นเฟอร์นิเจอร์ low-poly (จุดกึ่งกลางที่ 0,0 พื้นที่ y=0 ด้านหน้าหันไปทาง +z ก่อนหมุน) */
export function buildPiece(kind: FurnitureKind, colorHex?: string | null, shadows = true): THREE.Group {
  const g = new THREE.Group();
  const def = FURNITURE[kind];
  const main = colorHex ? new THREE.Color(colorHex).getHex() : def.color;
  const { w, d } = def;
  const box = (bw: number, bh: number, bd: number, color: number, x: number, y: number, z: number, extra: THREE.MeshStandardMaterialParameters = {}, round = 0.04) => {
    const geo = round > 0 && Math.min(bw, bh, bd) > round * 2.2 ? new RoundedBoxGeometry(bw, bh, bd, 2, round) : new THREE.BoxGeometry(bw, bh, bd);
    const m = new THREE.Mesh(geo, mat(color, extra));
    m.position.set(x, y + bh / 2, z);
    m.castShadow = shadows; m.receiveShadow = true;
    g.add(m);
    return m;
  };
  const wood = 0x8b6a52; const dark = 0x26262a; const white = 0xf2efeb;
  switch (kind) {
    case 'bed_double': case 'bed_single':
      box(w, 0.32, d, wood, 0, 0, 0);
      box(w - 0.08, 0.2, d - 0.15, main, 0, 0.32, 0.05);
      box(w, 0.75, 0.08, wood, 0, 0, -d / 2 + 0.04);
      box(w - 0.3, 0.1, 0.35, 0xfbf7f2, 0, 0.52, -d / 2 + 0.3);
      box(w - 0.08, 0.05, d * 0.45, 0xff8a4c, 0, 0.52, d * 0.2);
      break;
    case 'wardrobe': box(w, 2.0, d, main, 0, 0, 0); box(0.02, 1.7, 0.02, dark, 0, 0.15, d / 2); break;
    case 'nightstand': box(w, 0.5, d, main, 0, 0, 0); box(0.18, 0.3, 0.18, 0xffd8a8, 0, 0.5, 0, { emissive: 0xffb36b, emissiveIntensity: 0.4 }); break;
    case 'sofa':
      box(w, 0.42, d, main, 0, 0, 0.05);
      box(w, 0.75, 0.22, main, 0, 0, -d / 2 + 0.11);
      box(0.2, 0.6, d, main, -w / 2 + 0.1, 0, 0); box(0.2, 0.6, d, main, w / 2 - 0.1, 0, 0);
      break;
    case 'armchair':
      box(w, 0.4, d, main, 0, 0, 0); box(w, 0.75, 0.2, main, 0, 0, -d / 2 + 0.1);
      break;
    case 'coffee_table': box(w, 0.08, d, main, 0, 0.32, 0); box(w - 0.1, 0.32, d - 0.1, wood, 0, 0, 0); break;
    case 'tv':
      box(w, 0.45, d, dark, 0, 0, 0);
      box(w * 0.9, 0.75, 0.06, 0x111022, 0, 0.6, -d / 2 + 0.08, { emissive: 0x2a3a55, emissiveIntensity: 0.6 });
      break;
    case 'rug': box(w, 0.02, d, main, 0, 0, 0, { roughness: 1 }, 0); break;
    case 'bookshelf':
      box(w, 1.8, d, main, 0, 0, 0);
      for (let i = 0; i < 4; i++) box(w - 0.12, 0.25, 0.04, [0xd8cbbd, 0xffb36b, 0x8dd8e8, 0xf2efeb][i], 0, 0.15 + i * 0.42, d / 2 - 0.02, {}, 0);
      break;
    case 'plant': {
      box(0.32, 0.35, 0.32, white, 0, 0, 0);
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), mat(main, { flatShading: true }));
      leaf.position.set(0, 0.72, 0); leaf.castShadow = shadows; g.add(leaf);
      break;
    }
    case 'dining_table': box(w, 0.06, d, main, 0, 0.7, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.06, 0.7, 0.06, wood, sx * (w / 2 - 0.08), 0, sz * (d / 2 - 0.08), {}, 0); break;
    case 'chair': box(w, 0.45, d, main, 0, 0, 0); box(w, 0.45, 0.06, main, 0, 0.45, -d / 2 + 0.03); break;
    case 'counter': box(w, 0.88, d, main, 0, 0, 0); box(w, 0.04, d + 0.02, 0x5e4535, 0, 0.88, 0, {}, 0); break;
    case 'fridge': box(w, 1.8, d, main, 0, 0, 0, { metalness: 0.4, roughness: 0.4 }); box(0.03, 0.5, 0.03, dark, w / 2 - 0.1, 1.1, d / 2); break;
    case 'stove': box(w, 0.88, d, main, 0, 0, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.14, 0.02, 0.14, 0x555577, sx * 0.14, 0.88, sz * 0.14, {}, 0); break;
    case 'desk': box(w, 0.05, d, main, 0, 0.72, 0); box(0.05, 0.72, d, wood, -w / 2 + 0.05, 0, 0, {}, 0); box(0.05, 0.72, d, wood, w / 2 - 0.05, 0, 0, {}, 0);
      box(0.55, 0.35, 0.04, 0x111022, 0, 0.77, -d / 2 + 0.12, { emissive: 0x2a3a55, emissiveIntensity: 0.5 }); break;
    case 'office_chair': box(0.5, 0.08, 0.5, main, 0, 0.42, 0); box(0.08, 0.42, 0.08, 0x555577, 0, 0, 0, {}, 0); box(0.5, 0.5, 0.06, main, 0, 0.5, -0.22); break;
    case 'toilet': box(0.38, 0.4, 0.45, main, 0, 0, 0.1); box(0.42, 0.75, 0.18, main, 0, 0, -0.26); break;
    case 'sink': box(w, 0.85, d, white, 0, 0, 0); box(w - 0.15, 0.05, d - 0.15, 0x8dd8e8, 0, 0.85, 0, {}, 0); break;
    case 'bathtub': box(w, 0.55, d, main, 0, 0, 0); box(w - 0.15, 0.05, d - 0.15, 0x8dd8e8, 0, 0.52, 0, { transparent: true, opacity: 0.8 }, 0); break;
    case 'shower': box(w, 0.06, d, 0xb9b3d3, 0, 0, 0, {}, 0); box(0.03, 2.0, d, main, w / 2 - 0.02, 0, 0, { transparent: true, opacity: 0.35 }, 0); break;
    case 'washer': box(w, 0.85, d, main, 0, 0, 0); { const door = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.03, 20), mat(0x8dd8e8, { transparent: true, opacity: 0.8 })); door.rotation.x = Math.PI / 2; door.position.set(0, 0.45, d / 2 + 0.01); g.add(door); } break;
    case 'door': {
      const t = 0.18; // หนากว่าผนังเล็กน้อย ให้เห็นทั้งสองด้าน
      box(w, 2.15, t, 0x3a2a20, 0, 0, 0, {}, 0); // วงกบ
      box(w - 0.1, 2.08, t + 0.01, main, 0, 0, 0, { roughness: 0.6 }, 0);
      for (const sz of [-1, 1]) box(0.04, 0.04, 0.05, 0xd9b26a, w / 2 - 0.16, 1.0, sz * (t / 2 + 0.02), { metalness: 0.7, roughness: 0.3 }, 0);
      break;
    }
    case 'glass_door': {
      const t = 0.18;
      box(w, 2.2, t, main, 0, 0, 0, {}, 0);
      for (const sx of [-1, 1]) box(w / 2 - 0.08, 2.06, t + 0.01, 0xbfe6f2, sx * (w / 4 - 0.01), 0.07, 0, { transparent: true, opacity: 0.55, roughness: 0.05, emissive: 0x8dd8e8, emissiveIntensity: 0.15 }, 0);
      break;
    }
    case 'window': {
      const t = 0.18;
      box(w, 1.3, t, main, 0, 0.9, 0, {}, 0); // กรอบ
      box(w - 0.1, 1.2, t + 0.01, 0xbfe6f2, 0, 0.95, 0, { transparent: true, opacity: 0.55, roughness: 0.05, emissive: 0x8dd8e8, emissiveIntensity: 0.15 }, 0);
      box(0.04, 1.2, t + 0.02, main, 0, 0.95, 0, {}, 0);
      box(w + 0.1, 0.05, t + 0.1, 0xe8e2da, 0, 0.86, 0, {}, 0); // ขอบล่าง
      break;
    }
    case 'stairs': for (let i = 0; i < 12; i++) box(w, 0.25 * (i + 1), d / 12, main, 0, 0, -d / 2 + (i + 0.5) * (d / 12), {}, 0); break;
    case 'car':
      box(w, 0.55, d, main, 0, 0.25, 0, { metalness: 0.5, roughness: 0.35 }, 0.12);
      box(w - 0.15, 0.45, d * 0.5, main, 0, 0.8, -0.1, { metalness: 0.5, roughness: 0.35 }, 0.12);
      box(w - 0.12, 0.38, d * 0.48, 0x1c2a4a, 0, 0.84, -0.1, { transparent: true, opacity: 0.6 }, 0.1);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.22, 18), mat(0x1a1830));
        wh.rotation.z = Math.PI / 2; wh.position.set(sx * (w / 2 - 0.08), 0.33, sz * (d / 2 - 0.85)); g.add(wh);
      }
      break;
  }
  return g;
}

// ชุดเฟอร์นิเจอร์เริ่มต้นตามประเภทห้อง (เหมือน backend furnishRoom) — ใช้ตอนผังยังไม่เคยจัดเอง / ห้องใหม่
const SETS: Record<string, [FurnitureKind, number, number, number][]> = {
  living: [['rug', 0.5, 0.55, 0], ['sofa', 0.5, 0.85, 180], ['coffee_table', 0.5, 0.55, 0], ['tv', 0.5, 0.08, 0], ['plant', 0.9, 0.88, 0]],
  dining: [['dining_table', 0.5, 0.5, 0], ['chair', 0.3, 0.5, 0], ['chair', 0.7, 0.5, 0], ['chair', 0.5, 0.22, 0], ['chair', 0.5, 0.78, 0]],
  kitchen: [['counter', 0.5, 0.1, 0], ['fridge', 0.88, 0.85, 0], ['stove', 0.2, 0.1, 0]],
  bedroom: [['bed_double', 0.45, 0.45, 0], ['nightstand', 0.12, 0.15, 0], ['wardrobe', 0.85, 0.9, 0]],
  bathroom: [['toilet', 0.25, 0.2, 0], ['sink', 0.7, 0.12, 0], ['shower', 0.75, 0.75, 0]],
  work: [['desk', 0.5, 0.15, 0], ['office_chair', 0.5, 0.4, 0], ['bookshelf', 0.15, 0.9, 0]],
  hall: [['stairs', 0.5, 0.5, 0]],
  garage: [['car', 0.5, 0.5, 0]],
};
const r2 = (n: number) => Math.round(n * 100) / 100;
export function furnishRoom(room: { kind: string; floor: number; x: number; z: number; w: number; d: number }): FurnitureItem[] {
  const out: FurnitureItem[] = [];
  for (const [kind, fx, fz, rot] of SETS[room.kind] || []) {
    const s = sizeOf(kind, rot);
    if (s.w > room.w - 0.2 || s.d > room.d - 0.2) continue;
    const x = Math.min(Math.max(room.x + fx * room.w, room.x + s.w / 2 + 0.05), room.x + room.w - s.w / 2 - 0.05);
    const z = Math.min(Math.max(room.z + fz * room.d, room.z + s.d / 2 + 0.05), room.z + room.d - s.d / 2 - 0.05);
    out.push({ kind, floor: room.floor, x: r2(x), z: r2(z), rot });
  }
  return out;
}
