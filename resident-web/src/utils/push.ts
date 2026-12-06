import { channelsApi } from '@/services/features.service';

// Web Push บนเบราว์เซอร์/มือถือเครื่องนี้ (ต้องเปิดผ่าน https · iPhone ต้อง "เพิ่มไปยังหน้าจอโฮม" ก่อน)
const SW = `${import.meta.env.BASE_URL}sw.js`;
const b64 = (s: string) => {
  const p = '='.repeat((4 - (s.length % 4)) % 4);
  const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...r].map((c) => c.charCodeAt(0)));
};
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && window.isSecureContext;
export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

export async function currentSubscription() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);
  return reg ? reg.pushManager.getSubscription() : null;
}
export async function enablePush(publicKey: string) {
  if (!pushSupported()) throw new Error(isIos() && !isStandalone() ? 'บน iPhone ให้กด "แชร์" › "เพิ่มไปยังหน้าจอโฮม" แล้วเปิดจากไอคอนนั้นก่อน' : 'เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือน');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('ยังไม่ได้อนุญาตการแจ้งเตือน — เปิดได้ที่การตั้งค่าเว็บไซต์ของเบราว์เซอร์');
  const reg = await navigator.serviceWorker.register(SW, { scope: import.meta.env.BASE_URL });
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(publicKey) });
  await channelsApi.pushAdd(sub.toJSON());
  return sub;
}
export async function disablePush() {
  const sub = await currentSubscription();
  if (sub) { await channelsApi.pushRemove(sub.endpoint); await sub.unsubscribe(); }
}
