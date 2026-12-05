// API ของเว็บลูกบ้าน (Resident Web) — /api/resident/*
const limit = (max, minutes = 1) => ({ config: { rateLimit: { max, timeWindow: `${minutes} minute` } } });

export function registerResidentRoutes(app, { services }) {
  const { residentAuth, resident, auth, consent } = services;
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

  // ---- หลังบ้าน: คำขอเปิดใช้งานของลูกบ้าน (แอดมิน / นิติบุคคลของโครงการ)
  app.get('/manage/resident-activations', a, (req) => residentAuth.listActivations(req.user, req.query));
  app.get('/manage/resident-activations/pending', a, (req) => residentAuth.pendingActivations(req.user));
  app.post('/manage/resident-activations/:id/approve', { ...a, ...limit(30) }, (req) => residentAuth.approveActivation(req.user, req.params.id, req.body));
  app.post('/manage/resident-activations/:id/reject', a, (req) => residentAuth.rejectActivation(req.user, req.params.id, req.body));
}
