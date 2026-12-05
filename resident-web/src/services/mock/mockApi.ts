// ข้อมูลจำลองทั้งหมด (เปิดด้วย VITE_USE_MOCK=true) — ใช้ตอนยังไม่มีหลังบ้าน
// รูปแบบข้อมูลตรงกับ API จริงทุกตัว จึงสลับกลับไปใช้ API จริงได้โดยไม่ต้องแก้หน้าจอ
import { ApiError, delay } from '../api';
import type { Camera, ConsentChoice, ConsentPurpose, ConsentStatus, Dashboard, Device, DeviceKind, HouseSummary, Legal, Room, Session } from '@/types';

const HOUSE_ID = 'mock-house-1';
const MOCK_OTP = '123456';
let mockPin = localStorage.getItem('mock_pin') || '';

const user = { id: 'mock-user', name: 'คุณสมชาย ใจดี', phone: '081-234-5678' };
const session = (): Session => ({ token: 'mock-token', user });

const ROOMS: [string, Room['kind'], number, number, number, number, number][] = [
  ['ห้องนั่งเล่น', 'living', 1, 0, 0, 6.05, 5.4],
  ['ห้องรับประทานอาหาร', 'dining', 1, 6.05, 0, 4.95, 4.05],
  ['ห้องครัว', 'kitchen', 1, 6.05, 4.05, 4.95, 4.95],
  ['ห้องน้ำชั้นล่าง', 'bathroom', 1, 0, 5.4, 2.75, 3.6],
  ['โถงบันได', 'hall', 1, 2.75, 5.4, 3.3, 3.6],
  ['ห้องนอนใหญ่', 'bedroom', 2, 0, 0, 6.05, 5.4],
  ['ห้องนอนเล็ก', 'bedroom', 2, 6.05, 0, 4.95, 4.5],
  ['ห้องน้ำชั้นบน', 'bathroom', 2, 6.05, 4.5, 4.95, 4.5],
  ['ห้องทำงาน', 'work', 2, 0, 5.4, 6.05, 3.6],
];

const rooms: Room[] = ROOMS.map(([name, kind, floor, x, z, w, d], i) => ({
  id: `room-${i}`, house_id: HOUSE_ID, name, kind, floor, x, z, w, d, sort: i, source: 'template',
  devices: 0, active: 0, offline: 0, watts: 0, temperature: null, humidity: null, lights_on: 0,
}));

const dev = (i: number, room: number, kind: DeviceKind, name: string, fx: number, y: number, fz: number, state: Device['state']): Device => {
  const r = rooms[room];
  const on = kind === 'curtain' ? Number(state.position) > 0 : !!state.on;
  const watts = kind === 'light' ? (state.on ? Math.round(12 * Number(state.brightness ?? 100) / 100) : 0) : kind === 'ac' ? (state.on ? 900 : 0) : kind === 'plug' ? (state.on ? Number(state.power_w) : 0) : 0;
  return {
    id: `dev-${i}`, room_id: r.id, kind, name, position: { x: r.x + fx * r.w, y, z: r.z + fz * r.d }, state,
    online: true, reported_at: new Date().toISOString(), integration: 'simulated', simulated: true, camera_id: null, watts, active: on,
  };
};

const devices: Device[] = [
  dev(1, 0, 'light', 'ไฟเพดาน', 0.5, 2.6, 0.5, { on: true, brightness: 80, color: '#FFD8A8' }),
  dev(2, 0, 'ac', 'แอร์ห้องนั่งเล่น', 0.5, 2.3, 0.04, { on: true, temp: 25, mode: 'cool', fan: 'auto' }),
  dev(3, 0, 'curtain', 'ม่านหน้าต่าง', 0.04, 1.6, 0.5, { position: 70 }),
  dev(4, 0, 'plug', 'ปลั๊กทีวี', 0.85, 0.4, 0.06, { on: true, power_w: 95 }),
  dev(5, 0, 'temperature', 'เซนเซอร์อุณหภูมิ', 0.95, 1.5, 0.95, { celsius: 26.4, humidity: 58 }),
  dev(6, 0, 'motion', 'เซนเซอร์ตรวจจับความเคลื่อนไหว', 0.05, 2.5, 0.05, { detected: false }),
  dev(7, 1, 'light', 'โคมไฟโต๊ะอาหาร', 0.5, 2.4, 0.5, { on: true, brightness: 70, color: '#FFE2B8' }),
  dev(8, 2, 'light', 'ไฟครัว', 0.5, 2.6, 0.5, { on: false, brightness: 100, color: '#FFFFFF' }),
  dev(9, 2, 'plug', 'ปลั๊กตู้เย็น', 0.9, 0.4, 0.1, { on: true, power_w: 120 }),
  dev(10, 3, 'light', 'ไฟห้องน้ำ', 0.5, 2.5, 0.5, { on: false, brightness: 100 }),
  dev(11, 4, 'light', 'ไฟโถง', 0.5, 2.6, 0.5, { on: false, brightness: 60 }),
  dev(12, 5, 'light', 'ไฟห้องนอน', 0.5, 2.6, 0.5, { on: false, brightness: 40, color: '#FFC48A' }),
  dev(13, 5, 'ac', 'แอร์ห้องนอน', 0.5, 2.3, 0.04, { on: false, temp: 26, mode: 'cool', fan: 'low' }),
  dev(14, 5, 'curtain', 'ม่านห้องนอน', 0.04, 1.6, 0.5, { position: 20 }),
  dev(15, 5, 'temperature', 'เซนเซอร์ห้องนอน', 0.95, 1.5, 0.9, { celsius: 27.1, humidity: 61 }),
  dev(16, 6, 'light', 'ไฟห้องนอนเล็ก', 0.5, 2.6, 0.5, { on: false, brightness: 40 }),
  dev(17, 7, 'light', 'ไฟห้องน้ำชั้นบน', 0.5, 2.5, 0.5, { on: false, brightness: 100 }),
  dev(18, 8, 'light', 'ไฟห้องทำงาน', 0.5, 2.6, 0.5, { on: true, brightness: 90, color: '#FFFFFF' }),
  dev(19, 8, 'plug', 'ปลั๊กคอมพิวเตอร์', 0.9, 0.4, 0.1, { on: true, power_w: 180 }),
];

for (const r of rooms) {
  const list = devices.filter((d) => d.room_id === r.id);
  const t = list.find((d) => d.kind === 'temperature')?.state;
  Object.assign(r, {
    devices: list.length, active: list.filter((d) => d.active).length, watts: list.reduce((s, d) => s + d.watts, 0),
    temperature: t ? Number(t.celsius) : null, humidity: t ? Number(t.humidity) : null,
    lights_on: list.filter((d) => d.kind === 'light' && d.active).length,
  });
}

const cameras: Camera[] = [
  { id: 'cam-1', name: 'กล้อง 1', location: 'ประตูหน้าบ้าน', kind: 'camera', model: 'จำลอง', status: 'online', last_seen: new Date().toISOString(), snapshot: null },
  { id: 'cam-2', name: 'กล้อง 2', location: 'โรงจอดรถ', kind: 'camera', model: 'จำลอง', status: 'offline', last_seen: new Date(Date.now() - 3600e3).toISOString(), snapshot: null },
];

const houses: HouseSummary[] = [
  { id: HOUSE_ID, unit_no: 'A-07', house_no: '94/7', project: 'โครงการตัวอย่าง (ข้อมูลจำลอง)', role: 'owner', security_mode: 'home', cameras: 2, members: 2 },
];

const dashboard = (): Dashboard => ({
  house: { id: HOUSE_ID, unit_no: 'A-07', house_no: '94/7', project: 'โครงการตัวอย่าง (ข้อมูลจำลอง)', province: 'กรุงเทพฯ', house_type: 'detached', area_sqm: '210', security_mode: 'home', lat: 13.75, lng: 100.5, role: 'owner' },
  footprint: { w: 11, d: 9, floors: 2 },
  stats: {
    rooms: rooms.length, devices: devices.length, devicesActive: devices.filter((d) => d.active).length, devicesOffline: 0, simulated: true,
    cameras: cameras.length, camerasOnline: 1, eventsToday: 0, unacked: 0, unread: 0, watts: devices.reduce((s, d) => s + d.watts, 0),
  },
  members: [
    { id: 'mock-user', name: 'คุณสมชาย ใจดี', presence: 'home', at: new Date().toISOString() },
    { id: 'mock-2', name: 'คุณมาลี ใจดี', presence: 'away', at: new Date().toISOString() },
  ],
  rooms, devices, cameras,
  recentEvents: [],
  subscription: { package: 'Premium', status: 'active', expires_at: null },
});

const ensurePhone = (p: string) => {
  if (String(p).replace(/\D/g, '').length < 9) throw new ApiError('กรอกเบอร์โทรศัพท์มือถือ 10 หลัก เช่น 0812345678', 400);
};

// ---- PDPA (จำลอง)
const MOCK_VERSION = '1.0 (ข้อมูลจำลอง)';
const consentKey = 'mock_consents';
const readConsents = (): ConsentChoice => { try { return JSON.parse(localStorage.getItem(consentKey) || '{}'); } catch { return {}; } };
const purposeDefs = {
  terms: { required: true, title: 'ยอมรับข้อกำหนดการใช้งาน', desc: 'กติกาการใช้เว็บลูกบ้านและบริการ Smart Home' },
  privacy: { required: true, title: 'รับทราบประกาศความเป็นส่วนตัว', desc: 'วิธีที่เราเก็บ ใช้ และดูแลข้อมูลส่วนบุคคลของคุณ' },
  location: { required: false, title: 'ใช้ตำแหน่งที่ตั้งของมือถือ', desc: 'เปลี่ยนโหมดอยู่บ้าน/ไม่อยู่บ้านอัตโนมัติ' },
  marketing: { required: false, title: 'รับข่าวสารและสิทธิพิเศษ', desc: 'ข่าวโครงการและโปรโมชัน' },
};
const consentStatus = (): ConsentStatus => {
  const c = readConsents();
  const purposes = Object.fromEntries(Object.entries(purposeDefs).map(([k, d]) => [k, { ...d, granted: !!c[k as ConsentPurpose], version: c[k as ConsentPurpose] ? MOCK_VERSION : null, at: null, current: true }])) as ConsentStatus['purposes'];
  const missing = (['terms', 'privacy'] as ConsentPurpose[]).filter((k) => !c[k]);
  return { version: MOCK_VERSION, required: missing.length > 0, missing, purposes };
};
const acceptMock = (c?: ConsentChoice) => {
  if (!consentStatus().required) return;
  if (!c?.terms || !c?.privacy) throw new ApiError('กรุณาอ่านและยอมรับเงื่อนไขก่อน', 428);
  localStorage.setItem(consentKey, JSON.stringify({ ...readConsents(), ...c }));
};

export const mockConsent = {
  legal: async (): Promise<Legal> => ({
    version: MOCK_VERSION,
    purposes: purposeDefs,
    summary: [{ icon: 'mdi-flask-outline', title: 'ข้อมูลจำลอง', text: 'โหมดนี้ไม่ได้ส่งข้อมูลไปที่หลังบ้าน' }],
    documents: {
      terms: { title: 'ข้อกำหนดการใช้งาน (จำลอง)', sections: [{ h: 'ตัวอย่าง', p: ['เนื้อหาจริงมาจากหลังบ้าน GET /api/resident/legal'] }] },
      privacy: { title: 'ประกาศความเป็นส่วนตัว (จำลอง)', sections: [{ h: 'ตัวอย่าง', p: ['เนื้อหาจริงมาจากหลังบ้าน GET /api/resident/legal'] }] },
    },
  }),
  status: async () => consentStatus(),
  update: async (c: ConsentChoice) => {
    if (c.terms === false || c.privacy === false) throw new ApiError('ถอนการยอมรับข้อกำหนดไม่ได้ในแอป', 400);
    localStorage.setItem(consentKey, JSON.stringify({ ...readConsents(), ...c }));
    return consentStatus();
  },
};

let mockAct: { at: number; consents?: ConsentChoice; cancelled: boolean; done: boolean } | null = null;

export const mockAuth = {
  start: async (phone: string) => { await delay(300); ensurePhone(phone); return { next: mockPin ? 'pin' as const : 'activate' as const, recovery: 'approval' as const, phone: '081-xxx-5678', consentRequired: consentStatus().required }; },
  // จำลองการอนุมัติของหลังบ้าน: อนุมัติอัตโนมัติหลังส่งคำขอ 6 วินาที (มีป้าย "ข้อมูลจำลอง" บนจอ)
  requestActivation: async (phone: string, purpose: 'activate' | 'reset', consents?: ConsentChoice) => {
    await delay(300); ensurePhone(phone);
    if (consentStatus().required && (!consents?.terms || !consents?.privacy)) throw new ApiError('กรุณาอ่านและยอมรับเงื่อนไขก่อน', 428);
    mockAct = { at: Date.now(), consents, cancelled: false, done: false };
    return { requestId: 'mock-req', secret: 'mock', code: '2468', purpose, status: 'pending' as const, expiresAt: new Date(Date.now() + 72 * 3600e3).toISOString(), phone: '081-xxx-5678' };
  },
  register: async (b: { phone: string; name: string; project_id: string; unit_no: string; relation: string; consents?: ConsentChoice }) => {
    await delay(300);
    mockAct = { at: Date.now(), consents: b.consents, cancelled: false, done: false };
    return { requestId: 'mock-reg', secret: 'mock', code: '1357', purpose: 'register' as const, status: 'pending' as const, expiresAt: new Date(Date.now() + 72 * 3600e3).toISOString(), phone: '08x-xxx-xxxx' };
  },
  activationStatus: async (_id: string, _s: string) => {
    await delay(150);
    const st = !mockAct || mockAct.cancelled ? 'cancelled' as const : mockAct.done ? 'completed' as const : Date.now() - mockAct.at > 6000 ? 'approved' as const : 'pending' as const;
    return { status: st, purpose: 'activate' as const, code: '2468', expiresAt: new Date(Date.now() + 3600e3).toISOString(), reason: null, phone: '081-xxx-5678' };
  },
  cancelActivation: async (_id: string, _s: string) => { if (mockAct) mockAct.cancelled = true; return { ok: true }; },
  completeActivation: async (_id: string, _s: string, pin: string) => {
    await delay(300);
    if (!mockAct || Date.now() - mockAct.at < 6000) throw new ApiError('คำขอยังรอนิติบุคคลอนุมัติ', 400);
    acceptMock(mockAct.consents);
    mockAct.done = true; mockPin = pin; localStorage.setItem('mock_pin', pin);
    return session();
  },
  requestOtp: async (phone: string) => { await delay(300); ensurePhone(phone); return { sent: true, phone: '081-xxx-5678', expiresIn: 300, cooldown: 60, live: false, devCode: MOCK_OTP }; },
  verifyOtp: async (_phone: string, code: string, consents?: ConsentChoice) => {
    await delay(300);
    if (consentStatus().required && (!consents?.terms || !consents?.privacy)) throw new ApiError('กรุณาอ่านและยอมรับเงื่อนไขก่อน', 428);
    if (code !== MOCK_OTP) throw new ApiError('รหัสไม่ถูกต้อง (ข้อมูลจำลองใช้ 123456)', 400);
    acceptMock(consents);
    return { setupToken: 'mock-setup', hasPin: !!mockPin, name: 'สมชาย' };
  },
  setupPin: async (_t: string, pin: string) => { await delay(300); mockPin = pin; localStorage.setItem('mock_pin', pin); return session(); },
  loginPin: async (_phone: string, pin: string, consents?: ConsentChoice) => {
    await delay(300);
    if (consentStatus().required && (!consents?.terms || !consents?.privacy)) throw new ApiError('กรุณาอ่านและยอมรับเงื่อนไขก่อน', 428);
    if (pin !== mockPin) throw new ApiError('PIN ไม่ถูกต้อง', 401);
    acceptMock(consents);
    return session();
  },
  unlock: async (pin: string) => { await delay(200); if (pin !== mockPin) throw new ApiError('PIN ไม่ถูกต้อง', 401); return { ok: true }; },
  changePin: async (current: string, next: string) => { if (current !== mockPin) throw new ApiError('PIN ไม่ถูกต้อง', 401); mockPin = next; localStorage.setItem('mock_pin', next); return { ok: true }; },
  me: async () => ({ user, houses }),
};

export const mockHouse = {
  houses: async () => { await delay(200); return houses; },
  dashboard: async (_id: string) => { await delay(400); return dashboard(); },
  rooms: async (_id: string) => rooms,
  notifications: async (_id: string, _p: Record<string, unknown> = {}) => ({ items: [], unread: 0 }),
};

export const mockDevice = {
  list: async (_houseId: string, roomId?: string) => (roomId ? devices.filter((d) => d.room_id === roomId) : devices),
};

export const mockCamera = {
  cameras: async (_id: string) => cameras,
  events: async (_id: string, _p: Record<string, unknown> = {}) => ({ items: [], next: null }),
};
