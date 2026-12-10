const limit = (max) => ({ config: { rateLimit: { max, timeWindow: '1 minute' } } });

export function registerHouseRoutes(app, { services }) {
  const { houses, invitations, geofence, notifications, auth } = services;
  const a = { preHandler: app.authenticate };

  // โครงการ (แอดมิน / นิติบุคคล / ผู้พัฒนา)
  app.get('/projects', a, (req) => (req.query.page ? houses.searchProjects(req.user, req.query) : houses.listProjects(req.user)));
  app.post('/projects', a, (req) => houses.createProject(req.user, req.body));
  app.get('/projects/:id', a, (req) => houses.projectDetail(req.user, req.params.id));
  app.put('/projects/:id', a, (req) => houses.updateProject(req.user, req.params.id, req.body));
  app.delete('/projects/:id', a, (req) => houses.removeProject(req.user, req.params.id));
  app.get('/projects/:id/stats', a, (req) => houses.projectStats(req.user, req.params.id));
  app.post('/projects/:id/staff', a, (req) => houses.addStaff(req.user, req.params.id, req.body));
  app.delete('/projects/:id/staff/:userId', a, (req) => houses.removeStaff(req.user, req.params.id, req.params.userId));
  app.get('/projects/:id/houses', a, (req) => houses.listHouses(req.user, req.params.id));
  app.post('/projects/:id/houses', a, (req) => houses.createHouse(req.user, req.params.id, req.body));
  app.post('/projects/:id/houses/bulk', a, (req) => houses.bulkCreateHouses(req.user, req.params.id, req.body));

  // บ้าน (ฝั่งผู้ดูแล)
  // ส่งออก Excel/PDF ทั้งรายการ — ต้องยืนยัน PIN ทุกครั้ง (ส่งมาทางเฮดเดอร์ X-Confirm-Pin ไม่ใส่ใน URL กันหลุดไปใน log)
  app.post('/manage/export/:what', { ...a, ...limit(20) }, async (req) => {
    await auth.verifyPin(req.user, req.headers['x-confirm-pin']);
    return houses.exportList(req.user, req.params.what, req.body?.filters || {}, req.body?.format);
  });
  app.get('/manage/houses', a, (req) => houses.searchHouses(req.user, req.query));
  app.get('/manage/houses/:id', a, (req) => houses.houseAdminDetail(req.user, req.params.id));
  app.put('/manage/houses/:id', a, (req) => houses.updateHouse(req.user, req.params.id, req.body));
  app.delete('/manage/houses/:id', a, (req) => houses.removeHouse(req.user, req.params.id, req.body?.reason));

  // บ้านของฉัน
  app.get('/me/houses', a, (req) => houses.myHouses(req.user));
  app.get('/houses/:id', a, (req) => houses.houseInfo(req.user, req.params.id));
  app.get('/houses/:id/access', a, (req) => houses.houseAccess(req.user, req.params.id));
  app.get('/houses/:id/dashboard', a, (req) => houses.dashboard(req.user, req.params.id));

  // เชิญด้วย QR / สมาชิก
  // บัญชีพนักงาน (แอดมิน/นิติบุคคล) ทำรายการสมาชิกต้องยืนยัน PIN (เฮดเดอร์ X-Confirm-Pin) · เจ้าของบ้านทั่วไปใช้ได้เหมือนเดิม
  const staffPin = async (req) => {
    const pin = req.headers['x-confirm-pin'];
    if (pin !== undefined || ['admin', 'developer'].includes(req.user?.role)) await auth.verifyPin(req.user, pin);
  };
  app.post('/houses/:id/invitations', { ...a, ...limit(20) }, async (req) => { await staffPin(req); return invitations.create(req.user, req.params.id, req.body); });
  app.get('/houses/:id/invitations', a, (req) => invitations.listInvites(req.user, req.params.id));
  app.delete('/houses/:id/invitations/:inviteId', { ...a, ...limit(20) }, async (req) => { await staffPin(req); return invitations.revokeInvite(req.user, req.params.id, req.params.inviteId); });
  app.post('/invitations/redeem', { ...a, ...limit(10) }, (req) => invitations.redeem(req.user, req.body?.token));
  app.get('/houses/:id/members', a, (req) => invitations.listMembers(req.user, req.params.id));
  app.post('/memberships/:id/role', { ...a, ...limit(20) }, async (req) => { await staffPin(req); return invitations.setMemberRole(req.user, req.params.id, req.body?.role); });
  app.post('/memberships/:id/:action', { ...a, ...limit(20) }, async (req) => { await staffPin(req); return invitations.setStatus(req.user, req.params.id, req.params.action); });

  // Geofence / โหมดบ้าน
  app.get('/houses/:id/geofence', a, (req) => geofence.get(req.user, req.params.id));
  app.put('/houses/:id/geofence', a, (req) => geofence.set(req.user, req.params.id, req.body));
  app.post('/houses/:id/presence', { ...a, ...limit(60) }, (req) => geofence.report(req.user, req.params.id, req.body));
  app.put('/houses/:id/mode', a, (req) => geofence.setMode(req.user, req.params.id, req.body?.mode));

  // การตั้งค่าแจ้งเตือนของฉันในบ้านนี้
  app.get('/houses/:id/notification-prefs', a, (req) => notifications.prefs(req.user, req.params.id));
  app.put('/houses/:id/notification-prefs', a, (req) => notifications.setPrefs(req.user, req.params.id, req.body));
}
