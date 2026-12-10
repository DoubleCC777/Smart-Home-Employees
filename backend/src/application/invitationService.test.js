import test from 'node:test';
import assert from 'node:assert/strict';
import { createInvitationService } from './invitationService.js';

function setup({ plan = { name: 'Basic', member_limit: 2 }, seats = 0, owners = 1, active = 2, by = 'owner', member = { id: 'm1', house_id: 'h1', user_id: 'u2', role: 'member', status: 'pending' } } = {}) {
  const calls = [];
  const svc = createInvitationService({
    invitations: { create: async (x) => calls.push(['invite', x]) },
    memberships: { countSeats: async (_h, withPending) => (withPending ? seats + 1 : seats), findById: async () => member, setStatus: async (id, s) => calls.push(['status', id, s]), setRole: async (id, r) => calls.push(['role', id, r]),
      countOwners: async () => owners, countActive: async () => active },
    projects: { houseExists: async () => true },
    access: { requireOwner: async () => {}, requireManagerOfHouse: async () => {}, requireOwnerOrManager: async () => by },
    tokens: { newInviteToken: () => 't', hashInviteToken: (x) => x },
    qr: { toDataUrl: async () => 'qr' },
    audit: { log: async () => {} },
    billing: { activePlan: async () => plan },
  });
  return { svc, calls };
}
const owner = { id: 'u1' };

test('เชิญได้เมื่อยังไม่เต็มแพ็กเกจ', async () => {
  const { svc } = setup({ seats: 0 });
  assert.equal((await svc.create(owner, 'h1', { role: 'member' })).token, 't');
});
test('เชิญไม่ได้เมื่อสมาชิก+คนรออนุมัติเต็มแพ็กเกจ (402)', async () => {
  const { svc } = setup({ seats: 2 });
  await assert.rejects(svc.create(owner, 'h1', { role: 'member' }), (e) => e.status === 402 && /สูงสุด 2 คน/.test(e.message));
});
test('บ้านที่ไม่มีแพ็กเกจเชิญไม่ได้', async () => {
  const { svc } = setup({ plan: null });
  await assert.rejects(svc.create(owner, 'h1', { role: 'guest' }), (e) => e.status === 402);
});
test('อนุมัติไม่ได้เมื่อสมาชิกที่ใช้งานเต็มแล้ว แต่ปฏิเสธได้เสมอ', async () => {
  const { svc, calls } = setup({ seats: 2 });
  await assert.rejects(svc.setStatus(owner, 'm1', 'approve'), (e) => e.status === 402);
  await svc.setStatus(owner, 'm1', 'revoke');
  assert.deepEqual(calls, [['status', 'm1', 'revoked']]);
});
test('อนุมัติได้เมื่อยังมีที่ว่าง', async () => {
  const { svc, calls } = setup({ seats: 1 });
  await svc.setStatus(owner, 'm1', 'approve');
  assert.deepEqual(calls, [['status', 'm1', 'active']]);
});

// ---- บ้านต้องมีเจ้าของบ้านก่อน
test('บ้านที่ยังไม่มีเจ้าของ เชิญลูกบ้านไม่ได้ แต่เชิญเจ้าของบ้านได้', async () => {
  const { svc } = setup({ owners: 0 });
  await assert.rejects(svc.create(owner, 'h1', { role: 'member' }), (e) => e.status === 400 && /ยังไม่มีเจ้าของบ้าน/.test(e.message));
  assert.equal((await svc.create(owner, 'h1', { role: 'owner' })).token, 't');
});
test('บ้านที่ยังไม่มีเจ้าของ อนุมัติลูกบ้านไม่ได้', async () => {
  const { svc } = setup({ owners: 0 });
  await assert.rejects(svc.setStatus({ id: 'a', role: 'admin' }, 'm1', 'approve'), (e) => /ยังไม่มีเจ้าของบ้าน/.test(e.message));
});
test('ห้ามลดสิทธิ์หรือนำเจ้าของบ้านคนสุดท้ายออกขณะยังมีลูกบ้าน', async () => {
  const last = { id: 'm1', house_id: 'h1', user_id: 'u2', role: 'owner', status: 'active' };
  const { svc } = setup({ owners: 1, active: 3, member: last });
  await assert.rejects(svc.setMemberRole(owner, 'm1', 'member'), (e) => /อย่างน้อย 1 คน/.test(e.message));
  await assert.rejects(svc.setStatus(owner, 'm1', 'revoke'), (e) => /คนสุดท้าย/.test(e.message));
  const two = setup({ owners: 2, active: 3, member: last });
  await two.svc.setMemberRole(owner, 'm1', 'member');
  assert.deepEqual(two.calls, [['role', 'm1', 'member']]);
});
test('นิติบุคคลอนุมัติไม่ได้ แอดมินอนุมัติได้', async () => {
  const j = setup({ seats: 0, by: 'manager' });
  await assert.rejects(j.svc.setStatus({ id: 'j', role: 'developer' }, 'm1', 'approve'), (e) => e.status === 403);
  const a = setup({ seats: 0, by: 'manager' });
  await a.svc.setStatus({ id: 'a', role: 'admin' }, 'm1', 'approve');
  assert.deepEqual(a.calls, [['status', 'm1', 'active']]);
});
