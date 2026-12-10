import { invalid, notFound, paymentRequired, forbidden } from '../domain/errors.js';
import { isHouseRole, HOUSE, PLATFORM } from '../domain/roles.js';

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

  /** บ้านต้องมีเจ้าของบ้านก่อน จึงจะเชิญ/อนุมัติลูกบ้านหรือผู้เข้าชั่วคราวได้ */
  async function requireHasOwner(houseId) {
    if (!(await memberships.countOwners(houseId))) throw invalid('บ้านนี้ยังไม่มีเจ้าของบ้าน — ต้องส่งมอบบ้านให้เจ้าของบ้านก่อน จึงจะเพิ่มลูกบ้านได้');
  }

  return {
    /** เจ้าของบ้าน -> เชิญลูกบ้าน/ผู้เข้าชั่วคราว · ผู้ดูแลโครงการ -> ส่งมอบบ้านให้เจ้าของบ้านคนแรก */
    async create(user, houseId, { role = 'member', hours: h = 72, max_uses = 1, membership_days } = {}) {
      if (!isHouseRole(role)) throw invalid('bad role');
      if (!(await projects.houseExists(houseId))) throw notFound('house not found');
      if (role === HOUSE.OWNER) await access.requireManagerOfHouse(user, houseId);
      else { await access.requireOwnerOrManager(user, houseId); await requireHasOwner(houseId); await checkMemberLimit(houseId, true); } // เจ้าของบ้าน หรือแอดมิน/นิติบุคคลที่ดูแลบ้านนี้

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
      // บัญชีแอดมิน = บัญชีพนักงาน ไม่ผูกกับบ้านใด
      if (user.role === PLATFORM.ADMIN) throw forbidden('บัญชีแอดมินใช้สำหรับพนักงาน เข้าร่วมบ้านไม่ได้ — ใช้บัญชีผู้ใช้ทั่วไปแทน');
      const inv = await invitations.findValid(tokens.hashInviteToken(String(token || '')));
      if (!inv) throw invalid('invalid or expired');
      const current = await memberships.activeRole(user.id, inv.house_id);
      if (current === HOUSE.OWNER && inv.role !== HOUSE.OWNER) return { house_id: inv.house_id, status: 'active' }; // ไม่ลดสิทธิ์เจ้าของ
      if (inv.role !== HOUSE.OWNER) await requireHasOwner(inv.house_id);
      const status = inv.role === HOUSE.OWNER ? 'active' : 'pending';
      await memberships.upsert({ userId: user.id, houseId: inv.house_id, role: inv.role, status, expiresAt: inv.membership_expires_at });
      await invitations.markUsed(inv.id);
      await audit.log(user.id, 'invitation.redeem', inv.house_id);
      return { house_id: inv.house_id, status };
    },

    /** สมาชิกทุกคนดูรายชื่อในบ้านได้ (เจ้าของบ้านเห็นรายการรออนุมัติและคำเชิญที่ยังใช้ได้) */
    async listMembers(user, houseId) {
      // สมาชิกบ้าน หรือแอดมิน/นิติบุคคลที่ดูแลบ้านนี้ (ผู้ดูแลไม่เห็นสถานะอยู่บ้าน/ไม่อยู่ — ข้อมูลตำแหน่งส่วนตัว)
      const role = await access.requireAccess(user, houseId);
      const list = await memberships.listByHouse(houseId);
      if (role === 'manager') return list.map(({ presence, presence_at, ...m }) => m);
      return role === HOUSE.OWNER ? list : list.filter((m) => m.status === 'active');
    },
    async listInvites(user, houseId) {
      await access.requireOwnerOrManager(user, houseId);
      return invitations.listActive(houseId);
    },
    async revokeInvite(user, houseId, id) {
      await access.requireOwnerOrManager(user, houseId);
      await invitations.revoke(id, houseId);
      await audit.log(user.id, 'invitation.revoke', id);
      return { ok: true };
    },
    async setMemberRole(user, membershipId, role) {
      if (!['member', 'guest', 'owner'].includes(role)) throw invalid('bad role');
      const m = await memberships.findById(membershipId);
      if (!m) throw notFound('membership not found');
      await access.requireOwnerOrManager(user, m.house_id);
      if (m.user_id === user.id) throw invalid('เปลี่ยนบทบาทของตัวเองไม่ได้');
      // ห้ามลดสิทธิ์เจ้าของบ้านคนสุดท้าย (บ้านต้องมีเจ้าของเสมอ)
      if (m.role === HOUSE.OWNER && role !== HOUSE.OWNER && m.status === 'active' && (await memberships.countOwners(m.house_id)) <= 1) throw invalid('ต้องมีเจ้าของบ้านอย่างน้อย 1 คน — ตั้งคนอื่นเป็นเจ้าของบ้านก่อน');
      await memberships.setRole(membershipId, role);
      await audit.log(user.id, `membership.role.${role}`, membershipId);
      return { ok: true };
    },

    async setStatus(user, membershipId, action) {
      if (!['approve', 'revoke'].includes(action)) throw invalid('bad action');
      const m = await memberships.findById(membershipId);
      if (!m) throw notFound('membership not found');
      const by = await access.requireOwnerOrManager(user, m.house_id);
      // อนุมัติเข้าบ้านได้เฉพาะเจ้าของบ้าน หรือแอดมิน (นิติบุคคลอนุมัติไม่ได้)
      if (action === 'approve' && by !== 'owner' && user.role !== PLATFORM.ADMIN) throw forbidden('อนุมัติได้เฉพาะเจ้าของบ้านหรือแอดมิน');
      if (m.user_id === user.id && action === 'revoke') throw invalid('ลบตัวเองออกจากบ้านไม่ได้');
      if (action === 'approve' && m.role !== HOUSE.OWNER) await requireHasOwner(m.house_id);
      // ห้ามนำเจ้าของบ้านคนสุดท้ายออก ขณะที่ยังมีลูกบ้านคนอื่นอยู่
      if (action === 'revoke' && m.role === HOUSE.OWNER && m.status === 'active' && (await memberships.countOwners(m.house_id)) <= 1
        && (await memberships.countActive(m.house_id)) > 1) throw invalid('นำเจ้าของบ้านคนสุดท้ายออกไม่ได้ ขณะที่ยังมีลูกบ้านอยู่ — ตั้งคนอื่นเป็นเจ้าของบ้านก่อน');
      if (action === 'approve' && m.status !== 'active') await checkMemberLimit(m.house_id, false);
      await memberships.setStatus(membershipId, action === 'approve' ? 'active' : 'revoked');
      await audit.log(user.id, `membership.${action}`, membershipId);
      return { ok: true };
    },
  };
}
