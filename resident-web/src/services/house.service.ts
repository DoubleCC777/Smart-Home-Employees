import { http, USE_MOCK } from './api';
import { mockHouse } from './mock/mockApi';
import type { Dashboard, HouseSummary, NotificationItem, Room } from '@/types';

/** ทุกคำขอส่ง house_id ของบ้านที่เลือก — หลังบ้านตรวจซ้ำว่าเป็นสมาชิกบ้านนั้นจริง */
const real = {
  houses: async () => (await http.get<HouseSummary[]>('/resident/houses')).data,
  dashboard: async (houseId: string) => (await http.get<Dashboard>('/resident/dashboard', { params: { house_id: houseId } })).data,
  rooms: async (houseId: string) => (await http.get<Room[]>('/resident/rooms', { params: { house_id: houseId } })).data,
  notifications: async (houseId: string, params: Record<string, unknown> = {}) =>
    (await http.get<{ items: NotificationItem[]; unread: number }>('/resident/notifications', { params: { house_id: houseId, ...params } })).data,
};

export const houseService: typeof real = USE_MOCK ? mockHouse : real;
