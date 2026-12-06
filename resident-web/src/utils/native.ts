/**
 * สะพานเชื่อมกับแอปมือถือ (Flutter) — เว็บลูกบ้านทั้งหมดถูกเปิดอยู่ในแอป
 * แอปฉีด window.SmartHomeNative.postMessage(...) ให้ และตอบกลับผ่าน window.__nativeResolve(id, ok, data)
 * เปิดในเบราว์เซอร์ปกติ: isNative() = false ทุกฟังก์ชันจะใช้ความสามารถของเบราว์เซอร์แทน
 */

type Channel = { postMessage: (msg: string) => void };
type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: number };

declare global {
  interface Window {
    SmartHomeNative?: Channel;
    __nativeResolve?: (id: string, ok: boolean, data: unknown) => void;
  }
}

const pending = new Map<string, Pending>();
let seq = 0;

export function isNative(): boolean {
  return typeof window !== 'undefined' && typeof window.SmartHomeNative?.postMessage === 'function';
}

export function nativePlatform(): 'android' | 'ios' | '' {
  if (!isNative()) return '';
  return /iPhone|iPad|iPod/i.test(navigator.userAgent) ? 'ios' : 'android';
}

if (typeof window !== 'undefined') {
  window.__nativeResolve = (id, ok, data) => {
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    window.clearTimeout(p.timer);
    if (ok) p.resolve(data);
    else p.reject(new Error(typeof data === 'string' && data ? data : 'แอปทำรายการไม่สำเร็จ'));
  };
}

/** เรียกความสามารถของแอป — คำสั่งที่เปิดหน้าจอในแอป (สแกน/ค้นหา) รอได้นาน */
export function nativeCall<T = unknown>(action: string, payload: Record<string, unknown> = {}, timeoutMs = 10 * 60_000): Promise<T> {
  if (!isNative()) return Promise.reject(new Error('ใช้ได้เฉพาะในแอปมือถือ'));
  const id = `n${Date.now().toString(36)}${(seq++).toString(36)}`;
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => { pending.delete(id); reject(new Error('แอปไม่ตอบสนอง')); }, timeoutMs);
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
    try {
      window.SmartHomeNative!.postMessage(JSON.stringify({ id, action, payload }));
    } catch (e) {
      window.clearTimeout(timer); pending.delete(id);
      reject(e instanceof Error ? e : new Error(String(e)));
    }
  });
}

/** คัดลอกข้อความ — ในแอปใช้คลิปบอร์ดของมือถือ (WebView บางรุ่นคัดลอกเองไม่ได้) */
export async function copyText(text: string): Promise<boolean> {
  if (isNative()) {
    try { await nativeCall('copy', { text }, 10_000); return true; } catch { /* ลองแบบเบราว์เซอร์ */ }
  }
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

/** แชร์ข้อความ (LINE ฯลฯ) — คืนค่า false ถ้าแชร์ไม่ได้ ให้ผู้เรียกทำอย่างอื่นแทน */
export async function shareText(title: string, text: string): Promise<boolean> {
  if (isNative()) {
    try { await nativeCall('share', { title, text }); return true; } catch { return false; }
  }
  if (navigator.share) {
    try { await navigator.share({ title, text }); return true; } catch { return true; /* ผู้ใช้ยกเลิก */ }
  }
  return false;
}

function blobToBase64(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => rej(r.error || new Error('อ่านไฟล์ไม่ได้'));
    r.readAsDataURL(b);
  });
}

/** บันทึกไฟล์ — ในแอปจะเปิดเมนูแชร์ของมือถือให้เลือกที่เก็บ (Files, Drive, LINE ฯลฯ) */
export async function saveFile(blob: Blob, name: string): Promise<void> {
  if (isNative()) {
    await nativeCall('saveFile', { name, mime: blob.type || 'application/octet-stream', base64: await blobToBase64(blob) });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** ตำแหน่งปัจจุบัน — ในแอปขอผ่านระบบมือถือ (แม่นและขอสิทธิ์ได้ถูกต้องกว่า WebView) */
export async function currentPosition(): Promise<{ lat: number; lng: number; accuracy: number }> {
  if (isNative()) return nativeCall('location', {}, 30_000);
  return new Promise((res, rej) => {
    if (!navigator.geolocation) { rej(new Error('อุปกรณ์นี้ไม่รองรับการหาตำแหน่ง')); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => res({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      () => rej(new Error('เข้าถึงตำแหน่งไม่ได้ — อนุญาตตำแหน่งในเบราว์เซอร์ก่อน')),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  });
}

/** สแกน QR ด้วยกล้องมือถือ (เฉพาะในแอป) — คืนข้อความใน QR หรือ null ถ้ายกเลิก */
export async function scanQr(title = 'สแกน QR'): Promise<string | null> {
  const r = await nativeCall<{ text?: string } | null>('scanQr', { title });
  return r?.text || null;
}

export interface AppInfo { version: string; platform: string; server: string; lock: boolean; lockAvailable: boolean }
export const appInfo = () => nativeCall<AppInfo>('appInfo', {}, 10_000);
export const setAppLock = (on: boolean) => nativeCall<{ lock: boolean }>('setAppLock', { on });
export const changeServer = () => nativeCall('changeServer');
export const openExternal = (url: string) => (isNative() ? nativeCall('openExternal', { url }, 10_000) : Promise.resolve(window.open(url, '_blank', 'noopener')));
