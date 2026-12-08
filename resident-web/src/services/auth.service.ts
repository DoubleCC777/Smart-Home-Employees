import { http, USE_MOCK } from './api';
import { mockAuth } from './mock/mockApi';
import type { ActivationRequest, ActivationStatus, ConsentChoice, OtpResult, Session, StartResult, User, HouseSummary, VerifyOtpResult } from '@/types';

/** ล็อกอินลูกบ้าน: เบอร์โทร → (OTP → ตั้ง PIN) หรือ PIN */
const real = {
  start: async (phone: string) => (await http.post<StartResult>('/resident/auth/start', { phone })).data,
  requestOtp: async (phone: string, purpose: 'login' | 'reset' = 'login') =>
    (await http.post<OtpResult>('/resident/auth/otp/request', { phone, purpose })).data,
  verifyOtp: async (phone: string, code: string, consents?: ConsentChoice) =>
    (await http.post<VerifyOtpResult>('/resident/auth/otp/verify', { phone, code, consents })).data,
  // เปิดใช้งาน / ลืม PIN: ส่งคำขอให้นิติบุคคลอนุมัติในหลังบ้าน (แทน OTP)
  requestActivation: async (phone: string, purpose: 'activate' | 'reset', consents?: ConsentChoice) =>
    (await http.post<ActivationRequest>('/resident/auth/activation/request', { phone, purpose, consents })).data,
  /** เบอร์ใหม่: ลงทะเบียนเอง (ชื่อ + โครงการ + บ้านเลขที่) แล้วรอนิติบุคคลอนุมัติ */
  register: async (b: { phone: string; name: string; project_id: string; unit_no: string; relation: string; consents?: ConsentChoice }) =>
    (await http.post<ActivationRequest>('/resident/auth/register', b)).data,
  activationStatus: async (requestId: string, secret: string) =>
    (await http.post<ActivationStatus>('/resident/auth/activation/status', { requestId, secret })).data,
  cancelActivation: async (requestId: string, secret: string) =>
    (await http.post<{ ok: boolean }>('/resident/auth/activation/cancel', { requestId, secret })).data,
  completeActivation: async (requestId: string, secret: string, pin: string) =>
    (await http.post<Session>('/resident/auth/activation/complete', { requestId, secret, pin })).data,
  setupPin: async (setupToken: string, pin: string) =>
    (await http.post<Session>('/resident/auth/pin/setup', { setupToken, pin })).data,
  loginPin: async (phone: string, pin: string, consents?: ConsentChoice) =>
    (await http.post<Session>('/resident/auth/pin/login', { phone, pin, consents })).data,
  unlock: async (pin: string) => (await http.post<{ ok: boolean }>('/resident/auth/pin/unlock', { pin })).data,
  changePin: async (current: string, next: string) => (await http.post('/resident/auth/pin/change', { current, next })).data,
  me: async () => (await http.get<{ user: User; houses: HouseSummary[] }>('/resident/me')).data,
};

export const authService: typeof real = USE_MOCK ? mockAuth : real;
