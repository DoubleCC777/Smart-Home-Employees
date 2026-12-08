// API ของเว็บลูกบ้าน (Resident Web) — /api/resident/*
const limit = (max, minutes = 1) => ({ config: { rateLimit: { max, timeWindow: `${minutes} minute` } } });

export function registerResidentRoutes(app, { services }) {
  const { residentAuth, resident, auth, consent, residentControl, household, layout } = services;
  const meta = (req) => ({ ip: req.ip, userAgent: req.headers['user-agent'] });
  const a = { preHandler: app.authenticate };

  // ---- เข้าสู่ระบบด้วยเบอร์โทร + OTP + PIN
  app.post('/resident/auth/start', limit(20), (req) => residentAuth.start(req.body));
  app.post('/resident/auth/otp/request', limit(5), (req) => residentAuth.requestOtp(req.body, req.ip));
  app.post('/resident/auth/otp/verify', limit(10), (req) => residentAuth.verifyOtp(req.body, meta(req)));
  app.post('/resident/auth/pin/setup', limit(10), (req) => residentAuth.setupPin(req.body));
  // เปิดใช้งาน/ลืม PIN แบบรอหลังบ้านอนุมัติ (แทน OTP)
  app.post('/resident/auth/activation/request', limit(5), (req) => residentAuth.requestActivation(req.body, meta(req)));
  app.post('/resident/auth/activation/status', limit(30), (req) => residentAuth.activationStatus(req.body));
  app.post('/resident/auth/activation/cancel', limit(10), (req) => residentAuth.cancelActivation(req.body));
  app.post('/resident/auth/activation/complete', limit(10), (req) => residentAuth.completeActivation(req.body, meta(req)));
  app.post('/resident/auth/pin/login', limit(10), (req) => residentAuth.loginPin(req.body, meta(req)));
  app.post('/resident/auth/pin/unlock', { ...a, ...limit(10) }, (req) => residentAuth.unlock(req.user, req.body));
  app.post('/resident/auth/pin/change', { ...a, ...limit(10) }, (req) => residentAuth.changePin(req.user, req.body));

  // ---- PDPA: เนื้อหาเงื่อนไข (ไม่ต้องล็อกอิน) / สถานะ / ยอมรับหรือถอนความยินยอม
  app.get('/resident/legal', (req) => consent.legal());
  app.get('/resident/consents', a, (req) => consent.status(req.user.id));
  app.put('/resident/consents', { ...a, ...limit(20) }, (req) => consent.apply(req.user.id, req.body, meta(req)));
  app.get('/resident/consents/history', a, (req) => consent.history(req.user.id));
  app.get('/resident/me', a, async (req) => ({ user: await auth.me(req.user), houses: await resident.houses(req.user) }));

  // ---- ข้อมูลบ้าน (ต้องเป็นสมาชิกบ้านที่ระบุใน house_id เท่านั้น)
  app.get('/resident/houses', a, (req) => resident.houses(req.user));
  app.get('/resident/dashboard', a, (req) => resident.dashboard(req.user, req.query));
  app.get('/resident/rooms', a, (req) => resident.rooms(req.user, req.query));
  app.get('/resident/devices', a, (req) => resident.devices(req.user, req.query));
  app.get('/resident/cameras', a, (req) => resident.cameras(req.user, req.query));
  app.get('/resident/security/events', a, (req) => resident.securityEvents(req.user, req.query));
  app.get('/resident/notifications', a, (req) => resident.notifications(req.user, req.query));

  // ---- ลงทะเบียนเองสำหรับเบอร์ใหม่ (ไม่ต้องล็อกอิน)
  app.get('/resident/auth/projects', limit(30), () => residentAuth.projects());
  app.post('/resident/auth/register', limit(5), (req) => residentAuth.requestRegistration(req.body, meta(req)));

  // ---- ส่วนที่ 2: สั่งงานอุปกรณ์ (ผลยืนยันจากหลังบ้าน) · ส่วนที่ 4: ฉากสำเร็จรูป
  app.post('/resident/devices/:id/control', { ...a, ...limit(60) }, (req) => residentControl.control(req.user, req.params.id, req.body));
  app.get('/resident/commands', a, (req) => residentControl.history(req.user, req.query));
  app.get('/resident/commands/pending', a, (req) => residentControl.pending(req.user, req.query));
  app.get('/resident/commands/:id', a, (req) => residentControl.command(req.user, req.params.id));
  app.post('/resident/commands/:id/ack', { ...a, ...limit(120) }, (req) => residentControl.ack(req.user, req.params.id, req.body));
  app.get('/resident/scenes', a, (req) => residentControl.scenes(req.user, req.query));
  app.put('/resident/scenes/:key', { ...a, ...limit(30) }, (req) => residentControl.saveScene(req.user, req.params.key, req.query, req.body));
  app.post('/resident/scenes/:key/run', { ...a, ...limit(20) }, (req) => residentControl.runScene(req.user, req.params.key, req.query));

  // ---- พลังงานของบ้าน (ข้อมูลจริงจากมิเตอร์/อินเวอร์เตอร์ · demo=true เมื่อระบบเปิดโหมดเดโมที่สร้างข้อมูลจำลอง)
  app.get('/resident/energy', a, async (req) => {
    const houseId = String(req.query.house_id || '');
    await services.access.requireMember(req.user, houseId);
    const [ov, appSet] = await Promise.all([services.energy.overview(req.user, houseId, { range: 30 }), services.settings.get('app')]);
    const hourNow = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', hour12: false }).format(new Date())) % 24;
    return { ...ov, demo: !!appSet?.demoMode, hourNow };
  });

  // ---- จัดบ้านของฉัน (เจ้าของบ้านแก้ได้ · สมาชิกดูได้)
  app.get('/resident/layout', a, (req) => layout.get(req.user, req.query));
  app.get('/resident/layout/templates/:key', a, (req) => layout.template(req.user, req.params.key, req.query));
  app.put('/resident/layout', { ...a, ...limit(20), bodyLimit: 512 * 1024 }, (req) => layout.save(req.user, req.query, req.body));

  // ---- ตัวเชื่อมอุปกรณ์สมาร์ทโฮม (เจ้าของบ้านจัดการ · สมาชิกดูได้) — ค่าลับไม่ถูกส่งกลับ
  const ig = services.integrations;
  app.get('/resident/integrations/kinds', a, () => ({ connectors: ig.catalog(), device_types: ig.types() }));
  app.get('/resident/integrations', a, (req) => ig.list(req.user, req.query));
  app.post('/resident/integrations', { ...a, ...limit(10) }, (req) => ig.create(req.user, req.query, req.body));
  app.put('/resident/integrations/:id', { ...a, ...limit(20) }, (req) => ig.update(req.user, req.params.id, req.body));
  app.delete('/resident/integrations/:id', { ...a, ...limit(20) }, (req) => ig.remove(req.user, req.params.id));
  app.post('/resident/integrations/:id/test', { ...a, ...limit(20) }, (req) => ig.test(req.user, req.params.id));
  app.post('/resident/integrations/hub/claim', { ...a, ...limit(10) }, (req) => ig.hubClaim(req.user, req.query, req.body));
  app.get('/resident/integrations/:id/discover', { ...a, ...limit(20) }, (req) => ig.discover(req.user, req.params.id));
  app.post('/resident/integrations/:id/import', { ...a, ...limit(20), bodyLimit: 256 * 1024 }, (req) => ig.importDevices(req.user, req.params.id, req.body));
  app.put('/resident/devices/:id', { ...a, ...limit(30) }, (req) => ig.updateDevice(req.user, req.params.id, req.body));
  app.delete('/resident/devices/:id', { ...a, ...limit(30) }, (req) => ig.removeDevice(req.user, req.params.id));
  // ระบบในบ้านเรียกเข้ามา (ไม่ใช้บัญชีผู้ใช้): รายงานสถานะ (เซ็น HMAC หรือ Bearer) · ฮับดึงคำสั่ง/ยืนยันผล
  app.register(async (pub) => {
    pub.removeContentTypeParser('application/json');
    pub.addContentTypeParser('application/json', { parseAs: 'string', bodyLimit: 256 * 1024 }, (req, body, done) => {
      req.rawBody = body;
      if (!body) return done(null, {});
      try { done(null, JSON.parse(body)); } catch { done(Object.assign(new Error('JSON ไม่ถูกต้อง'), { statusCode: 400 })); }
    });
    pub.post('/integrations/:id/report', limit(600), (req) => ig.inboundReport(req.params.id, req.headers, req.rawBody || '', req.body));
    pub.get('/integrations/:id/hub/pending', limit(120), (req) => ig.hubPending(req.params.id, req.headers));
    pub.post('/integrations/:id/hub/ack', limit(600), (req) => ig.hubAck(req.params.id, req.headers, req.body));
    pub.post('/integrations/:id/hub/discovered', limit(30), (req) => ig.hubDiscovered(req.params.id, req.headers, req.body));
    pub.post('/hub-pair/announce', limit(30), (req) => ig.hubAnnounce(req.body));
    pub.get('/hub-pair/status', limit(120), (req) => ig.hubPairStatus(req.query));
  });

  // ---- สมาชิกบ้าน: เจ้าของบ้านเพิ่มคนด้วยชื่อ + เบอร์โทร
  app.post('/resident/members', { ...a, ...limit(10) }, (req) => household.addMember(req.user, req.query, req.body));

  // ---- หลังบ้าน (แอดมิน): จับคู่บัญชี Smart Life/Tuya ของลูกบ้านกับบ้าน
  app.get('/manage/tuya/status', a, (req) => ig.tuyaStatus(req.user));
  app.get('/manage/tuya/accounts', { ...a, ...limit(20) }, (req) => ig.tuyaAccounts(req.user));
  app.post('/manage/tuya/assign', { ...a, ...limit(30) }, (req) => ig.tuyaAssign(req.user, req.body));
  app.delete('/manage/tuya/assign/:id', a, (req) => ig.tuyaUnassign(req.user, req.params.id));

  // ---- หลังบ้าน: คำขอเปิดใช้งานของลูกบ้าน (แอดมิน / นิติบุคคลของโครงการ)
  app.get('/manage/resident-activations', a, (req) => residentAuth.listActivations(req.user, req.query));
  app.get('/manage/resident-activations/pending', a, (req) => residentAuth.pendingActivations(req.user));
  // อนุมัติ / ไม่อนุมัติ ต้องยืนยัน PIN ของเจ้าหน้าที่ (เฮดเดอร์ X-Confirm-Pin) — ตรวจ PIN ก่อนตรวจรหัส 4 หลัก
  const needPin = (req) => auth.verifyPin(req.user, req.headers['x-confirm-pin']);
  app.post('/manage/resident-activations/:id/approve', { ...a, ...limit(30) }, async (req) => { await needPin(req); return residentAuth.approveActivation(req.user, req.params.id, req.body); });
  app.post('/manage/resident-activations/:id/reject', { ...a, ...limit(30) }, async (req) => { await needPin(req); return residentAuth.rejectActivation(req.user, req.params.id, req.body); });
}
