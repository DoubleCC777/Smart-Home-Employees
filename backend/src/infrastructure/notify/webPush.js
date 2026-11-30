import * as webpush from 'web-push';

// Web Push (มาตรฐาน VAPID) ส่งถึงเบราว์เซอร์/มือถือที่กดอนุญาตแจ้งเตือน
export function createWebPushClient() {
  return {
    generateKeys: () => webpush.generateVAPIDKeys(),
    async send(sub, payload, vapid) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify(payload),
          { vapidDetails: { subject: vapid.subject, publicKey: vapid.publicKey, privateKey: vapid.privateKey }, TTL: 3600, timeout: 8000 },
        );
        return { ok: true };
      } catch (e) {
        return { ok: false, gone: e.statusCode === 404 || e.statusCode === 410, error: e.statusCode ? `HTTP ${e.statusCode}` : e.message };
      }
    },
  };
}
