// แคตตาล็อกชนิดเหตุการณ์: ใช้ร่วมกันทั้งการแจ้งเตือน เทมเพลต และหน้าเว็บ
// category: security (กล้อง) | presence (geofence) | energy | system
export const EVENT_TYPES = Object.freeze({
  person_dwell:   { label: 'มีคนยืนหน้าบ้านนาน', category: 'security', severity: 'critical', awayOnly: false,
    title: '⚠️ มีคนยืนหน้าบ้าน {house}', body: 'ตรวจพบบุคคลอยู่บริเวณ {camera} นาน {minutes} นาที เมื่อ {time}' },
  person:         { label: 'ตรวจพบบุคคล', category: 'security', severity: 'info', awayOnly: true,
    title: 'ตรวจพบบุคคล · {house}', body: 'กล้อง {camera} ตรวจพบบุคคล เมื่อ {time}' },
  vehicle:        { label: 'ตรวจพบรถ', category: 'security', severity: 'info', awayOnly: true,
    title: 'มีรถจอดหน้าบ้าน · {house}', body: 'กล้อง {camera} ตรวจพบยานพาหนะ เมื่อ {time}' },
  pet:            { label: 'ตรวจพบสัตว์เลี้ยง', category: 'security', severity: 'info', awayOnly: true,
    title: 'ตรวจพบสัตว์ · {house}', body: 'กล้อง {camera} ตรวจพบสัตว์ เมื่อ {time}' },
  parcel:         { label: 'มีพัสดุมาส่ง', category: 'security', severity: 'info', awayOnly: false,
    title: '📦 มีพัสดุมาส่ง · {house}', body: 'ตรวจพบพัสดุวางที่ {camera} เมื่อ {time}' },
  camera_offline: { label: 'กล้องออฟไลน์', category: 'system', severity: 'warning', awayOnly: false,
    title: 'กล้องออฟไลน์ · {house}', body: 'กล้อง {camera} ขาดการเชื่อมต่อตั้งแต่ {time}' },
  geofence_leave: { label: 'ออกจากบ้าน', category: 'presence', severity: 'info', awayOnly: false,
    title: '{member} ออกจากบ้าน', body: '{member} ออกนอกพื้นที่บ้าน {house} เมื่อ {time}' },
  geofence_enter: { label: 'กลับถึงบ้าน', category: 'presence', severity: 'info', awayOnly: false,
    title: '{member} กลับถึงบ้าน', body: '{member} เข้าพื้นที่บ้าน {house} เมื่อ {time}' },
  mode_changed:   { label: 'เปลี่ยนโหมดรักษาความปลอดภัย', category: 'presence', severity: 'info', awayOnly: false,
    title: 'โหมดบ้าน: {mode}', body: 'บ้าน {house} เปลี่ยนเป็นโหมด {mode} ({reason}) เมื่อ {time}' },
  energy_high:    { label: 'ใช้ไฟสูงผิดปกติ', category: 'energy', severity: 'warning', awayOnly: false,
    title: '⚡ ใช้ไฟสูงผิดปกติ · {house}', body: 'วันนี้ใช้ไฟ {kwh} หน่วย สูงกว่าค่าเฉลี่ย {pct}%' },
  bill_forecast:  { label: 'คาดการณ์ค่าไฟ', category: 'energy', severity: 'info', awayOnly: false,
    title: 'ค่าไฟเดือนนี้คาดว่า {baht} บาท', body: 'บ้าน {house} คาดว่าจะใช้ไฟ {kwh} หน่วยในเดือนนี้' },
  device_control: { label: 'มีการสั่งอุปกรณ์', category: 'system', severity: 'info', awayOnly: false,
    title: '{member} สั่ง{device}: {action}', body: '{member} สั่ง{device} ({action}) บ้าน {house} เมื่อ {time}' },
  test:           { label: 'ทดสอบการแจ้งเตือน', category: 'system', severity: 'info', awayOnly: false,
    title: 'ทดสอบการแจ้งเตือน', body: 'ถ้าเห็นข้อความนี้ แปลว่าช่องทาง {channel} ใช้งานได้ ({time})' },
});

export const isEventType = (t) => Object.prototype.hasOwnProperty.call(EVENT_TYPES, t);
export const MODE_LABEL = { home: 'อยู่บ้าน', away: 'ไม่อยู่บ้าน', off: 'ปิดการแจ้งเตือน' };

/** แทนค่า {key} ในข้อความ */
export function render(text, vars) {
  return String(text).replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? vars[k] === 0 ? String(vars[k]) : ''));
}

export const thaiTime = (d) => new Date(d).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' });
