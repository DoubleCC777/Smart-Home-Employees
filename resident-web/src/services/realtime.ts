import { io, type Socket } from 'socket.io-client';
import { API_BASE, USE_MOCK, tokenStore } from './api';

/**
 * Socket.IO ไปยังหลังบ้าน — สถานะอุปกรณ์ ผลคำสั่ง เหตุการณ์ใหม่ และโหมดบ้าน แบบทันที
 * เข้าได้เฉพาะห้องของบ้านที่เป็นสมาชิก (หลังบ้านตรวจสิทธิ์ทุกครั้ง) · ถ้าเชื่อมต่อไม่ได้ หน้าเว็บยังใช้งานได้ด้วยการโหลดซ้ำ
 */
type Handler = (payload: any) => void; // eslint-disable-line @typescript-eslint/no-explicit-any
const handlers = new Map<string, Set<Handler>>();
let socket: Socket | null = null;
let house = '';
let connected = false;
const listeners = new Set<(c: boolean) => void>();

function origin() {
  return API_BASE.startsWith('http') ? new URL(API_BASE).origin : window.location.origin;
}

function join() {
  if (socket && connected && house) socket.emit('house:join', house, () => {});
}

export const realtime = {
  get connected() { return connected; },
  onStatus(fn: (c: boolean) => void) { listeners.add(fn); return () => listeners.delete(fn); },
  connect(houseId: string) {
    house = houseId;
    if (USE_MOCK) return;
    const token = tokenStore.get();
    if (!token) return;
    if (!socket) {
      socket = io(origin(), { path: '/socket.io', auth: (cb) => cb({ token: tokenStore.get() }), transports: ['websocket', 'polling'], reconnectionDelayMax: 10000 });
      socket.on('connect', () => { connected = true; listeners.forEach((l) => l(true)); join(); });
      socket.on('disconnect', () => { connected = false; listeners.forEach((l) => l(false)); });
      socket.onAny((ev: string, payload: unknown) => handlers.get(ev)?.forEach((h) => h(payload)));
    } else {
      join();
    }
  },
  disconnect() {
    socket?.disconnect();
    socket = null;
    connected = false;
    house = '';
    listeners.forEach((l) => l(false));
  },
  on(ev: 'device' | 'command' | 'event' | 'mode' | 'scene', fn: Handler) {
    if (!handlers.has(ev)) handlers.set(ev, new Set());
    handlers.get(ev)!.add(fn);
    return () => handlers.get(ev)?.delete(fn);
  },
};
