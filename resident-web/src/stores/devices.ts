import { defineStore } from 'pinia';
import { useHouseStore } from './house';

/** สถานะอุปกรณ์ — ส่วนที่ 2 จะเพิ่มการสั่งงานและอัปเดตแบบ Real-time (Socket.IO) ที่นี่ */
export const useDevicesStore = defineStore('devices', {
  getters: {
    all: () => useHouseStore().devices,
    lights: () => useHouseStore().devices.filter((d) => d.kind === 'light'),
    offline: () => useHouseStore().devices.filter((d) => !d.online),
  },
});
