import { post } from '../api.js';

// เปิด/ปิด Web Push บนเบราว์เซอร์นี้ (ต้องเป็น https หรือ localhost)
const b64 = (s) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map((c) => c.charCodeAt(0))); };
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && window.isSecureContext;

export async function currentSubscription() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration('/sw.js');
  return reg ? reg.pushManager.getSubscription() : null;
}
export async function enablePush(publicKey) {
  if (!pushSupported()) throw new Error('เบราว์เซอร์นี้ไม่รองรับ Web Push หรือไม่ได้เปิดผ่าน https/localhost');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('ยังไม่ได้อนุญาตการแจ้งเตือนในเบราว์เซอร์');
  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(publicKey) });
  await post('/me/push-subscriptions', sub.toJSON());
  return sub;
}
export async function disablePush() {
  const sub = await currentSubscription();
  if (sub) { await post('/me/push-subscriptions/remove', { endpoint: sub.endpoint }); await sub.unsubscribe(); }
}
