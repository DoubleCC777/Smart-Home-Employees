// ผังห้องเริ่มต้นของบ้านแต่ละแบบ (ใช้วาดบ้าน 3D ก่อนที่นิติบุคคลจะใส่ผังจริง)
// ตำแหน่งเป็นสัดส่วนของขนาดบ้าน [x, z, กว้าง, ลึก] แล้วคูณเป็นเมตร
// แกน: x = ซ้าย→ขวา, z = หลังบ้าน→หน้าบ้าน (ประตูหน้าอยู่ฝั่ง z มาก)

export const FOOTPRINT = {
  detached: { w: 11, d: 9 },
  twin: { w: 9, d: 8.5 },
  townhome: { w: 6.5, d: 10 },
  default: { w: 10, d: 8.5 },
};

const TEMPLATE = [
  // ชั้น 1
  { key: 'living', name: 'ห้องนั่งเล่น', kind: 'living', floor: 1, r: [0, 0, 0.55, 0.6] },
  { key: 'dining', name: 'ห้องรับประทานอาหาร', kind: 'dining', floor: 1, r: [0.55, 0, 0.45, 0.45] },
  { key: 'kitchen', name: 'ห้องครัว', kind: 'kitchen', floor: 1, r: [0.55, 0.45, 0.45, 0.55] },
  { key: 'bath1', name: 'ห้องน้ำชั้นล่าง', kind: 'bathroom', floor: 1, r: [0, 0.6, 0.25, 0.4] },
  { key: 'hall', name: 'โถงบันได', kind: 'hall', floor: 1, r: [0.25, 0.6, 0.3, 0.4] },
  // ชั้น 2
  { key: 'master', name: 'ห้องนอนใหญ่', kind: 'bedroom', floor: 2, r: [0, 0, 0.55, 0.6] },
  { key: 'bed2', name: 'ห้องนอนเล็ก', kind: 'bedroom', floor: 2, r: [0.55, 0, 0.45, 0.5] },
  { key: 'bath2', name: 'ห้องน้ำชั้นบน', kind: 'bathroom', floor: 2, r: [0.55, 0.5, 0.45, 0.5] },
  { key: 'work', name: 'ห้องทำงาน', kind: 'work', floor: 2, r: [0, 0.6, 0.55, 0.4] },
];

const round = (n) => Math.round(n * 100) / 100;

export function templateRooms(houseType) {
  const f = FOOTPRINT[houseType] || FOOTPRINT.default;
  return TEMPLATE.map((t, i) => ({
    key: t.key, name: t.name, kind: t.kind, floor: t.floor, sort: i,
    x: round(t.r[0] * f.w), z: round(t.r[1] * f.d), w: round(t.r[2] * f.w), d: round(t.r[3] * f.d),
  }));
}

// อุปกรณ์ตัวอย่างต่อห้อง: [ชนิด, ชื่อ, ตำแหน่งในห้อง fx, ความสูง y, fz, สถานะเริ่มต้น]
const DEVICE_TEMPLATE = {
  living: [
    ['light', 'ไฟเพดาน', 0.5, 2.6, 0.5, { on: true, brightness: 80, color: '#FFD8A8' }],
    ['ac', 'แอร์ห้องนั่งเล่น', 0.5, 2.3, 0.04, { on: true, temp: 25, mode: 'cool', fan: 'auto' }],
    ['curtain', 'ม่านหน้าต่าง', 0.04, 1.6, 0.5, { position: 70 }],
    ['plug', 'ปลั๊กทีวี', 0.85, 0.4, 0.06, { on: true, power_w: 95 }],
    ['temperature', 'เซนเซอร์อุณหภูมิ', 0.95, 1.5, 0.95, { celsius: 26.4, humidity: 58 }],
    ['motion', 'เซนเซอร์ตรวจจับความเคลื่อนไหว', 0.05, 2.5, 0.05, { detected: false }],
  ],
  dining: [['light', 'โคมไฟโต๊ะอาหาร', 0.5, 2.4, 0.5, { on: true, brightness: 70, color: '#FFE2B8' }]],
  kitchen: [
    ['light', 'ไฟครัว', 0.5, 2.6, 0.5, { on: false, brightness: 100, color: '#FFFFFF' }],
    ['plug', 'ปลั๊กตู้เย็น', 0.9, 0.4, 0.1, { on: true, power_w: 120 }],
  ],
  bathroom: [['light', 'ไฟห้องน้ำ', 0.5, 2.5, 0.5, { on: false, brightness: 100, color: '#FFFFFF' }]],
  hall: [
    ['light', 'ไฟโถง', 0.5, 2.6, 0.5, { on: false, brightness: 60, color: '#FFD8A8' }],
    ['motion', 'เซนเซอร์โถงบันได', 0.9, 2.4, 0.9, { detected: false }],
  ],
  bedroom: [
    ['light', 'ไฟห้องนอน', 0.5, 2.6, 0.5, { on: false, brightness: 40, color: '#FFC48A' }],
    ['ac', 'แอร์ห้องนอน', 0.5, 2.3, 0.04, { on: false, temp: 26, mode: 'cool', fan: 'low' }],
    ['curtain', 'ม่านห้องนอน', 0.04, 1.6, 0.5, { position: 20 }],
    ['temperature', 'เซนเซอร์ห้องนอน', 0.95, 1.5, 0.9, { celsius: 27.1, humidity: 61 }],
  ],
  work: [
    ['light', 'ไฟห้องทำงาน', 0.5, 2.6, 0.5, { on: true, brightness: 90, color: '#FFFFFF' }],
    ['plug', 'ปลั๊กคอมพิวเตอร์', 0.9, 0.4, 0.1, { on: true, power_w: 180 }],
    ['curtain', 'ม่านห้องทำงาน', 0.04, 1.6, 0.5, { position: 100 }],
  ],
};

/** อุปกรณ์ตัวอย่างของห้อง (ตำแหน่งเป็นเมตรในผังบ้าน) */
export function templateDevices(room, { bedroomIndex = 0 } = {}) {
  let list = DEVICE_TEMPLATE[room.kind] || [];
  if (room.kind === 'bedroom' && bedroomIndex > 0) list = list.filter(([k]) => k !== 'temperature' && k !== 'curtain');
  return list.map(([kind, name, fx, y, fz, state]) => ({
    kind, name, roomId: room.id, state,
    x: round(room.x + fx * room.w), y, z: round(room.z + fz * room.d),
  }));
}

/** จุดติดกล้องรอบบ้าน (นอกตัวบ้าน) เรียงตามลำดับกล้อง */
export function cameraSpots(footprint) {
  const { w, d } = footprint;
  return [
    { x: round(w * 0.2), y: 2.7, z: round(d + 0.15) },
    { x: round(w * 0.85), y: 2.7, z: round(d + 0.15) },
    { x: round(w + 0.15), y: 2.7, z: round(d * 0.3) },
    { x: -0.15, y: 2.7, z: round(d * 0.5) },
    { x: round(w * 0.5), y: 2.7, z: -0.15 },
  ];
}

/** พลังงาน (วัตต์): ใช้ค่าที่อุปกรณ์รายงานจริง (power_w) ก่อน ไม่มีจึงประมาณจากสถานะ */
const TYPICAL_W = { ac: 900, heater: 3500, fan: 45, tv: 110, speaker: 15, vacuum: 30, humidifier: 25, air_purifier: 35, switch: 0 };
export function estimateWatts(dev) {
  const s = dev.state || {};
  if (s.power_w != null && Number.isFinite(Number(s.power_w))) return dev.kind === 'power_meter' ? 0 : Math.max(0, Math.round(Number(s.power_w)));
  if (!isOn(dev)) return dev.kind === 'curtain' || dev.kind === 'garage_door' ? 0 : (['light', 'ac', 'plug', ...Object.keys(TYPICAL_W)].includes(dev.kind) ? 0 : 1);
  if (dev.kind === 'light') return Math.round(12 * (Number(s.brightness ?? 100) / 100));
  return TYPICAL_W[dev.kind] ?? 0;
}

export function isOn(dev) {
  const s = dev.state || {};
  if (dev.kind === 'curtain' || dev.kind === 'garage_door') return Number(s.position || 0) > 0;
  if (dev.kind === 'lock') return s.locked === false;
  if (dev.kind === 'vacuum') return s.status === 'cleaning';
  if ('on' in s) return !!s.on;
  return false;
}
