import { defineStore } from 'pinia';
import { houseService } from '@/services/house.service';
import type { Dashboard, Device, HouseSummary, Room } from '@/types';

const HOUSE_KEY = 'rh_house';
export type FloorView = 'all' | number;

export const useHouseStore = defineStore('house', {
  state: () => ({
    houses: [] as HouseSummary[],
    currentId: localStorage.getItem(HOUSE_KEY) || '',
    dashboard: null as Dashboard | null,
    loading: false,
    error: '',
    selectedRoomId: '' as string,
    selectedDeviceId: '' as string,
    floor: 'all' as FloorView,
    roofVisible: false,
  }),
  getters: {
    current: (s) => s.houses.find((h) => h.id === s.currentId) || null,
    rooms: (s): Room[] => s.dashboard?.rooms || [],
    devices: (s): Device[] => s.dashboard?.devices || [],
    selectedRoom(): Room | null { return this.rooms.find((r) => r.id === this.selectedRoomId) || null; },
    selectedDevice(): Device | null { return this.devices.find((d) => d.id === this.selectedDeviceId) || null; },
    floors(): number[] { return [...new Set(this.rooms.map((r) => r.floor))].sort(); },
  },
  actions: {
    devicesOf(roomId: string) { return this.devices.filter((d) => d.room_id === roomId); },
    async loadHouses() {
      this.houses = await houseService.houses();
      // ไม่มี house_id ตายตัว: ใช้บ้านที่เลือกไว้ถ้ายังเป็นสมาชิกอยู่ ไม่งั้นใช้บ้านแรกที่มีสิทธิ์
      if (!this.houses.some((h) => h.id === this.currentId)) this.select(this.houses[0]?.id || '');
      return this.houses;
    },
    select(id: string) {
      this.currentId = id;
      this.dashboard = null;
      this.selectedRoomId = '';
      this.selectedDeviceId = '';
      if (id) localStorage.setItem(HOUSE_KEY, id); else localStorage.removeItem(HOUSE_KEY);
    },
    async loadDashboard() {
      if (!this.currentId) return;
      this.loading = true;
      this.error = '';
      try {
        this.dashboard = await houseService.dashboard(this.currentId);
      } catch (e) {
        this.error = (e as Error).message;
      } finally {
        this.loading = false;
      }
    },
    selectRoom(id: string) {
      this.selectedRoomId = id;
      this.selectedDeviceId = '';
    },
    selectDevice(id: string) {
      const d = this.devices.find((x) => x.id === id);
      this.selectedDeviceId = id;
      if (d?.room_id) this.selectedRoomId = d.room_id;
    },
    clearSelection() {
      this.selectedRoomId = '';
      this.selectedDeviceId = '';
    },
  },
});
