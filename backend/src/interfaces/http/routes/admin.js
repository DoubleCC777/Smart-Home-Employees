import fs from 'node:fs';

export function registerAdminRoutes(app, { services }) {
  const { admin, billing, settings, notifications, reports, email, backup, privacy, auth } = services;
  // ดาวน์โหลด/ลบไฟล์สำรองต้องยืนยัน PIN — ส่งมาทางเฮดเดอร์ X-Confirm-Pin (ไม่ใส่ใน URL กันหลุดไปใน log)
  const needPin = (req) => auth.verifyPin(req.user, req.headers['x-confirm-pin']);
  const a = { preHandler: app.authenticate };

  app.get('/admin/stats', a, (req) => admin.stats(req.user));
  app.get('/admin/managers', a, (req) => admin.managers(req.user));

  // ผู้ใช้
  // รายงานรายเดือน · ทดสอบอีเมล
  app.get('/admin/reports/monthly', a, (req) => reports.preview(req.user, req.query));
  app.post('/admin/reports/send', { ...a, config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, (req) => reports.sendNow(req.user, req.body));
  app.post('/admin/email/test', { ...a, config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, (req) => email.test(req.user, req.body?.to));
  // สำรองข้อมูล
  app.get('/admin/backups', a, (req) => backup.list(req.user));
  app.post('/admin/backups', { ...a, config: { rateLimit: { max: 3, timeWindow: '1 minute' } } }, (req) => backup.createNow(req.user));
  app.get('/admin/backups/:name/download', { ...a, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    await needPin(req);
    const file = await backup.download(req.user, req.params.name);
    return reply.header('Content-Type', 'application/octet-stream').header('Content-Disposition', `attachment; filename="${req.params.name}"`).send(fs.createReadStream(file));
  });
  app.delete('/admin/backups/:name', { ...a, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => { await needPin(req); return backup.remove(req.user, req.params.name); });
  // PDPA: คำขอข้อมูลส่วนบุคคล
  app.get('/admin/privacy/requests', a, (req) => privacy.listRequests(req.user, req.query.status));
  app.post('/admin/privacy/requests', a, (req) => privacy.createOnBehalf(req.user, req.body));
  // ไฟล์ข้อมูลของผู้ใช้ตามคำขอสำเนาข้อมูล (แอดมินส่งต่อให้เจ้าของข้อมูล)
  // ดาวน์โหลดข้อมูล / ส่งให้แล้ว / ลบข้อมูล / ปฏิเสธ ต้องยืนยัน PIN (เฮดเดอร์ X-Confirm-Pin) — จำกัดความถี่กันเดา PIN
  const pinLimit = { ...a, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } };
  app.get('/admin/privacy/requests/:id/data', pinLimit, async (req, reply) => {
    await needPin(req);
    const d = await privacy.exportForRequest(req.user, req.params.id);
    return reply.header('Content-Disposition', 'attachment; filename="user-data.json"').send(d);
  });
  app.post('/admin/privacy/requests/:id', pinLimit, async (req) => { await needPin(req); return privacy.resolve(req.user, req.params.id, req.body); });
  app.get('/admin/users', a, (req) => admin.users(req.user, req.query));
  app.post('/admin/users', a, (req) => admin.createUser(req.user, req.body));
  app.get('/admin/users/:id', a, (req) => admin.userDetail(req.user, req.params.id));
  app.put('/admin/users/:id', a, (req) => admin.updateUser(req.user, req.params.id, req.body));
  app.post('/admin/users/:id/role', a, (req) => admin.setRole(req.user, req.params.id, req.body?.role));
  app.post('/admin/users/:id/status', a, (req) => admin.setStatus(req.user, req.params.id, req.body?.status));
  app.post('/admin/users/:id/reset-password', a, (req) => admin.resetPassword(req.user, req.params.id));

  // แพ็กเกจ / ใบแจ้งหนี้
  app.get('/admin/packages', a, (req) => billing.allPackages(req.user));
  app.get('/admin/invoices', a, (req) => billing.search(req.user, req.query));
  app.get('/admin/invoices/summary', a, (req) => billing.summary(req.user, req.query));
  app.post('/admin/invoices/generate', a, (req) => billing.generate(req.user, req.body));
  app.post('/admin/houses/:id/invoices', a, (req) => billing.createOne(req.user, req.params.id, req.body)); // ออกใบแจ้งหนี้/ใบเสร็จให้บ้านหลังเดียว
  app.post('/admin/invoices/:id/status', a, (req) => billing.setStatus(req.user, req.params.id, req.body));

  // แจ้งเตือน
  app.get('/admin/notifications/templates', a, (req) => notifications.adminTemplates(req.user));
  app.put('/admin/notifications/templates/:type', a, (req) => notifications.adminSaveTemplate(req.user, req.params.type, req.body));
  app.get('/admin/notifications/log', a, (req) => notifications.adminDeliveryLog(req.user, req.query));
  app.get('/admin/notifications/stats', a, (req) => notifications.adminStats(req.user));
  app.post('/admin/notifications/line/check', a, (req) => notifications.adminCheckLine(req.user));

  // ตั้งค่าระบบ
  app.get('/admin/settings', a, (req) => settings.all(req.user));
  app.put('/admin/settings/:section', a, (req) => settings.update(req.user, req.params.section, req.body));
  app.post('/admin/settings/push/regenerate', a, (req) => settings.regenerateVapid(req.user));

  app.get('/admin/audit', a, (req) => admin.auditLog(req.user, req.query));
}
