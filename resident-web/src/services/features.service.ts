import { http, USE_MOCK, delay, ApiError } from './api';
import type {
  DeviceCommand, DevicePatch, EventPage, Geofence, HouseMember, NotifPrefs, ProjectOption, Scene, SceneRunResult,
} from '@/types';

/**
 * API ส่วนที่ 2–4 ของเว็บลูกบ้าน
 * - /resident/*  : สั่งงานอุปกรณ์ ฉาก เพิ่มสมาชิก ลงทะเบียน
 * - /houses/:id/*: ใช้ API เดิมของระบบ (เหตุการณ์ geofence สมาชิก การแจ้งเตือน) — ตรวจสิทธิ์สมาชิกบ้านที่หลังบ้าน
 */
const real = {
  // ส่วนที่ 2
  control: async (deviceId: string, patch: DevicePatch) => (await http.post<DeviceCommand>(`/resident/devices/${deviceId}/control`, patch)).data,
  command: async (id: string) => (await http.get<DeviceCommand>(`/resident/commands/${id}`)).data,
  history: async (houseId: string) => (await http.get<DeviceCommand[]>('/resident/commands', { params: { house_id: houseId } })).data,

  // ฉาก
  scenes: async (houseId: string) => (await http.get<Scene[]>('/resident/scenes', { params: { house_id: houseId } })).data,
  saveScene: async (houseId: string, key: string, body: Pick<Scene, 'actions' | 'mode' | 'schedule'>) =>
    (await http.put<Scene>(`/resident/scenes/${key}`, body, { params: { house_id: houseId } })).data,
  runScene: async (houseId: string, key: string) => (await http.post<SceneRunResult>(`/resident/scenes/${key}/run`, {}, { params: { house_id: houseId } })).data,

  // ความปลอดภัย
  events: async (houseId: string, q: { category?: string; unacked?: boolean; hasMedia?: boolean; before?: string; limit?: number } = {}) =>
    (await http.get<EventPage>(`/houses/${houseId}/events`, { params: { ...q, unacked: q.unacked ? 'true' : undefined, hasMedia: q.hasMedia ? 'true' : undefined } })).data,
  ack: async (houseId: string, id: string) => (await http.post(`/houses/${houseId}/events/${id}/ack`, {})).data,
  ackAll: async (houseId: string) => (await http.post(`/houses/${houseId}/events/ack-all`, {})).data,
  setMode: async (houseId: string, mode: 'home' | 'away' | 'off') => (await http.put<{ mode: string }>(`/houses/${houseId}/mode`, { mode })).data,

  // การแจ้งเตือน
  prefs: async (houseId: string) => (await http.get<NotifPrefs>(`/houses/${houseId}/notification-prefs`)).data,
  savePrefs: async (houseId: string, p: Omit<NotifPrefs, 'types'>) => (await http.put<NotifPrefs>(`/houses/${houseId}/notification-prefs`, p)).data,

  // สมาชิก
  members: async (houseId: string) => (await http.get<HouseMember[]>(`/houses/${houseId}/members`)).data,
  addMember: async (houseId: string, b: { name: string; phone: string; role: 'member' | 'guest'; days?: number }) =>
    (await http.post<{ ok: boolean; name: string; phone: string; role: string }>('/resident/members', b, { params: { house_id: houseId } })).data,
  setRole: async (membershipId: string, role: 'member' | 'guest' | 'owner') => (await http.post(`/memberships/${membershipId}/role`, { role })).data,
  removeMember: async (membershipId: string) => (await http.post(`/memberships/${membershipId}/revoke`, {})).data,

  // แผนที่ / geofence
  geofence: async (houseId: string) => (await http.get<Geofence>(`/houses/${houseId}/geofence`)).data,
  saveGeofence: async (houseId: string, g: { lat: number; lng: number; radius_m: number; auto_arm: boolean }) => (await http.put(`/houses/${houseId}/geofence`, g)).data,
  reportPresence: async (houseId: string, lat: number, lng: number) =>
    (await http.post<{ state: 'home' | 'away'; distance: number; changed: boolean; modeChanged: boolean }>(`/houses/${houseId}/presence`, { lat, lng })).data,

  // ลงทะเบียนเอง
  projects: async () => (await http.get<ProjectOption[]>('/resident/auth/projects')).data,
};

// ---------------- ข้อมูลจำลอง (VITE_USE_MOCK=true) — ไม่ได้ต่อหลังบ้าน ----------------
let mockScenes: Scene[] = [
  { key: 'welcome_home', name: 'กลับถึงบ้าน', icon: 'mdi-home-heart', desc: 'เปิดไฟ เปิดแอร์ เปิดม่าน', mode: 'home', actions: [], schedule: { on: false, time: null, days: [] }, customized: false, last_run_at: null },
  { key: 'away', name: 'ออกจากบ้าน', icon: 'mdi-shield-lock', desc: 'ปิดทุกอย่าง เปิดโหมดไม่อยู่บ้าน', mode: 'away', actions: [], schedule: { on: false, time: null, days: [] }, customized: false, last_run_at: null },
  { key: 'good_night', name: 'เข้านอน', icon: 'mdi-weather-night', desc: 'ปิดไฟ ปิดม่าน แอร์ห้องนอน 26°C', mode: 'home', actions: [], schedule: { on: false, time: '22:30', days: [] }, customized: false, last_run_at: null },
  { key: 'morning', name: 'ตื่นนอน', icon: 'mdi-weather-sunset-up', desc: 'เปิดม่าน เปิดไฟห้องครัว', mode: 'home', actions: [], schedule: { on: false, time: '06:30', days: [] }, customized: false, last_run_at: null },
  { key: 'vacation', name: 'ไปเที่ยว', icon: 'mdi-airplane', desc: 'ปิดทุกอย่าง', mode: 'away', actions: [], schedule: { on: false, time: null, days: [] }, customized: false, last_run_at: null },
];
const mockCmd = (deviceId: string, patch: DevicePatch): DeviceCommand => ({
  id: `mock-${Date.now()}`, device_id: deviceId, patch, status: 'confirmed', message: 'ข้อมูลจำลอง', source: 'app',
  created_at: new Date().toISOString(), finished_at: new Date().toISOString(), text: 'ข้อมูลจำลอง',
});
const mock: typeof real = {
  control: async (id, patch) => { await delay(400); return mockCmd(id, patch); },
  command: async (id) => mockCmd(id, {}),
  history: async () => [],
  scenes: async () => mockScenes,
  saveScene: async (_h, key, body) => { mockScenes = mockScenes.map((s) => (s.key === key ? { ...s, ...body, customized: true } : s)); return mockScenes.find((s) => s.key === key)!; },
  runScene: async (_h, key) => { await delay(500); return { key, name: key, results: [], modeChanged: false, mode: null }; },
  events: async () => ({ items: [], next: null }),
  ack: async () => ({ ok: true }),
  ackAll: async () => ({ ok: true }),
  setMode: async (_h, mode) => ({ mode }),
  prefs: async () => ({ event_types: [], channels: { inapp: true, push: false, line: false }, quiet_from: null, quiet_to: null, away_only: true, types: [] }),
  savePrefs: async (_h, p) => ({ ...p, types: [] }),
  members: async () => [],
  addMember: async () => { throw new ApiError('โหมดข้อมูลจำลอง: เพิ่มสมาชิกไม่ได้', 400); },
  setRole: async () => ({ ok: true }),
  removeMember: async () => ({ ok: true }),
  geofence: async () => ({ geofence: null, suggested: { lat: 13.6467, lng: 100.6796 }, mode: 'home', presence: [], me: null }),
  saveGeofence: async () => ({ ok: true }),
  reportPresence: async () => ({ state: 'home', distance: 0, changed: false, modeChanged: false }),
  projects: async () => [{ id: '00000000-0000-0000-0000-000000000001', name: 'โครงการทดลอง' }],
};

export const api = USE_MOCK ? mock : real;

// ---- จัดบ้านของฉัน
import type { FurnitureItem } from '@/components/dollhouse/furniture';
import type { RoomKind } from '@/types';
export interface LayoutRoom { id: string; name: string; kind: RoomKind; floor: number; x: number; z: number; w: number; d: number }
export interface LayoutDevice { id: string; kind: string; name: string; room_id: string | null; x: number; y: number; z: number; camera: boolean }
export interface HouseLayout {
  footprint: { w: number; d: number };
  floors: number;
  customized: boolean;
  rooms: LayoutRoom[];
  furniture: FurnitureItem[] | null;
  devices: LayoutDevice[];
  editable: boolean;
  templates: { key: string; name: string; desc: string; w: number; d: number; floors: number }[];
}
export const layoutApi = {
  get: async (houseId: string) => (await http.get<HouseLayout>('/resident/layout', { params: { house_id: houseId } })).data,
  template: async (houseId: string, key: string) =>
    (await http.get<Pick<HouseLayout, 'footprint' | 'floors' | 'rooms'> & { furniture: FurnitureItem[] }>(`/resident/layout/templates/${key}`, { params: { house_id: houseId } })).data,
  save: async (houseId: string, body: { footprint: { w: number; d: number }; floors: number; rooms: LayoutRoom[]; furniture: FurnitureItem[]; devices: { id: string; x: number; z: number; room_id: string | null }[] }) =>
    (await http.put<{ ok: boolean; layout: HouseLayout }>('/resident/layout', body, { params: { house_id: houseId } })).data,
};

// ---------------- ตัวเชื่อมอุปกรณ์สมาร์ทโฮม (Home Assistant · MQTT · Webhook · ฮับ) ----------------
export interface ConnectorField { key: string; label: string; type: 'url' | 'text' | 'password' | 'select'; required?: boolean; secret?: boolean; placeholder?: string; options?: [string, string][]; default?: string }
export interface ConnectorKind { kind: string; label: string; icon: string; desc: string; help: string; fields: ConnectorField[]; discover: boolean; manual: boolean; generated: boolean; managed_available?: boolean }
export interface DeviceTypeInfo { kind: string; label: string; sensor: boolean; controls: string[] }
export interface Integration {
  id: string; kind: string; name: string; label: string; icon: string; status: 'new' | 'ok' | 'error' | 'disabled';
  last_error: string | null; last_sync_at: string | null; devices?: number; config: Record<string, string>; has_secret: boolean; discover: boolean; manual: boolean; managed?: boolean;
}
export interface IntegrationOnce { secret: string; report_path: string; pending_path?: string; ack_path?: string }
export interface Discovered { external_id: string; name: string; kind: string; state: Record<string, unknown>; online: boolean; imported: boolean; label: string; via?: string }
export interface ImportItem { external_id: string; name: string; kind: string; room_id?: string | null; state?: Record<string, unknown> }
const P = (houseId: string) => ({ params: { house_id: houseId } });
export const integrationsApi = {
  kinds: async () => (await http.get<{ connectors: ConnectorKind[]; device_types: DeviceTypeInfo[] }>('/resident/integrations/kinds')).data,
  list: async (houseId: string) => (await http.get<Integration[]>('/resident/integrations', P(houseId))).data,
  create: async (houseId: string, body: { kind: string; name: string; config: Record<string, string> }) =>
    (await http.post<Integration & { once: IntegrationOnce | null }>('/resident/integrations', body, P(houseId))).data,
  update: async (id: string, body: { name?: string; config: Record<string, string> }) => (await http.put<Integration>(`/resident/integrations/${id}`, body)).data,
  remove: async (id: string) => (await http.delete(`/resident/integrations/${id}`)).data,
  test: async (id: string) => (await http.post<{ ok: boolean; message: string }>(`/resident/integrations/${id}/test`, {})).data,
  discover: async (id: string) => (await http.get<Discovered[]>(`/resident/integrations/${id}/discover`)).data,
  import: async (id: string, items: ImportItem[]) => (await http.post<{ imported: number }>(`/resident/integrations/${id}/import`, { items })).data,
  updateDevice: async (id: string, body: { name?: string; room_id?: string | null }) => (await http.put(`/resident/devices/${id}`, body)).data,
  removeDevice: async (id: string) => (await http.delete(`/resident/devices/${id}`)).data,
  hubClaim: async (houseId: string, code: string, name?: string) => (await http.post<Integration>('/resident/integrations/hub/claim', { code, name }, P(houseId))).data,
};

// ---------------- บิลและแพ็กเกจ (ของบ้าน — เจ้าของบ้านดูได้)
export interface Subscription { package: string; price_month: number; camera_limit: number; video_days: number; member_limit: number; features: string[] | null; status: 'trial' | 'active' | 'expired' | 'cancelled'; expires_at: string | null }
export interface Invoice { id: string; no: string; period: string; package_name: string; amount: number; vat: number; total: number; status: 'issued' | 'paid' | 'overdue' | 'void'; due_date: string; paid_at: string | null; pay_method: string | null; pay_ref: string | null; note: string | null }
export interface InvoiceDetail extends Invoice { unit_no: string; house_no: string | null; project: string; project_address: string | null; company: { name: string; taxId: string; address: string; phone: string; email: string; bank: string }; owner: { name: string } | null }
export const billingApi = {
  subscription: async (houseId: string) => (await http.get<Subscription | null>(`/houses/${houseId}/subscription`)).data,
  invoices: async (houseId: string) => (await http.get<Invoice[]>(`/houses/${houseId}/invoices`)).data,
  invoice: async (id: string) => (await http.get<InvoiceDetail>(`/invoices/${id}`)).data,
};

// ---------------- ช่องทางแจ้งเตือนของฉัน (Push บนเครื่องนี้ · LINE)
export interface Channels {
  line: { available: boolean; linked: boolean; displayName: string | null; linkedAt: string | null; enabled: boolean; basicId: string | null };
  push: { available: boolean; publicKey: string | null; devices: { endpoint: string; ua: string | null; created_at: string }[] };
}
export const channelsApi = {
  get: async () => (await http.get<Channels>('/me/channels')).data,
  lineCode: async () => (await http.post<{ code: string; expiresAt: string; basicId: string | null; addFriendUrl: string | null }>('/me/line/link-code', {})).data,
  lineUnlink: async () => (await http.delete('/me/line')).data,
  pushAdd: async (sub: PushSubscriptionJSON) => (await http.post('/me/push-subscriptions', sub)).data,
  pushRemove: async (endpoint: string) => (await http.post('/me/push-subscriptions/remove', { endpoint })).data,
  test: async () => (await http.post<{ deliveries: { channel: string; ok: boolean; error?: string }[] }>('/me/notifications/test', {})).data,
};

// ---------------- PDPA: สิทธิ์ของเจ้าของข้อมูล
export interface DataRequest { id: string; kind: 'delete' | 'export'; status: 'pending' | 'done' | 'rejected'; reason: string | null; result_note: string | null; created_at: string; handled_at: string | null }
export const privacyApi = {
  exportMine: async () => (await http.get<Blob>('/me/data-export', { responseType: 'blob' })).data,
  requestDeletion: async (reason: string) => (await http.post<DataRequest>('/me/deletion-request', { reason })).data,
  requests: async () => (await http.get<DataRequest[]>('/me/data-requests')).data,
};
