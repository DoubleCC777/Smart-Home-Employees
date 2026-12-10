import { io } from 'socket.io-client';
import { watch, onMounted, onBeforeUnmount } from 'vue';
import { auth } from '../api.js';

/**
 * อัปเดตหน้าเว็บทันทีเมื่ออุปกรณ์เปลี่ยน (เปิด/ปิด ออนไลน์/ออฟไลน์ เพิ่ม/ลบ) โดยไม่ต้องกดรีเฟรช
 * - ใช้ Socket.IO ตัวเดียวกับเว็บลูกบ้าน ยืนยันตัวตนด้วย token เดิม
 * - แอดมิน/นิติบุคคลได้รับการเปลี่ยนแปลงของทุกบ้านอัตโนมัติ · เจ้าของ/ลูกบ้านได้ของบ้านที่เปิดอยู่
 * - ถ้าเชื่อมต่อไม่ได้ หน้าเว็บยังใช้งานได้ตามปกติ (แค่ต้องโหลดเอง)
 */
let socket = null;
let house = '';
const handlers = new Set();

function join() { if (socket?.connected && house) socket.emit('house:join', house, () => {}); }

function ensure() {
  if (socket || !auth.token) return;
  socket = io(window.location.origin, {
    path: '/socket.io',
    auth: (cb) => cb({ token: auth.token }),
    transports: ['websocket', 'polling'],
    reconnectionDelayMax: 10000,
  });
  socket.on('connect', join);
  socket.on('house-device', (p) => handlers.forEach((h) => { try { h(p); } catch { /* ข้าม */ } }));
}

// ออกจากระบบ/เปลี่ยนบัญชี → ตัดการเชื่อมต่อเดิม แล้วต่อใหม่ด้วย token ใหม่เมื่อมีคนฟัง
watch(() => auth.token, () => { socket?.disconnect(); socket = null; if (handlers.size) ensure(); });

/** ฟังการเปลี่ยนแปลงอุปกรณ์ · houseId = เข้าห้องบ้านนั้น (เจ้าของ/ลูกบ้านต้องระบุ) · คืนฟังก์ชันเลิกฟัง */
export function onHouseDevice(fn, houseId) {
  handlers.add(fn);
  if (houseId) { house = houseId; }
  ensure(); join();
  return () => { handlers.delete(fn); if (houseId && house === houseId) { house = ''; socket?.emit('house:leave'); } };
}

/** รวมหลายเหตุการณ์ที่มาติด ๆ กันเป็นการโหลดครั้งเดียว */
export function debounce(fn, ms = 300) {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

/** ใช้ในหน้า: ฟังตอนเปิดหน้า เลิกฟังตอนออก · fn(payload) ถูกเรียกแบบรวมครั้ง (ไม่ยิงถี่) */
export function useLiveDevices(fn, houseId) {
  const run = debounce(fn, 400);
  let off = null;
  onMounted(() => { off = onHouseDevice((p) => { if (!houseId || p.house_id === houseId) run(p); }, houseId); });
  onBeforeUnmount(() => off?.());
}
