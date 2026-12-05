import { defineStore } from 'pinia';
import { useHouseStore } from './house';
import { api } from '@/services/features.service';
import { realtime } from '@/services/realtime';
import type { CommandStatus, Device, DeviceCommand, DevicePatch, SecurityEvent } from '@/types';

/**
 * สั่งงานอุปกรณ์ — หน้าจอเปลี่ยนสถานะเมื่อหลังบ้านยืนยันเท่านั้น
 * ระหว่างรอผล: แสดง "กำลังสั่ง…" · ยืนยันแล้ว: อัปเดตจากข้อมูลจริง · ไม่ตอบ/ล้มเหลว: แจ้งเตือนและคงสถานะเดิม
 */
export const useDevicesStore = defineStore('devices', {
  state: () => ({
    inflight: {} as Record<string, DeviceCommand>,   // deviceId → คำสั่งล่าสุดที่ยังไม่มีผล
    last: {} as Record<string, DeviceCommand>,       // deviceId → คำสั่งล่าสุดที่มีผลแล้ว
    toast: null as null | { text: string; color: string; at: number },
    live: false,
    lastEvent: null as SecurityEvent | null,
    wired: false,
  }),
  getters: {
    all: () => useHouseStore().devices,
    lights: () => useHouseStore().devices.filter((d) => d.kind === 'light'),
    offline: () => useHouseStore().devices.filter((d) => !d.online),
    pendingOf: (s) => (id: string) => s.inflight[id] || null,
  },
  actions: {
    /** ต่อ Socket.IO ครั้งเดียว แล้วฟังข้อมูลของบ้านที่เลือก */
    wire() {
      const house = useHouseStore();
      if (house.currentId) realtime.connect(house.currentId);
      if (this.wired) return;
      this.wired = true;
      realtime.onStatus((c) => { this.live = c; });
      realtime.on('device', (d: Device) => this.applyDevice(d));
      realtime.on('command', (c: DeviceCommand) => this.applyCommand(c));
      realtime.on('mode', (m: { mode: 'home' | 'away' | 'off' }) => {
        const h = house.houses.find((x) => x.id === house.currentId);
        if (h && m?.mode) h.security_mode = m.mode;
      });
      realtime.on('event', (e: SecurityEvent) => {
        this.lastEvent = e;
        const dash = house.dashboard;
        if (dash && e?.houseId === house.currentId) dash.recentEvents = [e, ...dash.recentEvents].slice(0, 20);
      });
    },
    applyDevice(d: Device) {
      const house = useHouseStore();
      const list = house.dashboard?.devices;
      if (!list) return;
      const i = list.findIndex((x) => x.id === d.id);
      if (i >= 0) list.splice(i, 1, { ...list[i], ...d });
    },
    applyCommand(c: DeviceCommand) {
      const cur = this.inflight[c.device_id];
      if (c.status === 'pending') { this.inflight[c.device_id] = c; return; }
      if (cur && cur.id !== c.id && new Date(cur.created_at) > new Date(c.created_at)) return; // มีคำสั่งใหม่กว่าอยู่แล้ว
      delete this.inflight[c.device_id];
      this.last[c.device_id] = c;
      // คำสั่งจากฉาก/ตั้งเวลา: แจ้งเฉพาะที่ไม่สำเร็จ (ไม่ให้แถบแจ้งเตือนเด้งทีละอุปกรณ์)
      if (c.source !== 'app' && c.status === 'confirmed') return;
      const name = c.device_name || 'อุปกรณ์';
      const map: Record<Exclude<CommandStatus, 'pending'>, [string, string]> = {
        confirmed: [`${name}: ${c.text || 'สำเร็จ'}`, 'success'],
        failed: [`${name}: สั่งไม่สำเร็จ${c.message ? ` (${c.message})` : ''}`, 'error'],
        unconfirmed: [`${name}: อุปกรณ์ไม่ตอบกลับ — สถานะอาจยังไม่เปลี่ยน`, 'warning'],
      };
      const [text, color] = map[c.status as Exclude<CommandStatus, 'pending'>];
      this.toast = { text, color, at: Date.now() };
    },
    async control(device: Device, patch: DevicePatch) {
      try {
        const c = await api.control(device.id, patch);
        this.applyCommand(c);
        // ถ้าไม่มี Socket.IO: ตรวจผลเองจนกว่าจะมีผล (สูงสุด ~16 วินาที)
        if (c.status === 'pending' && !realtime.connected) void this.pollCommand(c.id);
        if (c.status === 'confirmed') this.applyDevice({ ...device, state: { ...device.state, ...patch } } as Device);
        return c;
      } catch (e) {
        this.toast = { text: (e as Error).message, color: 'error', at: Date.now() };
        throw e;
      }
    },
    async pollCommand(id: string) {
      for (const wait of [800, 1200, 2000, 3000, 4000, 5000]) {
        await new Promise((r) => setTimeout(r, wait));
        try {
          const c = await api.command(id);
          if (c.status !== 'pending') {
            this.applyCommand(c);
            if (c.status === 'confirmed') await useHouseStore().loadDashboard();
            return;
          }
        } catch { return; }
      }
    },
  },
});
