import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createReportService, prevPeriod } from './reportService.js';
import { createInvoiceNotifyService } from './invoiceNotifyService.js';
import { createDeviceService } from './deviceService.js';
import { createPrivacyService } from './privacyService.js';
import { encrypt, decrypt } from './backupService.js';
import { renderMonthlyReport, renderInvoiceMessage } from '../domain/report.js';
import { openPostgres } from '../infrastructure/postgres/client.js';
import { createOpsRepositories } from '../infrastructure/postgres/opsRepositories.js';

const admin = { id: 'a1', role: 'admin' };
const noAudit = { log: async () => {} };

// ---------------------------------------------------------------- รายงานรายเดือน
function reportSetup(cfg, sendOk = true) {
  const sent = []; const internal = [];
  const svc = createReportService({
    ops: { reports: { monthly: async (period) => ({ period, mrr: 100, activeSubscriptions: 1, paid: 1, paidCount: 1, outstanding: 0, outstandingCount: 0, overdue: [], overdueCount: 0, overdueTotal: 0, offline: [], newUsers: 0, houses: 1 }) } },
    email: { send: async (m) => { sent.push(m); return sendOk ? { ok: true } : { ok: false, error: 'smtp down' }; } },
    settings: { get: async (s) => (s === 'report' ? cfg : { name: 'บริษัททดสอบ' }), setInternal: async (s, p) => { internal.push([s, p]); Object.assign(cfg, p); } },
    access: { requireAdmin: () => {} }, audit: noAudit,
  });
  return { svc, sent, internal };
}
test('prevPeriod ข้ามปีได้ และใช้เวลาไทย', () => {
  assert.equal(prevPeriod(new Date('2027-01-15T05:00:00Z')), '2026-12');
  assert.equal(prevPeriod(new Date('2026-11-30T20:00:00Z')), '2026-11'); // 01:00 ธ.ค. เวลาไทย -> งวดก่อนหน้าคือ พ.ย.
});
test('รายงานอัตโนมัติ: ส่งเมื่อถึงวัน/เวลา ส่งครั้งเดียวต่องวด และไม่ส่งถ้าปิด/ไม่มีผู้รับ', async () => {
  const cfg = { enabled: true, recipients: 'a@x.com, b@x.com', day: 1, lastPeriod: '' };
  const { svc, sent } = reportSetup(cfg);
  assert.equal(await svc.runScheduled(new Date('2026-12-01T00:30:00Z')), null); // 07:30 ยังไม่ถึง 08:00
  const r = await svc.runScheduled(new Date('2026-12-01T02:00:00Z'));
  assert.equal(r.period, '2026-11'); assert.equal(r.ok, true); assert.equal(sent[0].to, 'a@x.com, b@x.com');
  assert.equal(await svc.runScheduled(new Date('2026-12-02T02:00:00Z')), null); // ส่งงวดนี้แล้ว
  assert.equal(sent.length, 1);
  assert.equal(await reportSetup({ ...cfg, enabled: false }).svc.runScheduled(new Date('2026-12-05T02:00:00Z')), null);
  assert.equal(await reportSetup({ ...cfg, recipients: 'ไม่ใช่อีเมล' }).svc.runScheduled(new Date('2026-12-05T02:00:00Z')), null);
});
test('ส่งรายงานล้มเหลว -> ไม่บันทึกว่าส่งแล้ว (ลองใหม่รอบหน้า)', async () => {
  const cfg = { enabled: true, recipients: 'a@x.com', day: 1, lastPeriod: '' };
  const { svc, internal } = reportSetup(cfg, false);
  const r = await svc.runScheduled(new Date('2026-12-03T02:00:00Z'));
  assert.equal(r.ok, false); assert.equal(internal.length, 0);
});
test('เนื้อหารายงานและข้อความใบแจ้งหนี้มีตัวเลขสำคัญ และ escape HTML', () => {
  const r = renderMonthlyReport({ period: '2026-11', mrr: 21729, activeSubscriptions: 78, paid: 18663, paidCount: 60, outstanding: 4587, outstandingCount: 12, overdue: [{ no: 'INV-1', project: '<b>x</b>', unit_no: 'R-01', total: 299, due_date: '2026-11-15' }], overdueCount: 1, overdueTotal: 299, offline: [], newUsers: 3, houses: 90 }, 'บริษัท');
  assert.match(r.text, /21,729/); assert.match(r.subject, /รายงานประจำเดือน/); assert.ok(!r.html.includes('<b>x</b>'));
  const m = renderInvoiceMessage('overdue', { no: 'INV-1', period: '2026-11', unit_no: 'R-01', package_name: 'Basic', total: 213.93, due_date: '2026-11-15' }, { link: 'http://x/invoice/1' });
  assert.match(m.subject, /เกินกำหนด/); assert.match(m.short, /http:\/\/x\/invoice\/1/);
});

// ---------------------------------------------------------------- แจ้งใบแจ้งหนี้
function invoiceSetup({ emailOk = true, people = [{ id: 'u1', email: 'o@x.com', line_user_id: 'L1', line_enabled: true }], emailReady = true, cfgOver = {} } = {}) {
  const marks = []; const inbox = []; const lines = []; const mails = [];
  const inv = { id: 'i1', no: 'INV-1', house_id: 'h1', period: '2026-11', unit_no: 'R-01', package_name: 'Basic', total: 200, due_date: '2026-12-15' };
  const svc = createInvoiceNotifyService({
    ops: { invoiceNotify: { unsent: async () => [inv], dueSoon: async () => [], overdueUnnoticed: async () => [], recipients: async () => people, mark: async (id, col) => marks.push([id, col]) } },
    email: { isReady: async () => emailReady, send: async (m) => { mails.push(m); return emailOk ? { ok: true } : { ok: false, error: 'x' }; } },
    notifications: { sendLineTo: async (id, t) => { lines.push([id, t]); return { ok: true }; } },
    docs: { notifications: { add: async (n) => inbox.push(n) } },
    settings: { get: async (s) => (s === 'invoice' ? { autoSend: true, remindDays: 3, repeatDays: 7, ...cfgOver } : { name: 'บริษัท', bank: 'ธนาคาร X' }), publicUrl: async () => 'http://site' },
  });
  return { svc, marks, inbox, lines, mails };
}
test('ใบแจ้งหนี้ใหม่: ส่งอีเมล+LINE+กล่องแจ้งเตือน แล้วบันทึกว่าส่งแล้ว', async () => {
  const { svc, marks, inbox, lines, mails } = invoiceSetup();
  assert.deepEqual(await svc.run(), { sent: 1, reminded: 0, overdue: 0 });
  assert.equal(mails.length, 1); assert.equal(lines.length, 1); assert.equal(inbox.length, 1);
  assert.deepEqual(marks, [['i1', 'sent']]);
  assert.match(mails[0].text, /http:\/\/site\/invoice\/i1/);
});
test('ส่งไม่สำเร็จทุกช่องทาง -> ไม่บันทึก (ลองใหม่) · ไม่มีช่องทางเลย -> บันทึก (ไม่วนซ้ำ) · ปิดอัตโนมัติ -> ไม่ทำอะไร', async () => {
  const fail = invoiceSetup({ emailOk: false, people: [{ id: 'u1', email: 'o@x.com', line_user_id: null, line_enabled: false }] });
  await fail.svc.run(); assert.equal(fail.marks.length, 0);
  const none = invoiceSetup({ emailReady: false, people: [{ id: 'u1', email: 'o@x.com', line_user_id: null, line_enabled: false }] });
  await none.svc.run(); assert.equal(none.marks.length, 1);
  const off = invoiceSetup({ cfgOver: { autoSend: false } });
  assert.deepEqual(await off.svc.run(), { sent: 0, reminded: 0, overdue: 0 }); assert.equal(off.mails.length, 0);
});

// ---------------------------------------------------------------- ควบคุมอุปกรณ์
function deviceSetup({ role = 'owner', status = 'online', kind = 'lock', demo = true, devState = {} } = {}) {
  const dev = { id: 'd1', house_id: 'h1', kind, name: 'ล็อกประตู', status, state: devState };
  const created = []; const recorded = []; let state = null; let power = null;
  const cmds = new Map();
  const commands = {
    create: async (c) => { const r = { id: `c${cmds.size + 1}`, status: 'pending', ...c }; cmds.set(r.id, r); return r; },
    finish: async (id, st, result) => { const c = cmds.get(id); if (c.status !== 'pending') return null; Object.assign(c, { status: st, result }); return c; },
    findById: async (id) => cmds.get(id), setState: async (id, s) => { state = s; }, pending: async () => [], expireOld: async () => {}, recent: async () => [],
  };
  const svc = createDeviceService({
    devices: { findById: async () => ({ ...dev }), setPower: async (_id, on) => { power = on ? 'online' : 'offline'; } },
    billing: {}, audit: noAudit, events: { record: async (...a) => recorded.push(a) }, commands,
    access: { requireResident: async () => { if (role === 'guest') throw Object.assign(new Error('forbidden'), { status: 403 }); return role; } },
    settings: { get: async () => ({ demoMode: demo }) }, users: { findById: async () => ({ name: 'สมชาย' }) },
  });
  return { svc, recorded, getState: () => state, getPower: () => power, created };
}
test('สั่งล็อกประตู: สำเร็จทันทีในโหมดเดโม อัปเดตสถานะ และบันทึกเหตุการณ์ให้สมาชิกอื่นเห็น', async () => {
  const { svc, recorded, getState } = deviceSetup();
  const r = await svc.control({ id: 'u1' }, 'd1', 'unlock');
  assert.equal(r.status, 'done'); assert.deepEqual(getState(), { locked: false });
  assert.equal(recorded[0][1].type, 'device_control'); assert.equal(recorded[0][1].data.action, 'ปลดล็อก');
});
test('สั่งอุปกรณ์: โหมดจริงเข้าคิว pending · ผู้เข้าชั่วคราวสั่งไม่ได้ · ออฟไลน์/คำสั่งผิด/ชนิดที่สั่งไม่ได้ถูกปฏิเสธ', async () => {
  assert.equal((await deviceSetup({ demo: false }).svc.control({ id: 'u1' }, 'd1', 'lock')).status, 'pending');
  await assert.rejects(deviceSetup({ role: 'guest' }).svc.control({ id: 'u1' }, 'd1', 'lock'), (e) => e.status === 403);
  // ล็อกอยู่แต่ติดต่อไม่ได้ = ออฟไลน์จริง สั่งไม่ได้
  await assert.rejects(deviceSetup({ status: 'offline', devState: { locked: true } }).svc.control({ id: 'u1' }, 'd1', 'unlock'), (e) => e.status === 409);
  await assert.rejects(deviceSetup().svc.control({ id: 'u1' }, 'd1', 'on'), (e) => e.status === 400); // ล็อกไม่มีคำสั่ง on
  await assert.rejects(deviceSetup({ kind: 'camera' }).svc.control({ id: 'u1' }, 'd1', 'on'), (e) => e.status === 400);
});
test('เอเจนต์ยืนยันผลคำสั่ง: ok อัปเดตสถานะ · ยืนยันซ้ำไม่เปลี่ยนผล', async () => {
  const { svc, getState } = deviceSetup({ demo: false, kind: 'light' });
  const c = await svc.control({ id: 'u1' }, 'd1', 'on');
  await svc.ackCommand({ id: 'u1' }, c.id, { ok: true });
  assert.deepEqual(getState(), { on: true });
  const again = await svc.ackCommand({ id: 'u1' }, c.id, { ok: false, message: 'x' });
  assert.equal(again.status, 'done');
});
test('สั่งปิดไฟ = ออฟไลน์ · สั่งเปิด = ออนไลน์ · ไฟที่ถูกปิดไว้ (ออฟไลน์) ยังสั่งเปิดกลับได้ แต่สั่งปิดซ้ำไม่ได้', async () => {
  const off = deviceSetup({ kind: 'light' });
  await off.svc.control({ id: 'u1' }, 'd1', 'off');
  assert.equal(off.getPower(), 'offline');
  const back = deviceSetup({ kind: 'light', status: 'offline', devState: { on: false } });
  assert.equal((await back.svc.control({ id: 'u1' }, 'd1', 'on')).status, 'done');
  assert.equal(back.getPower(), 'online');
  await assert.rejects(deviceSetup({ kind: 'light', status: 'offline', devState: { on: false } }).svc.control({ id: 'u1' }, 'd1', 'off'), (e) => e.status === 409);
  await assert.rejects(deviceSetup({ kind: 'light', status: 'offline', devState: { on: true } }).svc.control({ id: 'u1' }, 'd1', 'on'), (e) => e.status === 409);
});
test('กลอนประตู: ล็อก (ประตูปิด) = ออนไลน์ · ปลดล็อก = ออฟไลน์ · ประตูไม่ได้ล็อก (ออฟไลน์) ยังสั่งล็อกได้ แต่สั่งปลดล็อกซ้ำไม่ได้', async () => {
  const lock = deviceSetup(); await lock.svc.control({ id: 'u1' }, 'd1', 'lock'); assert.equal(lock.getPower(), 'online');
  const open = deviceSetup(); await open.svc.control({ id: 'u1' }, 'd1', 'unlock'); assert.equal(open.getPower(), 'offline');
  const back = deviceSetup({ status: 'offline', devState: { locked: false } });
  assert.equal((await back.svc.control({ id: 'u1' }, 'd1', 'lock')).status, 'done'); assert.equal(back.getPower(), 'online');
  await assert.rejects(deviceSetup({ status: 'offline', devState: { locked: false } }).svc.control({ id: 'u1' }, 'd1', 'unlock'), (e) => e.status === 409);
});

// ---------------------------------------------------------------- PDPA
function privacySetup({ role = 'user', blocking = [] } = {}) {
  const calls = []; let status = 'pending';
  const privacy = {
    findRequest: async () => ({ id: 'r1', user_id: 'u9', status }), ownedHousesWithOthers: async () => blocking,
    anonymizeUser: async (id) => calls.push(['anonymize', id]), finishRequest: async (id, st) => { status = st; calls.push(['finish', st]); },
    consents: async () => [], setConsent: async (...a) => calls.push(['consent', ...a]),
  };
  const svc = createPrivacyService({
    ops: { privacy }, users: { findById: async () => ({ id: 'u9', platform_role: role }) }, hasher: { hash: async (x) => x },
    access: { requireAdmin: () => {} }, audit: noAudit, settings: { get: async () => ({}) }, billing: { listPackages: async () => [] }, config: {},
  });
  return { svc, calls };
}
test('ลบข้อมูลตามคำขอ: ล้างข้อมูลส่วนตัวแล้วปิดคำขอ · เจ้าของบ้านที่ยังมีสมาชิก/แอดมินลบไม่ได้', async () => {
  const ok = privacySetup();
  await ok.svc.resolve(admin, 'r1', { action: 'execute' });
  assert.deepEqual(ok.calls, [['anonymize', 'u9'], ['finish', 'done']]);
  await assert.rejects(privacySetup({ blocking: [{ unit_no: 'R-01' }] }).svc.resolve(admin, 'r1', { action: 'execute' }), /R-01/);
  await assert.rejects(privacySetup({ role: 'admin' }).svc.resolve(admin, 'r1', { action: 'execute' }), (e) => e.status === 403);
  await assert.rejects(privacySetup().svc.resolve(admin, 'r1', { action: 'reject' }), /เหตุผล/);
});
test('ความยินยอม: ต้องรับทราบนโยบายถึงจะบันทึก · ยินยอมตำแหน่งเลือกได้', async () => {
  const { svc, calls } = privacySetup();
  await assert.rejects(svc.setConsents({ id: 'u1' }, { privacy: false }), /รับทราบ/);
  await svc.setConsents({ id: 'u1' }, { privacy: true, location: true });
  assert.deepEqual(calls.map((c) => c[1 + 0]), ['u1', 'u1']);
  assert.equal(calls[1][2], 'location'); assert.equal(calls[1][4], true);
});

// ---------------------------------------------------------------- สำรองข้อมูล
test('เข้ารหัส/ถอดรหัสไฟล์สำรอง: คีย์ถูกอ่านได้ คีย์ผิดหรือไฟล์ถูกแก้ถอดไม่ได้', () => {
  const plain = Buffer.from('ข้อมูลลูกค้า 123');
  const enc = encrypt(plain, 'secret-key');
  assert.ok(!enc.includes(plain));
  assert.equal(decrypt(enc, 'secret-key').toString(), plain.toString());
  assert.throws(() => decrypt(enc, 'wrong'), /ถอดรหัสไม่สำเร็จ/);
  enc[enc.length - 1] ^= 1;
  assert.throws(() => decrypt(enc, 'secret-key'), /ถอดรหัสไม่สำเร็จ/);
});
test('สำรอง/กู้คืน PostgreSQL จริง (PGlite ชั่วคราว): กู้คืนแล้วข้อมูลกลับมาตรงกับตอนสำรอง', { timeout: 60_000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sh-backup-test-'));
  const pg = await openPostgres({ pgUrl: '', dataDir: dir });
  try {
    const ops = createOpsRepositories(pg);
    const u = (await pg.query("INSERT INTO users(email,password_hash,name) VALUES ('a@x.com','h','เอ') RETURNING id")).rows[0].id;
    const p = (await pg.query("INSERT INTO projects(name) VALUES ('โครงการ 1') RETURNING id")).rows[0].id;
    const h = (await pg.query("INSERT INTO houses(project_id,unit_no) VALUES ($1,'R-01') RETURNING id", [p])).rows[0].id;
    await pg.query("INSERT INTO memberships(user_id,house_id,role,status) VALUES ($1,$2,'owner','active')", [u, h]);
    await pg.query("INSERT INTO audit_logs(actor_id,action) VALUES ($1,'x')", [u]);
    const order = await ops.backup.tables();
    assert.ok(order.indexOf('users') < order.indexOf('memberships') && order.indexOf('houses') < order.indexOf('memberships'));
    const snap = JSON.parse(JSON.stringify(await ops.backup.dump()));
    // เปลี่ยนข้อมูลหลังสำรอง: ลบบ้าน + เพิ่มผู้ใช้ใหม่
    await pg.query('DELETE FROM memberships'); await pg.query('DELETE FROM houses');
    await pg.query("INSERT INTO users(email,password_hash,name) VALUES ('b@x.com','h','บี')");
    await ops.backup.restore(snap);
    assert.deepEqual((await pg.query('SELECT email FROM users ORDER BY email')).rows, [{ email: 'a@x.com' }]);
    assert.equal((await pg.query('SELECT unit_no FROM houses')).rows[0].unit_no, 'R-01');
    assert.equal((await pg.query('SELECT count(*)::int c FROM memberships')).rows[0].c, 1);
    await pg.query("INSERT INTO audit_logs(actor_id,action) VALUES ($1,'after')", [u]); // ลำดับ id ต่อได้ ไม่ชนกัน
    // ไฟล์สำรองที่มีตารางที่ไม่รู้จักต้องถูกปฏิเสธก่อนแตะข้อมูล
    await assert.rejects(ops.backup.restore({ ...snap, ghost: [] }), /ghost/);
    assert.equal((await pg.query('SELECT count(*)::int c FROM users')).rows[0].c, 1);
  } finally { await pg.end(); fs.rmSync(dir, { recursive: true, force: true }); }
});
