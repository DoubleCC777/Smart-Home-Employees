import type { Device, DeviceKind, RoomKind } from '@/types';
import { kindInfo, ON_OFF_KINDS } from '@/utils/deviceTypes';

export const deviceIcon = new Proxy({} as Record<DeviceKind, string>, { get: (_t, k: string) => kindInfo(k).icon });
export const deviceKindLabel = new Proxy({} as Record<DeviceKind, string>, { get: (_t, k: string) => kindInfo(k).label });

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

const vacStatus: Record<string, string> = { cleaning: 'กำลังดูดฝุ่น', docked: 'อยู่ที่แท่นชาร์จ', returning: 'กำลังกลับแท่น', idle: 'รอคำสั่ง', paused: 'หยุดชั่วคราว', error: 'ขัดข้อง' };

/** ข้อความสถานะสั้นๆ ของอุปกรณ์ */
export function deviceStateText(d: Device): string {
  if (!d.online) return 'ออฟไลน์';
  const s = d.state;
  const onOff = (extra = '') => (s.on ? `เปิด${extra}` : 'ปิด');
  switch (d.kind) {
    case 'light': return s.on ? `เปิด · ${s.brightness ?? 100}%` : 'ปิด';
    case 'ac': return s.on ? `${acMode[String(s.mode)] || (s.mode === 'heat' ? 'ทำความร้อน' : 'เปิด')} ${s.temp ?? '-'}°C` : 'ปิด';
    case 'plug': return s.on ? `เปิด · ${s.power_w ?? 0} W` : 'ปิด';
    case 'curtain': case 'garage_door': return Number(s.position) >= 100 ? 'เปิดสุด' : Number(s.position) <= 0 ? 'ปิดอยู่' : `เปิด ${s.position}%`;
    case 'lock': return s.locked === false ? 'ปลดล็อกอยู่' : s.locked ? 'ล็อกแล้ว' : '-';
    case 'fan': case 'air_purifier': return onOff(s.speed != null ? ` · ${s.speed}%` : '');
    case 'tv': case 'speaker': return onOff(s.volume != null ? ` · เสียง ${s.volume}` : '');
    case 'heater': return onOff(s.temp != null ? ` · ${s.temp}°C` : '');
    case 'vacuum': return vacStatus[String(s.status)] || String(s.status || '-');
    case 'valve': return s.on ? 'เปิดน้ำ' : 'ปิดน้ำ';
    case 'temperature': return `${s.celsius ?? '-'}°C${s.humidity != null ? ` · ชื้น ${s.humidity}%` : ''}`;
    case 'motion': return s.detected ? 'ตรวจพบความเคลื่อนไหว' : 'ปกติ';
    case 'door': return s.open ? 'เปิดอยู่' : 'ปิดอยู่';
    case 'smoke': return s.alarm ? 'ตรวจพบควัน/แก๊ส!' : 'ปกติ';
    case 'water_leak': return s.leak ? 'ตรวจพบน้ำรั่ว!' : 'ปกติ';
    case 'power_meter': return `${s.power_w ?? '-'} W`;
    case 'sensor': return s.value != null ? `${s.value}${s.unit ? ` ${s.unit}` : ''}` : '-';
    case 'camera': return 'ออนไลน์';
    default: return ON_OFF_KINDS.includes(d.kind) ? onOff() : '';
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
