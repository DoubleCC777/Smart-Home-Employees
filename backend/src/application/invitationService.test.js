import test from 'node:test';
import assert from 'node:assert/strict';
import { createInvitationService } from './invitationService.js';

function setup({ plan = { name: 'Basic', member_limit: 2 }, seats = 0, member = { id: 'm1', house_id: 'h1', user_id: 'u2', status: 'pending' } } = {}) {
  const calls = [];
  const svc = createInvitationService({
    invitations: { create: async (x) => calls.push(['invite', x]) },
    memberships: { countSeats: async (_h, withPending) => (withPending ? seats + 1 : seats), findById: async () => member, setStatus: async (id, s) => calls.push(['status', id, s]) },
    projects: { houseExists: async () => true },
    access: { requireOwner: async () => {}, requireManagerOfHouse: async () => {} },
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
