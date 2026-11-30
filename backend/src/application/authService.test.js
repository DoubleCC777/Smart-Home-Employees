import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuthService, MAX_PIN_FAILS } from './authService.js';

function setup() {
  const user = { id: 'u1', email: 'a@x.com', name: 'A', platform_role: 'user', status: 'active', password_hash: 'pw:secret123', pin_hash: null, pin_fails: 0 };
  const users = {
    findByEmail: async (e) => (e === user.email ? { ...user } : null),
    findAuth: async () => ({ ...user }),
    setPin: async (_id, h) => { user.pin_hash = h; user.pin_fails = 0; },
    pinFailed: async () => ++user.pin_fails,
    touchLogin: async () => { user.pin_fails = 0; },
  };
  const hasher = { hash: async (p) => `h:${p}`, verify: async (p, h) => h === `h:${p}` || h === `pw:${p}` };
  const svc = createAuthService({ users, hasher, tokens: { signUser: () => 'tok' }, audit: { log: async () => {} } });
  return { svc, user };
}

test('ตั้ง PIN ต้องเป็นเลข 6 หลักและยืนยันด้วยรหัสผ่าน', async () => {
  const { svc } = setup();
  await assert.rejects(svc.setPin({ id: 'u1' }, { pin: '12345', password: 'secret123' }), /6 หลัก/);
  await assert.rejects(svc.setPin({ id: 'u1' }, { pin: '123456', password: 'wrong' }), /รหัสผ่านไม่ถูกต้อง/);
  assert.deepEqual(await svc.setPin({ id: 'u1' }, { pin: '123456', password: 'secret123' }), { ok: true });
});
test('เข้าด้วย PIN ได้เมื่อถูกต้อง ไม่ได้เมื่อยังไม่เคยตั้ง', async () => {
  const { svc } = setup();
  await assert.rejects(svc.pinLogin({ email: 'a@x.com', pin: '123456' }), (e) => e.status === 401);
  await svc.setPin({ id: 'u1' }, { pin: '123456', password: 'secret123' });
  assert.equal((await svc.pinLogin({ email: 'a@x.com', pin: '123456' })).token, 'tok');
  await assert.rejects(svc.pinLogin({ email: 'nobody@x.com', pin: '123456' }), (e) => e.status === 401);
});
test('PIN ผิดครบกำหนดแล้วถูกล็อก แม้ใส่ถูกก็เข้าไม่ได้จนกว่าจะใช้รหัสผ่าน', async () => {
  const { svc, user } = setup();
  await svc.setPin({ id: 'u1' }, { pin: '123456', password: 'secret123' });
  for (let i = 1; i < MAX_PIN_FAILS; i++) await assert.rejects(svc.pinLogin({ email: 'a@x.com', pin: '000000' }), (e) => e.status === 401);
  await assert.rejects(svc.pinLogin({ email: 'a@x.com', pin: '000000' }), (e) => e.status === 403);
  await assert.rejects(svc.pinLogin({ email: 'a@x.com', pin: '123456' }), (e) => e.status === 403);
  user.pin_fails = 0; // เข้าด้วยรหัสผ่านสำเร็จ (touchLogin) จะล้างตัวนับ
  assert.equal((await svc.pinLogin({ email: 'a@x.com', pin: '123456' })).token, 'tok');
});

function loginSetup(over = {}) {
  const state = { id: 'u1', email: 'a@x.com', name: 'A', platform_role: 'user', status: 'active', password_hash: 'h:secret123', login_fails: 0, locked_until: null, sessions_valid_after: null, ...over };
  const audits = [];
  const users = {
    findByEmail: async (e) => (e === state.email ? { ...state } : null),
    loginFailed: async (_id, max, mins) => { state.login_fails++; if (state.login_fails >= max) state.locked_until = new Date(Date.now() + mins * 60000); return { login_fails: state.login_fails, locked_until: state.locked_until }; },
    touchLogin: async () => { state.login_fails = 0; state.locked_until = null; },
    findSession: async () => ({ ...state }),
  };
  const hasher = { hash: async (p) => `h:${p}`, verify: async (p, h) => h === `h:${p}` };
  const svc = createAuthService({ users, hasher, tokens: { signUser: () => 'tok' }, audit: { log: async (...a) => audits.push(a) } });
  return { svc, state, audits };
}

test('รหัสผ่านผิดครบกำหนดแล้วบัญชีถูกล็อก (429) แม้ใส่ถูกก็เข้าไม่ได้ และบันทึก audit', async () => {
  const { svc, audits } = loginSetup();
  for (let i = 1; i < 5; i++) await assert.rejects(svc.login({ email: 'a@x.com', password: 'bad' }), (e) => e.status === 401);
  await assert.rejects(svc.login({ email: 'a@x.com', password: 'bad' }), (e) => e.status === 429);
  await assert.rejects(svc.login({ email: 'a@x.com', password: 'secret123' }), (e) => e.status === 429);
  assert.ok(audits.some((a) => a[1] === 'auth.locked'));
});
test('ล็อกหมดเวลาแล้วเข้าได้และล้างตัวนับ · อีเมลที่ไม่มีได้ข้อความเดียวกับรหัสผิด', async () => {
  const { svc, state } = loginSetup({ login_fails: 5, locked_until: new Date(Date.now() - 1000) });
  assert.equal((await svc.login({ email: 'a@x.com', password: 'secret123' })).token, 'tok');
  assert.equal(state.login_fails, 0);
  await assert.rejects(svc.login({ email: 'nobody@x.com', password: 'x' }), /อีเมลหรือรหัสผ่านไม่ถูกต้อง/);
});
test('โทเคนที่ออกก่อนเปลี่ยนรหัสผ่านใช้ไม่ได้ ส่วนโทเคนใหม่ใช้ได้', async () => {
  const t = Date.now();
  const { svc } = loginSetup({ sessions_valid_after: new Date(t) });
  await assert.rejects(svc.verifySession({ id: 'u1', iat: Math.floor((t - 3600e3) / 1000) }), (e) => e.status === 401);
  assert.equal((await svc.verifySession({ id: 'u2x', iat: Math.floor((t + 5000) / 1000) })).id, 'u1');
});
test('เปลี่ยนรหัสผ่านต้องมีตัวอักษรและตัวเลข ไม่ใช่รหัสยอดนิยม', async () => {
  const { svc } = loginSetup();
  const users = { findAuth: async () => ({ password_hash: 'h:secret123' }), setPassword: async () => {} };
  const s2 = createAuthService({ users, hasher: { hash: async (p) => p, verify: async (p, h) => h === `h:${p}` }, tokens: {}, audit: { log: async () => {} } });
  for (const weak of ['12345678', 'abcdefgh', 'short1a', 'admin1234']) await assert.rejects(s2.changePassword({ id: 'u1' }, { current: 'secret123', next: weak }), /8 ตัว/);
  assert.deepEqual(await s2.changePassword({ id: 'u1' }, { current: 'secret123', next: 'mypassw0rd' }), { ok: true });
  assert.ok(svc);
});
