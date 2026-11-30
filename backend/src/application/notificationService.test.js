import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createNotificationService } from './notificationService.js';
import { createLineClient } from '../infrastructure/notify/lineMessaging.js';

// ทดสอบการส่งแจ้งเตือนจริงแบบไม่ต่ออินเทอร์เน็ต: จำลอง LINE API ด้วย fetch ปลอม และ Web Push ด้วย client ปลอม
function setup({ prefs = {}, mode = 'home', lineUser = 'Uline1', subs = 1 } = {}) {
  const calls = { line: [], push: [], notes: [], removed: [] };
  const fetchImpl = async (url, opts) => { calls.line.push({ url, body: opts.body ? JSON.parse(opts.body) : null, auth: opts.headers.Authorization }); return { ok: true, status: 200, text: async () => (url.endsWith('/profile/Uline9') ? '{"displayName":"สมชาย"}' : '{}') }; };
  const line = createLineClient({ fetchImpl });
  const webPush = { send: async (s, payload) => { calls.push.push({ s, payload }); return s.endpoint.includes('gone') ? { ok: false, gone: true, error: 'HTTP 410' } : { ok: true }; } };
  const users = [{ user_id: 'u1', name: 'A', role: 'owner' }, { user_id: 'u2', name: 'B', role: 'member' }];
  let linked = null;
  const repos = {
    memberships: { activeMembers: async () => users },
    projects: { houseInfo: async () => ({ unit_no: 'A-07', project: 'กรีน', security_mode: mode }) },
    notifPrefs: { forHouse: async () => Object.entries(prefs).map(([user_id, p]) => ({ user_id, ...p })) },
    channels: {
      byUsers: async () => (lineUser ? [{ user_id: 'u1', line_user_id: lineUser, line_enabled: true }] : []),
      findByLinkCode: async (c) => (c === '123456' ? { user_id: 'u2' } : null),
      linkLine: async (uid, lid, name) => { linked = { uid, lid, name }; },
    },
    push: { byUsers: async () => Array.from({ length: subs }, (_, i) => ({ user_id: 'u2', endpoint: `https://push/${i === 1 ? 'gone' : 'ok'}${i}`, p256dh: 'k', auth: 'a' })), touch: async () => {}, remove: async (e) => calls.removed.push(e) },
    templates: { get: async () => null },
    users: { findById: async (id) => ({ id, name: 'B' }) },
  };
  const docs = { notifications: { add: async (n) => { calls.notes.push(n); return n; } } };
  const settings = {
    get: async (k) => ({ line: { enabled: true, channelToken: 'TOKEN', channelSecret: 'SECRET' }, push: { enabled: true, publicKey: 'pk', privateKey: 'sk', subject: 'mailto:a@b' } })[k],
    publicUrl: async () => 'https://sh.example.com',
  };
  const svc = createNotificationService({ repos, docs, access: {}, settings, line, webPush, audit: { log: async () => {} } });
  return { svc, calls, linked: () => linked };
}

test('เหตุการณ์ด่วน: ส่ง LINE ถึงคนที่ผูกไว้ + Push ถึงอุปกรณ์ + บันทึกกล่องข้อความทุกคน', async () => {
  const { svc, calls } = setup();
  const r = await svc.dispatch({ _id: 'e1', houseId: 'h1', type: 'person_dwell', camera: 'ประตูหน้า', data: { seconds: 240 } });
  assert.equal(r.sent, 2);
  assert.equal(calls.line.length, 1);
  assert.equal(calls.line[0].url, 'https://api.line.me/v2/bot/message/push');
  assert.equal(calls.line[0].auth, 'Bearer TOKEN');
  assert.equal(calls.line[0].body.to, 'Uline1');
  assert.match(calls.line[0].body.messages[0].text, /A-07[\s\S]*ประตูหน้า[\s\S]*4 นาที[\s\S]*https:\/\/sh\.example\.com\/house\/h1/);
  assert.equal(calls.push.length, 1);
  assert.equal(calls.push[0].payload.url, '/house/h1?tab=events');
  assert.equal(calls.notes.length, 2);
  assert.deepEqual(calls.notes.find((n) => n.userId === 'u1').deliveries, [{ channel: 'line', ok: true }]);
});

test('ตรวจพบบุคคลตอนอยู่บ้าน: ไม่แจ้ง / ตอนไม่อยู่บ้าน: แจ้ง', async () => {
  let s = setup({ mode: 'home' });
  assert.equal((await s.svc.dispatch({ houseId: 'h1', type: 'person' })).sent, 0);
  s = setup({ mode: 'away' });
  assert.equal((await s.svc.dispatch({ houseId: 'h1', type: 'person' })).sent, 2);
});

test('ปิดช่องทาง LINE และปิดชนิดเหตุการณ์ตามการตั้งค่าของแต่ละคน', async () => {
  const { svc, calls } = setup({ prefs: { u1: { channels: { inapp: true, push: true, line: false } }, u2: { event_types: ['parcel'] } } });
  await svc.dispatch({ houseId: 'h1', type: 'parcel' });
  assert.equal(calls.line.length, 0);
  assert.equal(calls.notes.length, 1); // u2 ปิดพัสดุไว้
});

test('Push endpoint ที่หมดอายุ (410) ถูกลบอัตโนมัติ', async () => {
  const { svc, calls } = setup({ subs: 2 });
  await svc.dispatch({ houseId: 'h1', type: 'person_dwell' });
  assert.deepEqual(calls.removed, ['https://push/gone1']);
});

test('LINE webhook: ตรวจลายเซ็น และผูกบัญชีด้วยรหัส 6 หลัก', async () => {
  const { svc, calls, linked } = setup();
  const payload = { events: [{ type: 'message', replyToken: 'r1', source: { userId: 'Uline9' }, message: { type: 'text', text: 'รหัส 123456' } }] };
  const raw = JSON.stringify(payload);
  await assert.rejects(svc.lineWebhook(raw, 'bad', payload), { status: 401 });
  const sig = crypto.createHmac('sha256', 'SECRET').update(raw).digest('base64');
  await svc.lineWebhook(raw, sig, payload);
  assert.deepEqual(linked(), { uid: 'u2', lid: 'Uline9', name: 'สมชาย' });
  assert.ok(calls.line.some((c) => c.url.endsWith('/message/reply') && /สำเร็จ/.test(c.body.messages[0].text)));
});
