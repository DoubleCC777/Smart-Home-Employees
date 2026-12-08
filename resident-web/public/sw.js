// Service worker ของเว็บลูกบ้าน (/resident/) — รับแจ้งเตือน Push อย่างเดียว ไม่แคชข้อมูลใดๆ (ข้อมูลส่วนตัว)
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// ลิงก์จากหลังบ้าน (ใช้ร่วมกับเว็บแอดมิน) → หน้าของเว็บลูกบ้าน
function residentUrl(u) {
  const base = self.registration.scope; // https://<โดเมน>/resident/
  if (!u) return base + 'notifications';
  if (u.startsWith('/resident/')) return new URL(u, base).href;
  if (/^\/(inbox|notifications)/.test(u)) return base + 'notifications';
  if (/event|camera|security/.test(u)) return base + 'security';
  if (/energy/.test(u)) return base + 'energy';
  return base;
}

self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { title: 'Smart Home', body: event.data?.text() }; }
  event.waitUntil(self.registration.showNotification(d.title || 'Smart Home', {
    body: d.body || '', tag: d.eventId || d.tag, renotify: true, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png',
    requireInteraction: d.severity === 'critical', data: { url: residentUrl(d.url) },
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || self.registration.scope;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if (c.url.startsWith(self.registration.scope) && 'focus' in c) { c.navigate(url); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
