// ชนิดอุปกรณ์ทั้งหมด (ชุดเดียวกับ backend/src/domain/deviceControl.js) — เพิ่มชนิดใหม่ที่นี่ + ฝั่ง backend
export const DEVICE_KIND_LIST = [
  'light', 'switch', 'plug', 'ac', 'fan', 'curtain', 'garage_door', 'lock', 'tv', 'speaker', 'vacuum', 'heater',
  'humidifier', 'air_purifier', 'valve', 'siren', 'camera', 'motion', 'door', 'smoke', 'water_leak', 'temperature',
  'power_meter', 'sensor', 'other',
] as const;
export type DeviceKindName = (typeof DEVICE_KIND_LIST)[number];

interface KindInfo { label: string; icon: string; color: string; sensor?: boolean }
export const DEVICE_INFO: Record<DeviceKindName, KindInfo> = {
  light: { label: 'ไฟอัจฉริยะ', icon: 'mdi-lightbulb-on-outline', color: '#ffc94d' },
  switch: { label: 'สวิตช์', icon: 'mdi-light-switch', color: '#ffa45c' },
  plug: { label: 'ปลั๊กอัจฉริยะ', icon: 'mdi-power-socket-de', color: '#ffa45c' },
  ac: { label: 'เครื่องปรับอากาศ', icon: 'mdi-air-conditioner', color: '#5cc8ff' },
  fan: { label: 'พัดลม', icon: 'mdi-fan', color: '#5cc8ff' },
  curtain: { label: 'ม่านไฟฟ้า', icon: 'mdi-curtains', color: '#e0b07a' },
  garage_door: { label: 'ประตูโรงรถ/รั้ว', icon: 'mdi-garage-variant', color: '#e0b07a' },
  lock: { label: 'กลอนประตู', icon: 'mdi-lock-outline', color: '#7fe0b0' },
  tv: { label: 'ทีวี', icon: 'mdi-television', color: '#9aa4b2' },
  speaker: { label: 'ลำโพง', icon: 'mdi-speaker', color: '#9aa4b2' },
  vacuum: { label: 'หุ่นยนต์ดูดฝุ่น', icon: 'mdi-robot-vacuum', color: '#9aa4b2' },
  heater: { label: 'เครื่องทำน้ำอุ่น', icon: 'mdi-water-boiler', color: '#ff7a5c' },
  humidifier: { label: 'เครื่องเพิ่มความชื้น', icon: 'mdi-air-humidifier', color: '#5cc8ff' },
  air_purifier: { label: 'เครื่องฟอกอากาศ', icon: 'mdi-air-purifier', color: '#7fe0b0' },
  valve: { label: 'วาล์วน้ำ', icon: 'mdi-pipe-valve', color: '#5cc8ff' },
  siren: { label: 'ไซเรน', icon: 'mdi-alarm-light-outline', color: '#ff7a8a' },
  camera: { label: 'กล้องวงจรปิด', icon: 'mdi-cctv', color: '#ff7a8a', sensor: true },
  motion: { label: 'เซนเซอร์ตรวจจับ', icon: 'mdi-motion-sensor', color: '#ff7a8a', sensor: true },
  door: { label: 'เซนเซอร์ประตู/หน้าต่าง', icon: 'mdi-door-sliding', color: '#ff7a8a', sensor: true },
  smoke: { label: 'เซนเซอร์ควัน/แก๊ส', icon: 'mdi-smoke-detector-variant', color: '#ff7a8a', sensor: true },
  water_leak: { label: 'เซนเซอร์น้ำรั่ว', icon: 'mdi-water-alert-outline', color: '#5cc8ff', sensor: true },
  temperature: { label: 'เซนเซอร์อุณหภูมิ', icon: 'mdi-thermometer', color: '#7fe0b0', sensor: true },
  power_meter: { label: 'มิเตอร์ไฟฟ้า', icon: 'mdi-meter-electric-outline', color: '#ffc94d', sensor: true },
  sensor: { label: 'เซนเซอร์อื่นๆ', icon: 'mdi-leak', color: '#9aa4b2', sensor: true },
  other: { label: 'อุปกรณ์อื่นๆ', icon: 'mdi-devices', color: '#9aa4b2' },
};
export const kindInfo = (k: string): KindInfo => DEVICE_INFO[k as DeviceKindName] || DEVICE_INFO.other;

/** ตัวเชื่อม → ชื่อที่แสดงบนการ์ดอุปกรณ์ */
export const INTEGRATION_LABEL: Record<string, string> = {
  homeassistant: 'Home Assistant', mqtt: 'MQTT', webhook: 'Webhook', hub: 'ฮับในบ้าน', simulated: 'อุปกรณ์ทดลอง', project: 'ระบบโครงการ',
};

/** ชนิดที่สั่งเปิด/ปิดได้ (สวิตช์ลัดในรายการ) */
export const ON_OFF_KINDS: string[] = ['light', 'switch', 'plug', 'ac', 'fan', 'tv', 'speaker', 'heater', 'humidifier', 'air_purifier', 'valve', 'siren', 'other'];
