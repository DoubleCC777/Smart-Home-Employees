import { invalid, notFound, paymentRequired } from '../domain/errors.js';
import { isHouseRole, HOUSE } from '../domain/roles.js';

export function createInvitationService({ invitations, memberships, projects, access, tokens, qr, audit, billing }) {
  const days = (n) => new Date(Date.now() + n * 864e5);
  const hours = (n) => new Date(Date.now() + n * 36e5);

  /** ตรวจจำนวนสมาชิกไม่เกินที่แพ็กเกจกำหนด (withPending: ตอนเชิญให้นับคนที่รออนุมัติด้วย) */
  async function checkMemberLimit(houseId, withPending) {
    const plan = await billing.activePlan(houseId);
    if (!plan) throw paymentRequired('บ้านนี้ยังไม่มีแพ็กเกจที่ใช้งานอยู่ — ตั้งแพ็กเกจก่อนเพิ่มสมาชิก');
    if ((await memberships.countSeats(houseId, withPending)) >= plan.member_limit) {
      throw paymentRequired(`แพ็กเกจ ${plan.name} รองรับสมาชิกในบ้านสูงสุด ${plan.member_limit} คน — อัปเกรดแพ็กเกจหรือนำสมาชิกออกก่อน`);
    }
  }

  return {
    /** เจ้าของบ้าน -> เชิญลูกบ้าน/ผู้เข้าชั่วคราว · ผู้ดูแลโครงการ -> ส่งมอบบ้านให้เจ้าของบ้านคนแรก */
    async create(user, houseId, { role = 'member', hours: h = 72, max_uses = 1, membership_days } = {}) {
      if (!isHouseRole(role)) throw invalid('bad role');
      if (!(await projects.houseExists(houseId))) throw notFound('house not found');
      if (role === HOUSE.OWNER) await access.requireManagerOfHouse(user, houseId);
      else { await access.requireOwner(user, houseId); await checkMemberLimit(houseId, true); }

      const token = tokens.newInviteToken();
      await invitations.create({
        houseId, tokenHash: tokens.hashInviteToken(token), role,
        expiresAt: hours(Math.min(Number(h) || 72, 24 * 30)),
        maxUses: Math.min(Math.max(Number(max_uses) || 1, 1), 100),
        membershipExpiresAt: membership_days ? days(Number(membership_days)) : null,
        createdBy: user.id,
      });
      await audit.log(user.id, 'invitation.create', houseId);
      const payload = `smarthome://join?t=${token}`;
      return { token, payload, qr: await qr.toDataUrl(payload) };
    },

    /** สแกน QR: เจ้าของบ้านคนแรกได้สิทธิ์ทันที ส่วนลูกบ้านต้องรอเจ้าของอนุมัติ */
    async redeem(user, token) {
      const inv = await invitations.findValid(tokens.hashInviteToken(String(token || '')));
      if (!inv) throw invalid('invalid or expired');
      const current = await memberships.activeRole(user.id, inv.house_id);
      if (current === HOUSE.OWNER && inv.role !== HOUSE.OWNER) return { house_id: inv.house_id, status: 'active' }; // ไม่ลดสิทธิ์เจ้าของ
      const status = inv.role === HOUSE.OWNER ? 'active' : 'pending';
      await memberships.upsert({ userId: user.id, houseId: inv.house_id, role: inv.role, status, expiresAt: inv.membership_expires_at });
      await invitations.markUsed(inv.id);
      await audit.log(user.id, 'invitation.redeem', inv.house_id);
      return { house_id: inv.house_id, status };
    },

    /** สมาชิกทุกคนดูรายชื่อในบ้านได้ (เจ้าของบ้านเห็นรายการรออนุมัติและคำเชิญที่ยังใช้ได้) */
    async listMembers(user, houseId) {
      const role = await access.requireMember(user, houseId);
      const list = await memberships.listByHouse(houseId);
      return role === HOUSE.OWNER ? list : list.filter((m) => m.status === 'active');
    },
    async listInvites(user, houseId) {
      await access.requireOwner(user, houseId);
      return invitations.listActive(houseId);
    },
    async revokeInvite(user, houseId, id) {
      await access.requireOwner(user, houseId);
      await invitations.revoke(id, houseId);
      await audit.log(user.id, 'invitation.revoke', id);
      return { ok: true };
    },
    async setMemberRole(user, membershipId, role) {
      if (!['member', 'guest', 'owner'].includes(role)) throw invalid('bad role');
      const m = await memberships.findById(membershipId);
      if (!m) throw notFound('membership not found');
      await access.requireOwner(user, m.house_id);
      if (m.user_id === user.id) throw invalid('เปลี่ยนบทบาทของตัวเองไม่ได้');
      await memberships.setRole(membershipId, role);
      await audit.log(user.id, `membership.role.${role}`, membershipId);
      return { ok: true };
    },

    async setStatus(user, membershipId, action) {
      if (!['approve', 'revoke'].includes(action)) throw invalid('bad action');
      const m = await memberships.findById(membershipId);
      if (!m) throw notFound('membership not found');
      await access.requireOwner(user, m.house_id);
      if (m.user_id === user.id && action === 'revoke') throw invalid('ลบตัวเองออกจากบ้านไม่ได้');
      if (action === 'approve' && m.status !== 'active') await checkMemberLimit(m.house_id, false);
      await memberships.setStatus(membershipId, action === 'approve' ? 'active' : 'revoked');
      await audit.log(user.id, `membership.${action}`, membershipId);
      return { ok: true };
    },
  };
}
