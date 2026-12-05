import type { Device, DeviceKind, RoomKind } from '@/types';

export const deviceIcon: Record<DeviceKind, string> = {
  light: 'mdi-lightbulb-on-outline',
  ac: 'mdi-air-conditioner',
  plug: 'mdi-power-socket-de',
  curtain: 'mdi-curtains',
  camera: 'mdi-cctv',
  motion: 'mdi-motion-sensor',
  temperature: 'mdi-thermometer',
};

export const deviceKindLabel: Record<DeviceKind, string> = {
  light: 'ไฟอัจฉริยะ',
  ac: 'เครื่องปรับอากาศ',
  plug: 'ปลั๊กอัจฉริยะ',
  curtain: 'ม่านไฟฟ้า',
  camera: 'กล้องวงจรปิด',
  motion: 'เซนเซอร์ตรวจจับ',
  temperature: 'เซนเซอร์อุณหภูมิ',
};

export const roomIcon: Record<RoomKind, string> = {
  living: 'mdi-sofa-outline',
  dining: 'mdi-silverware-fork-knife',
  kitchen: 'mdi-fridge-outline',
  bedroom: 'mdi-bed-outline',
  bathroom: 'mdi-shower',
  hall: 'mdi-stairs',
  work: 'mdi-desk',
  garage: 'mdi-garage',
  other: 'mdi-door',
};

const acMode: Record<string, string> = { cool: 'เย็น', dry: 'ลดความชื้น', fan: 'พัดลม', auto: 'อัตโนมัติ' };

/** ข้อความสถานะสั้นๆ ของอุปกรณ์ */
export function deviceStateText(d: Device): string {
  if (!d.online) return 'ออฟไลน์';
  const s = d.state;
  switch (d.kind) {
    case 'light': return s.on ? `เปิด · ${s.brightness ?? 100}%` : 'ปิด';
    case 'ac': return s.on ? `${acMode[String(s.mode)] || 'เปิด'} ${s.temp ?? '-'}°C` : 'ปิด';
    case 'plug': return s.on ? `เปิด · ${s.power_w ?? 0} W` : 'ปิด';
    case 'curtain': return Number(s.position) >= 100 ? 'เปิดสุด' : Number(s.position) <= 0 ? 'ปิดอยู่' : `เปิด ${s.position}%`;
    case 'temperature': return `${s.celsius ?? '-'}°C · ชื้น ${s.humidity ?? '-'}%`;
    case 'motion': return s.detected ? 'ตรวจพบความเคลื่อนไหว' : 'ปกติ';
    case 'camera': return 'ออนไลน์';
    default: return '';
  }
}

export function timeAgo(iso?: string | null) {
  if (!iso) return '';
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return 'เมื่อสักครู่';
  if (diff < 3600) return `${Math.floor(diff / 60)} นาทีที่แล้ว`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} ชม.ที่แล้ว`;
  return new Date(iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
}

export const watts = (w: number) => (w >= 1000 ? `${(w / 1000).toFixed(1)} kW` : `${Math.round(w)} W`);

export const initialOf = (name: string) => {
  const s = (name || '').replace(/^(คุณ|นาย|นางสาว|นาง|แม่บ้าน)\s*/, '').trim();
  return s ? s[0] : '?';
};
