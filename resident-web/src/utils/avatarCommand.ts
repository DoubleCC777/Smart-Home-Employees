import type { Device, DevicePatch, Room } from '@/types';

// แปลคำสั่งข้อความภาษาไทยง่ายๆ สำหรับตัวละคร — ไม่ใช้ AI ภายนอก (ข้อมูลบ้านไม่ออกไปไหน)
// ตัวอย่าง: "ไปห้องครัว" · "เปิดไฟห้องนอน" · "ปิดแอร์ห้องนั่งเล่น" · "ปิดไฟทั้งหมด" · "เข้านอน" (ฉากสำเร็จรูป)
export type AvatarCommand =
  | { type: 'walk'; room: Room }
  | { type: 'control'; room: Room | null; devices: Device[]; patch: DevicePatch; text: string }
  | { type: 'scene'; key: string; name: string }
  | { type: 'unknown'; text: string };

const KIND_WORDS: [RegExp, string[]][] = [
  [/ไฟ|หลอด|โคม/, ['light']],
  [/แอร์|เครื่องปรับอากาศ/, ['ac']],
  [/ม่าน/, ['curtain']],
  [/ปลั๊ก/, ['plug']],
  [/พัดลม/, ['fan']],
  [/ทีวี|โทรทัศน์/, ['tv']],
  [/สวิตช์/, ['switch']],
  [/ประตูโรงรถ|ประตูรั้ว/, ['garage_door']],
  [/ทุกอย่าง|อุปกรณ์|ทั้งหมด/, ['light', 'ac', 'plug', 'fan', 'tv', 'switch']],
];
const SCENES: [RegExp, string][] = [[/กลับบ้าน|ถึงบ้าน/, 'arrive'], [/ออกจากบ้าน|ไปข้างนอก/, 'leave'], [/เข้านอน|ฝันดี|นอนแล้ว/, 'sleep'], [/ตื่นนอน|อรุณ/, 'wake'], [/ดูหนัง|โหมดหนัง/, 'movie']];

const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();

/** หาห้องจากชื่อที่พิมพ์ (จับคำยาวที่สุดก่อน: "ห้องนอนใหญ่" ชนะ "ห้องนอน") */
export function findRoom(text: string, rooms: Room[]): Room | null {
  const t = norm(text);
  const hits = rooms.filter((r) => t.includes(norm(r.name)) || t.includes(norm(r.name).replace(/^ห้อง/, '')));
  return hits.sort((a, b) => b.name.length - a.name.length)[0] || null;
}

export function parseCommand(text: string, rooms: Room[], devices: Device[], sceneNames: { key: string; name: string }[] = []): AvatarCommand {
  const t = text.trim();
  if (!t) return { type: 'unknown', text };
  const room = findRoom(t, rooms);
  const on = /เปิด/.test(t); const off = /ปิด/.test(t) && !/เปิด/.test(t);
  if (on || off) {
    const kinds = KIND_WORDS.find(([re]) => re.test(t))?.[1];
    if (kinds) {
      const list = devices.filter((d) => kinds.includes(d.kind) && (!room || d.room_id === room.id) && d.online);
      const patch: DevicePatch = kinds.length === 1 && (kinds[0] === 'curtain' || kinds[0] === 'garage_door') ? { position: on ? 100 : 0 } : { on };
      return { type: 'control', room, devices: list, patch, text: t };
    }
  }
  for (const [re, key] of SCENES) if (re.test(t)) {
    const sc = sceneNames.find((s) => s.key === key);
    if (sc) return { type: 'scene', key, name: sc.name };
  }
  const byName = sceneNames.find((s) => norm(t).includes(norm(s.name)));
  if (byName) return { type: 'scene', key: byName.key, name: byName.name };
  if (room) return { type: 'walk', room };
  return { type: 'unknown', text: t };
}
