import axios, { AxiosError } from 'axios';

/** ตัวเรียก REST API — ที่อยู่มาจาก VITE_API_BASE (ค่าเริ่มต้น /api เซิร์ฟเวอร์เดียวกับหน้าเว็บ) */
export const API_BASE = import.meta.env.VITE_API_BASE || '/api';
export const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';

const TOKEN_KEY = 'rh_token';
export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string | null) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY)),
};

export class ApiError extends Error {
  constructor(message: string, public status = 0) {
    super(message);
  }
}

let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };

export const http = axios.create({ baseURL: API_BASE, timeout: 20000 });

http.interceptors.request.use((cfg) => {
  const t = tokenStore.get();
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

http.interceptors.response.use(
  (r) => r,
  (err: AxiosError<{ error?: string }>) => {
    const status = err.response?.status ?? 0;
    const msg = err.response?.data?.error
      || (status === 0 ? 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่' : `เกิดข้อผิดพลาด (${status})`);
    const authCall = String(err.config?.url || '').includes('/resident/auth/');
    if (status === 401 && !authCall && tokenStore.get()) onUnauthorized?.();
    return Promise.reject(new ApiError(msg, status));
  },
);

/** ช่วยแปลง URL รูปจากหลังบ้าน (/api/media/...) ให้ใช้ได้เมื่อ API อยู่คนละโดเมน */
export function mediaUrl(path?: string | null) {
  if (!path) return '';
  if (/^https?:|^data:/.test(path)) return path;
  if (API_BASE.startsWith('http')) return new URL(path, API_BASE).toString();
  return path;
}

export const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
