// ฉากสำเร็จรูป: ค่าเริ่มต้นสร้างจากอุปกรณ์ที่มีในบ้าน (ผู้ใช้แก้รายการและตั้งเวลาได้)
export const SCENES = [
  { key: 'welcome_home', name: 'กลับถึงบ้าน', icon: 'mdi-home-heart', mode: 'home', desc: 'เปิดไฟห้องนั่งเล่น เปิดแอร์ เปิดม่าน และตั้งโหมดอยู่บ้าน' },
  { key: 'away', name: 'ออกจากบ้าน', icon: 'mdi-shield-lock', mode: 'away', desc: 'ปิดไฟและแอร์ทั้งหมด ปิดม่าน และเปิดโหมดไม่อยู่บ้าน (แจ้งเตือนคน/รถ/สัตว์)' },
  { key: 'good_night', name: 'เข้านอน', icon: 'mdi-weather-night', mode: 'home', desc: 'ปิดไฟทั้งบ้าน ปิดม่าน แอร์ห้องนอน 26°C', defaultTime: '22:30' },
  { key: 'morning', name: 'ตื่นนอน', icon: 'mdi-weather-sunset-up', mode: 'home', desc: 'เปิดม่าน เปิดไฟห้องครัว/นั่งเล่น ปิดแอร์ห้องนอน', defaultTime: '06:30' },
  { key: 'vacation', name: 'ไปเที่ยว', icon: 'mdi-airplane', mode: 'away', desc: 'ปิดทุกอย่าง ปิดม่าน และเปิดโหมดไม่อยู่บ้านต่อเนื่อง' },
];
export const SCENE_KEYS = SCENES.map((s) => s.key);

const isBedroom = (r) => r?.kind === 'bedroom' || /นอน/.test(r?.name || '');
const isLiving = (r) => ['living', 'kitchen', 'dining', 'hall'].includes(r?.kind) || /นั่งเล่น|ครัว|รับประทาน|โถง/.test(r?.name || '');

/** รายการคำสั่งเริ่มต้นของฉาก จากอุปกรณ์ในบ้าน (devices มี kind, room_id) */
export function defaultActions(key, devices, roomsById) {
  const out = [];
  const add = (d, patch) => out.push({ device_id: d.id, patch });
  for (const d of devices) {
    const room = roomsById.get(d.room_id);
    if (d.kind === 'light') {
      if (key === 'welcome_home' && isLiving(room)) add(d, { on: true, brightness: 80 });
      else if (key === 'morning' && isLiving(room)) add(d, { on: true, brightness: 70 });
      else if (['away', 'good_night', 'vacation'].includes(key)) add(d, { on: false });
    } else if (d.kind === 'ac') {
      if (key === 'welcome_home' && isLiving(room)) add(d, { on: true, temp: 25, mode: 'cool' });
      else if (key === 'good_night') add(d, isBedroom(room) ? { on: true, temp: 26, mode: 'cool', fan: 'low' } : { on: false });
      else if (key === 'morning' && isBedroom(room)) add(d, { on: false });
      else if (['away', 'vacation'].includes(key)) add(d, { on: false });
    } else if (d.kind === 'curtain') {
      if (['welcome_home', 'morning'].includes(key)) add(d, { position: 100 });
      else add(d, { position: 0 });
    } else if (d.kind === 'plug' && key === 'vacation') {
      add(d, { on: false });
    }
  }
  return out;
}
