// ตัวช่วยจัดรูปแบบตัวเลข วันที่ และป้ายภาษาไทย (ใช้ทุกหน้า)
const nf = new Intl.NumberFormat('th-TH');
const nf2 = new Intl.NumberFormat('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const num = (n) => (n === null || n === undefined || Number.isNaN(Number(n)) ? '-' : nf.format(Math.round(Number(n) * 10) / 10));
export const baht = (n) => (n === null || n === undefined ? '-' : `฿${nf2.format(Number(n))}`);
export const baht0 = (n) => (n === null || n === undefined ? '-' : `฿${nf.format(Math.round(Number(n)))}`);
export const date = (d) => (d ? new Date(d).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' }) : '-');
export const dateTime = (d) => (d ? new Date(d).toLocaleString('th-TH', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '-');
export const time = (d) => (d ? new Date(d).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : '-');
export const period = (p) => { if (!p) return '-'; const [y, m] = p.split('-'); return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('th-TH', { month: 'short', year: '2-digit' }); };
export function ago(d) {
  if (!d) return '-';
  const s = Math.round((Date.now() - new Date(d)) / 1000);
  if (s < 60) return 'เมื่อสักครู่';
  if (s < 3600) return `${Math.floor(s / 60)} นาทีที่แล้ว`;
  if (s < 86400) return `${Math.floor(s / 3600)} ชม. ที่แล้ว`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} วันที่แล้ว`;
  return date(d);
}
export const dayLabel = (d) => {
  const k = new Date(d).toDateString();
  if (k === new Date().toDateString()) return 'วันนี้';
  if (k === new Date(Date.now() - 864e5).toDateString()) return 'เมื่อวาน';
  return new Date(d).toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long' });
};

export const ROLE = { admin: 'แอดมิน', developer: 'นิติบุคคล / ผู้พัฒนา', user: 'ผู้ใช้ทั่วไป' };
export const HOUSE_ROLE = { owner: 'เจ้าของบ้าน', member: 'ลูกบ้าน', guest: 'ผู้เข้าชั่วคราว', manager: 'ผู้ดูแลโครงการ' };
export const HOUSE_STATUS = { vacant: ['ว่าง', 'grey'], reserved: ['จองแล้ว', 'info'], transferred: ['โอนแล้ว', 'secondary'], occupied: ['เข้าอยู่แล้ว', 'success'] };
export const HOUSE_TYPE = { detached: 'บ้านเดี่ยว', twin: 'บ้านแฝด', townhome: 'ทาวน์โฮม', commercial: 'อาคารพาณิชย์', condo: 'ห้องชุด', office_floor: 'ชั้นสำนักงาน', zone: 'โซน', production_line: 'ไลน์ผลิต', warehouse: 'คลังสินค้า', hotel_room: 'ห้องพัก', common_area: 'พื้นที่ส่วนกลาง' };
export const PROJECT_STATUS = { planning: ['วางแผน', 'grey'], selling: ['กำลังขาย', 'info'], handover: ['กำลังส่งมอบ', 'warning'], completed: ['ปิดโครงการ', 'success'] };
export const SUB_STATUS = { trial: ['ทดลองใช้', 'info'], active: ['ใช้งาน', 'success'], expired: ['หมดอายุ', 'error'], cancelled: ['ยกเลิก', 'grey'] };
export const INV_STATUS = { issued: ['รอชำระ', 'warning'], paid: ['ชำระแล้ว', 'success'], overdue: ['ค้างชำระ', 'error'], void: ['ยกเลิก', 'grey'] };
export const PAY_METHOD = { transfer: 'โอนเงิน', promptpay: 'พร้อมเพย์', card: 'บัตรเครดิต', cash: 'เงินสด', other: 'อื่นๆ' };
export const MODE = { home: ['อยู่บ้าน', 'mdi-home-account', 'success'], away: ['ไม่อยู่บ้าน', 'mdi-shield-lock', 'warning'], off: ['ปิดแจ้งเตือน', 'mdi-bell-off', 'grey'] };
export const DEVICE = {
  camera: ['กล้อง', 'mdi-cctv'], doorbell: ['กริ่งกล้อง', 'mdi-doorbell-video'], inverter: ['อินเวอร์เตอร์', 'mdi-solar-power-variant'],
  meter: ['มิเตอร์ไฟ', 'mdi-meter-electric'], hub: ['ฮับ', 'mdi-router-wireless'], sensor: ['เซนเซอร์', 'mdi-motion-sensor'],
  light: ['หลอดไฟ', 'mdi-lightbulb-outline'], switch: ['ปลั๊ก/สวิตช์', 'mdi-power-socket-eu'], lock: ['ล็อกประตู', 'mdi-lock-smart'], siren: ['ไซเรน', 'mdi-alarm-light-outline'],
  ac: ['แอร์', 'mdi-air-conditioner'], fan: ['พัดลม', 'mdi-fan'], curtain: ['ม่านไฟฟ้า', 'mdi-curtains'],
  pump: ['ปั๊มน้ำ', 'mdi-water-pump'], heater: ['เครื่องทำน้ำอุ่น', 'mdi-water-boiler'], gate: ['ประตูรั้วไฟฟ้า', 'mdi-gate'],
};
export const EVENT = {
  person_dwell: { icon: 'mdi-account-alert', color: '#ff5a5f' }, person: { icon: 'mdi-walk', color: '#6cb6ff' },
  vehicle: { icon: 'mdi-car', color: '#ffb347' }, pet: { icon: 'mdi-paw', color: '#c39bff' }, parcel: { icon: 'mdi-package-variant-closed', color: '#3ddc97' },
  camera_offline: { icon: 'mdi-cctv-off', color: '#ff8a65' }, geofence_leave: { icon: 'mdi-exit-run', color: '#90a4ae' },
  geofence_enter: { icon: 'mdi-home-import-outline', color: '#3ddc97' }, mode_changed: { icon: 'mdi-shield-sync', color: '#ffb347' },
  energy_high: { icon: 'mdi-flash-alert', color: '#ff6a3d' }, bill_forecast: { icon: 'mdi-cash-clock', color: '#ffb347' }, device_control: { icon: 'mdi-remote', color: '#6cb6ff' }, invoice: { icon: 'mdi-receipt-text-outline', color: '#ffb347' }, test: { icon: 'mdi-bell-check', color: '#6cb6ff' },
};
export const eventStyle = (t) => EVENT[t] || { icon: 'mdi-bell', color: '#90a4ae' };
export const SEVERITY = { info: ['ทั่วไป', 'info'], warning: ['เตือน', 'warning'], critical: ['ด่วน', 'error'] };
export const CHANNEL = { inapp: ['ในแอป', 'mdi-bell'], push: ['Push', 'mdi-cellphone-message'], line: ['LINE', 'mdi-chat'] };
