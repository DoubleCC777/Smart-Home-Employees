import { ref } from 'vue';

// ติดตั้งเว็บเป็นแอป (PWA): Android/Chrome/Edge ใช้ปุ่มติดตั้งของระบบ · iOS ต้องทำเองผ่าน Safari "เพิ่มลงในหน้าจอโฮม"
export const canInstall = ref(false);
export const installed = ref(false);
let deferred = null;

export const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

installed.value = isStandalone();
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; canInstall.value = true; });
window.addEventListener('appinstalled', () => { deferred = null; canInstall.value = false; installed.value = true; });

export async function promptInstall() {
  if (!deferred) return false;
  deferred.prompt();
  const r = await deferred.userChoice;
  deferred = null; canInstall.value = false;
  return r.outcome === 'accepted';
}

// ลงทะเบียน service worker (แคชเปลือกแอป + Push) เฉพาะตอนใช้งานจริง
export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext || import.meta.env.DEV) return;
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
