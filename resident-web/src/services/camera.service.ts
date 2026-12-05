import { http, USE_MOCK } from './api';
import { mockCamera } from './mock/mockApi';
import type { Camera, SecurityEvent } from '@/types';

/** กล้องและเหตุการณ์ — หลังบ้านไม่ส่ง RTSP URL / IP / รหัสกล้อง มาที่หน้าเว็บ */
const real = {
  cameras: async (houseId: string) => (await http.get<Camera[]>('/resident/cameras', { params: { house_id: houseId } })).data,
  events: async (houseId: string, params: Record<string, unknown> = {}) =>
    (await http.get<{ items: SecurityEvent[]; next: string | null }>('/resident/security/events', { params: { house_id: houseId, ...params } })).data,
};

export const cameraService: typeof real = USE_MOCK ? mockCamera : real;
