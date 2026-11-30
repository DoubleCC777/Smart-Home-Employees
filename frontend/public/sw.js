// Service worker ของ Smart Home: Web Push + ทำให้แอปเปิดได้แม้ออฟไลน์ (เปลือกแอป) · ไม่แคชข้อมูล API เด็ดขาด (ข้อมูลส่วนตัว)
const VERSION = 'v2';
const SHELL = `sh-shell-${VERSION}`;
const ASSETS = `sh-assets-${VERSION}`;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', '/icon.svg', '/icons/icon-192.png', '/manifest.webmanifest'])).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('sh-') && k !== SHELL && k !== ASSETS) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return; // API / ภายนอก: ผ่านเครือข่ายตามปกติ

  // เปิดหน้า: ออนไลน์ใช้ของใหม่ ออฟไลน์ใช้เปลือกแอปที่แคชไว้
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok && res.headers.get('content-type')?.includes('text/html')) (await caches.open(SHELL)).put('/', res.clone());
        return res;
      } catch {
        return (await caches.match('/')) || new Response('ออฟไลน์อยู่ — กรุณาเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
    })());
    return;
  }

  // ไฟล์แอป (ชื่อมีแฮช เปลี่ยนเมื่อแก้โค้ด): แคชก่อน
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith((async () => {
      const hit = await caches.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) (await caches.open(ASSETS)).put(req, res.clone());
      return res;
    })());
    return;
  }

  // ไอคอน/manifest: ใช้ของเดิมไปก่อนแล้วอัปเดตเบื้องหลัง
  if (/^\/(icons\/|icon\.svg|manifest\.webmanifest)/.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL);
      const hit = await cache.match(req);
      const net = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    })());
  }
});

self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { title: 'Smart Home', body: event.data?.text() }; }
  event.waitUntil(self.registration.showNotification(d.title || 'Smart Home', {
    body: d.body || '', tag: d.eventId || d.tag, renotify: true, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png',
    requireInteraction: d.severity === 'critical', data: { url: d.url || '/inbox' },
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/';
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ('focus' in c) { c.navigate(url); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
