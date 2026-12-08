export function registerOperationRoutes(app, { services }) {
  const { devices, rules, billing, energy, auth } = services;
  const a = { preHandler: app.authenticate };

  // อุปกรณ์ / กล้อง
  app.get('/device-kinds', a, () => devices.kinds);
  app.get('/houses/:id/devices', a, (req) => devices.list(req.user, req.params.id));
  app.post('/houses/:id/devices', a, (req) => devices.add(req.user, req.params.id, req.body));
  app.put('/devices/:id', a, (req) => devices.update(req.user, req.params.id, req.body));
  app.post('/devices/:id/heartbeat', a, (req) => devices.heartbeat(req.user, req.params.id));
  app.delete('/devices/:id', a, (req) => devices.remove(req.user, req.params.id));
  // ควบคุมอุปกรณ์ (เปิด/ปิด ล็อก/ปลดล็อก) + คิวคำสั่งสำหรับฮับของบ้าน
  app.get('/device-controls', a, () => Object.fromEntries(Object.entries(devices.controls).map(([k, v]) => [k, Object.keys(v)])));
  app.post('/devices/:id/command', { ...a, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, (req) => devices.control(req.user, req.params.id, req.body?.action));
  app.get('/houses/:id/commands', a, (req) => devices.recentCommands(req.user, req.params.id));
  app.get('/houses/:id/commands/pending', a, (req) => devices.pendingCommands(req.user, req.params.id));
  app.post('/commands/:id/ack', a, (req) => devices.ackCommand(req.user, req.params.id, req.body));
  app.get('/manage/devices', a, (req) => devices.search(req.user, req.query));

  // กฎตรวจจับ (ยืนนานเกิน 3 นาที ฯลฯ)
  app.get('/houses/:id/rules', a, (req) => rules.get(req.user, req.params.id));
  app.put('/houses/:id/rules', a, (req) => rules.put(req.user, req.params.id, req.body));

  // แพ็กเกจ การสมัคร ใบแจ้งหนี้
  app.get('/packages', a, () => billing.packages());
  // เพิ่ม/แก้แพ็กเกจ (ราคา สิทธิ์) ต้องยืนยัน PIN ทางเฮดเดอร์ X-Confirm-Pin
  app.post('/packages', { ...a, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    await auth.verifyPin(req.user, req.headers['x-confirm-pin']);
    return billing.upsertPackage(req.user, req.body);
  });
  app.get('/houses/:id/subscription', a, (req) => billing.subscription(req.user, req.params.id));
  app.put('/houses/:id/subscription', a, (req) => billing.setSubscription(req.user, req.params.id, req.body));
  app.get('/houses/:id/invoices', a, (req) => billing.houseInvoices(req.user, req.params.id));
  app.get('/invoices/:id', a, (req) => billing.detail(req.user, req.params.id));

  // พลังงานและค่าไฟ
  app.post('/houses/:id/energy', a, (req) => energy.addReading(req.user, req.params.id, req.body));
  app.post('/houses/:id/energy/demo', a, (req) => energy.demo(req.user, req.params.id));
  app.get('/houses/:id/energy', a, (req) => energy.overview(req.user, req.params.id, req.query));
  app.get('/energy/calculate', a, (req) => energy.calculate(req.query));
}
