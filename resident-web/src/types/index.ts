// ชนิดข้อมูลที่ตรงกับ API /api/resident/* ของหลังบ้าน

export type Role = 'owner' | 'member' | 'guest';

export interface User {
  id: string;
  name: string;
  email?: string;
  phone: string | null;
  platform_role?: string;
}

export interface Session {
  token: string;
  user: User;
}

export interface StartResult {
  next: 'pin' | 'otp' | 'activate' | 'register';
  /** วิธีตั้ง PIN ใหม่เมื่อลืม: approval = รอนิติบุคคลอนุมัติ · otp = SMS */
  recovery?: 'approval' | 'otp';
  phone: string;
  consentRequired: boolean;
}

export type ActivationState = 'pending' | 'approved' | 'rejected' | 'cancelled' | 'completed' | 'expired';
export interface ActivationRequest {
  requestId: string;
  secret: string;
  code: string;
  purpose: 'activate' | 'reset' | 'register';
  status: ActivationState;
  expiresAt: string;
  phone: string;
}
export interface ActivationStatus {
  status: ActivationState;
  purpose: 'activate' | 'reset' | 'register';
  code: string;
  expiresAt: string;
  reason: string | null;
  phone: string;
}

export interface OtpResult {
  sent: boolean;
  phone: string;
  expiresIn: number;
  cooldown: number;
  live: boolean;
  devCode?: string;
}

export interface VerifyOtpResult {
  setupToken: string;
  hasPin: boolean;
  name: string;
}

export interface HouseSummary {
  id: string;
  unit_no: string;
  house_no: string | null;
  project: string;
  role: Role;
  security_mode: 'home' | 'away' | 'off';
  cameras: number;
  members: number;
}

export type RoomKind = 'living' | 'dining' | 'kitchen' | 'bedroom' | 'bathroom' | 'hall' | 'work' | 'garage' | 'other';

export interface Room {
  id: string;
  house_id: string;
  name: string;
  kind: RoomKind;
  floor: number;
  x: number;
  z: number;
  w: number;
  d: number;
  sort: number;
  source: 'template' | 'manual';
  devices: number;
  active: number;
  offline: number;
  watts: number;
  temperature: number | null;
  humidity: number | null;
  lights_on: number;
}

export type { DeviceKindName as DeviceKind } from '@/utils/deviceTypes';
import type { DeviceKindName as DeviceKind } from '@/utils/deviceTypes';

export interface DeviceState {
  on?: boolean;
  brightness?: number;
  color?: string;
  temp?: number;
  mode?: 'cool' | 'dry' | 'fan' | 'auto' | 'heat';
  fan?: 'auto' | 'low' | 'mid' | 'high';
  position?: number;
  power_w?: number;
  celsius?: number;
  humidity?: number;
  detected?: boolean;
  locked?: boolean;
  volume?: number;
  speed?: number;
  status?: string;
  open?: boolean;
  alarm?: boolean;
  leak?: boolean;
  value?: string | number;
  unit?: string;
  [key: string]: unknown;
}

export interface Device {
  id: string;
  room_id: string | null;
  kind: DeviceKind;
  name: string;
  position: { x: number; y: number; z: number };
  state: DeviceState;
  online: boolean;
  reported_at: string;
  integration: string;
  integration_id?: string | null;
  simulated: boolean;
  camera_id: string | null;
  watts: number;
  active: boolean;
}

export interface Camera {
  id: string;
  name: string;
  location: string | null;
  kind: string;
  model: string | null;
  status: 'online' | 'offline';
  last_seen: string | null;
  snapshot: { url: string; at: string; type: string } | null;
}

export interface SecurityEvent {
  _id: string;
  at: string;
  houseId: string;
  type: string;
  label?: string;
  severity: 'info' | 'warning' | 'critical';
  camera?: string;
  deviceId?: string | null;
  snapshotUrl?: string | null;
  clipUrl?: string | null;
  ackAt?: string | null;
  data?: Record<string, unknown>;
}

export interface Member {
  id: string;
  name: string;
  presence: 'home' | 'away' | 'unknown' | string;
  at: string | null;
}

export interface Dashboard {
  house: {
    id: string;
    unit_no: string;
    house_no: string | null;
    project: string;
    province: string | null;
    house_type: string | null;
    area_sqm: string | null;
    security_mode: 'home' | 'away' | 'off';
    lat: number | null;
    lng: number | null;
    role: Role;
  };
  footprint: { w: number; d: number; floors: number };
  layout?: { footprint: { w: number; d: number }; floors: number; furniture: import('@/components/dollhouse/furniture').FurnitureItem[] | null } | null;
  stats: {
    rooms: number;
    devices: number;
    devicesActive: number;
    devicesOffline: number;
    simulated: boolean;
    cameras: number;
    camerasOnline: number;
    eventsToday: number;
    unacked: number;
    unread: number;
    watts: number;
  };
  members: Member[];
  rooms: Room[];
  devices: Device[];
  cameras: Camera[];
  recentEvents: SecurityEvent[];
  subscription: { package: string; status: string; expires_at: string | null } | null;
}

export interface NotificationItem {
  _id: string;
  at: string;
  title: string;
  body: string;
  severity: 'info' | 'warning' | 'critical';
  type: string;
  houseId?: string;
  readAt?: string | null;
}

// ---- PDPA
export type ConsentPurpose = 'terms' | 'privacy' | 'location' | 'marketing';
export type ConsentChoice = Partial<Record<ConsentPurpose, boolean>>;

export interface PurposeDef { required: boolean; title: string; desc: string }

export interface ConsentStatus {
  version: string;
  required: boolean;
  missing: ConsentPurpose[];
  purposes: Record<ConsentPurpose, PurposeDef & { granted: boolean; version: string | null; at: string | null; current: boolean }>;
}

export interface LegalDoc { title: string; sections: { h: string; p: string[] }[] }

export interface Legal {
  version: string;
  purposes: Record<ConsentPurpose, PurposeDef>;
  summary: { icon: string; title: string; text: string }[];
  documents: { terms: LegalDoc; privacy: LegalDoc };
}

// ---- ส่วนที่ 2: สั่งงานอุปกรณ์
export type DevicePatch = Partial<{ on: boolean; brightness: number; color: string; temp: number; mode: string; fan: string; position: number; locked: boolean; volume: number; speed: number; action: 'start' | 'stop' | 'dock' }>;
export type CommandStatus = 'pending' | 'confirmed' | 'failed' | 'unconfirmed';
export interface DeviceCommand {
  id: string;
  device_id: string;
  patch: DevicePatch;
  status: CommandStatus;
  message: string | null;
  source: string;
  created_at: string;
  finished_at: string | null;
  device_name?: string;
  device_kind?: DeviceKind;
  requested_by_name?: string | null;
  text: string;
}

// ---- ส่วนที่ 4: ฉาก ความปลอดภัย การแจ้งเตือน
export interface SceneAction { device_id: string; patch: DevicePatch; device_name?: string; device_kind?: DeviceKind; room?: string | null; text?: string }
export interface Scene {
  key: string;
  name: string;
  icon: string;
  desc: string;
  mode: 'home' | 'away' | 'off' | null;
  actions: SceneAction[];
  schedule: { on: boolean; time: string | null; days: number[] };
  customized: boolean;
  last_run_at: string | null;
}
export interface SceneRunResult { key: string; name: string; results: { device_id: string; status: string; message?: string }[]; modeChanged: boolean; mode: string | null }

export interface EventPage { items: SecurityEvent[]; next: string | null }
export interface NotifPrefs {
  event_types: string[];
  channels: { inapp: boolean; push: boolean; line: boolean };
  quiet_from: string | null;
  quiet_to: string | null;
  away_only: boolean;
  types: { type: string; label: string; category: string; severity: string; awayOnly?: boolean }[];
}

// ---- สมาชิกบ้าน + แผนที่ (geofence)
export interface HouseMember {
  id: string;           // membership id
  user_id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  role: Role;
  status: 'active' | 'pending' | 'revoked';
  expires_at: string | null;
}
export interface Geofence {
  geofence: { lat: number; lng: number; radius_m: number; auto_arm: boolean } | null;
  suggested: { lat: number; lng: number } | null;
  mode: 'home' | 'away' | 'off';
  presence: { user_id: string; name?: string; state: 'home' | 'away'; distance_m?: number; updated_at?: string }[];
  me: { state: 'home' | 'away'; distance_m?: number; updated_at?: string } | null;
}
export interface ProjectOption { id: string; name: string }
