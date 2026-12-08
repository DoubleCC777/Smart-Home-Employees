import { http, USE_MOCK } from './api';
import { mockDevice } from './mock/mockApi';
import type { Device } from '@/types';

/** อุปกรณ์ในบ้าน — การสั่งงาน (POST /resident/devices/:id/control) จะเพิ่มในส่วนที่ 2 */
const real = {
  list: async (houseId: string, roomId?: string) =>
    (await http.get<Device[]>('/resident/devices', { params: { house_id: houseId, room_id: roomId } })).data,
};

export const deviceService: typeof real = USE_MOCK ? mockDevice : real;
