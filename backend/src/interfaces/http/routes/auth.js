const limit = (max) => ({ config: { rateLimit: { max, timeWindow: '1 minute' } } });

export function registerAuthRoutes(app, { services, meta, config }) {
  const { auth, notifications, privacy } = services;
  const a = { preHandler: app.authenticate };

  app.get('/meta', async () => ({
    name: 'Smart Home 3 in 1',
    storage: meta, // postgres | pglite · events/media: mongodb | local
    demoAdmin: config.isProd || config.adminPassword ? null : { email: config.adminEmail, password: 'admin1234' },
    demoAccounts: config.seedDemo && !config.isProd ? [
      { role: 'เจ้าของบ้าน', email: 'owner@demo.local', password: 'demo1234' },
      { role: 'ลูกบ้าน', email: 'member@demo.local', password: 'demo1234' },
      { role: 'นิติบุคคล', email: 'juristic@demo.local', password: 'demo1234' },
    ] : [],
  }));

  app.post('/auth/login', limit(15), (req) => auth.login(req.body));
  app.post('/auth/pin-login', limit(10), (req) => auth.pinLogin(req.body));
  app.post('/me/pin', { ...a, ...limit(10) }, (req) => auth.setPin(req.user, req.body));
  // PDPA: นโยบาย (สาธารณะ) · ความยินยอม · ขอสำเนา/ขอลบข้อมูลของตัวเอง
  app.get('/legal/privacy', () => privacy.policy());
  app.get('/me/consents', a, (req) => privacy.myConsents(req.user));
  app.post('/me/consents', a, (req) => privacy.setConsents(req.user, req.body));
  app.get('/me/data-export', { ...a, ...limit(5) }, (req, reply) => privacy.exportMine(req.user).then((d) => reply.header('Content-Disposition', 'attachment; filename="my-data.json"').send(d)));
  app.post('/me/deletion-request', { ...a, ...limit(5) }, (req) => privacy.requestDeletion(req.user, req.body));
  app.get('/me/data-requests', a, (req) => privacy.myRequests(req.user));
  app.get('/me', a, (req) => auth.me(req.user));
  app.put('/me', a, (req) => auth.updateMe(req.user, req.body));
  app.post('/me/password', { ...a, ...limit(10) }, (req) => auth.changePassword(req.user, req.body));

  // กล่องแจ้งเตือนและช่องทาง
  app.get('/me/inbox', a, (req) => notifications.inbox(req.user, req.query));
  app.get('/me/inbox/unread', a, (req) => notifications.unreadCount(req.user));
  app.post('/me/inbox/read', a, (req) => notifications.markRead(req.user, req.body));
  app.get('/me/channels', a, (req) => notifications.myChannels(req.user));
  app.post('/me/line/link-code', { ...a, ...limit(10) }, (req) => notifications.lineLinkCode(req.user));
  app.delete('/me/line', a, (req) => notifications.lineUnlink(req.user));
  app.post('/me/push-subscriptions', a, (req) => notifications.pushSubscribe(req.user, req.body, req.headers['user-agent']));
  app.post('/me/push-subscriptions/remove', a, (req) => notifications.pushUnsubscribe(req.user, req.body?.endpoint));
  app.post('/me/notifications/test', { ...a, ...limit(6) }, (req) => notifications.test(req.user));

  // LINE Messaging API webhook (ตั้งใน LINE Developers Console: https://<โดเมน>/api/webhooks/line)
  app.post('/webhooks/line', limit(120), (req) => notifications.lineWebhook(req.rawBody, req.headers['x-line-signature'], req.body));
}
