import crypto from 'node:crypto';
import { invalid, paymentRequired } from '../domain/errors.js';
import { normalizePhone } from './residentAuthService.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const mask = (p) => `${p.slice(0, 3)}-xxx-${p.slice(6)}`;

/**
 * เจ้าของบ้านเพิ่มคนในบ้านด้วย "ชื่อ + เบอร์โทร" จากเว็บลูกบ้าน (ไม่ต้องส่งลิงก์เชิญ)
 * คนที่ถูกเพิ่มเข้าเว็บลูกบ้านด้วยเบอร์นี้ → ส่งคำขอเปิดใช้งาน → นิติบุคคลยืนยันตัวตน → ตั้ง PIN
 * ดู/เปลี่ยนสิทธิ์/นำออก ใช้ API เดิม: GET /houses/:id/members · POST /memberships/:id/role · POST /memberships/:id/revoke
 */
export function createResidentHouseholdService({ household, memberships, billing, access, hasher, audit }) {
  return {
    async addMember(user, q, { name, phone, role = 'member', days } = {}) {
      const houseId = String(q?.house_id || '');
      if (!UUID_RE.test(houseId)) throw invalid('ต้องระบุ house_id');
      await access.requireOwner(user, houseId);
      if (!(await memberships.countOwners(houseId))) throw invalid('บ้านนี้ยังไม่มีเจ้าของบ้าน — ต้องส่งมอบบ้านให้เจ้าของบ้านก่อน');
      if (!['member', 'guest'].includes(role)) throw invalid('สิทธิ์ต้องเป็น สมาชิก หรือ ผู้เข้าชั่วคราว');
      const p = normalizePhone(phone);
      if (!p) throw invalid('กรอกเบอร์มือถือ 10 หลัก');
      const nm = String(name || '').trim().replace(/\s+/g, ' ');
      if (nm.length < 2 || nm.length > 80) throw invalid('กรอกชื่อของคนที่จะเพิ่ม');
      const d = role === 'guest' ? Math.min(Math.max(Number(days) || 7, 1), 90) : null;

      let u = await household.findUserByPhone([p, `66${p.slice(1)}`]);
      if (u?.id === user.id) throw invalid('นี่คือเบอร์ของคุณเอง');
      const existing = u ? await household.membership(u.id, houseId) : null;
      if (existing?.status === 'active') throw invalid('เบอร์นี้เป็นสมาชิกของบ้านนี้อยู่แล้ว');

      const plan = await billing.activePlan(houseId);
      if (!plan) throw paymentRequired('บ้านนี้ยังไม่มีแพ็กเกจที่ใช้งานอยู่ — ติดต่อนิติบุคคล');
      if ((await memberships.countSeats(houseId, false)) >= plan.member_limit) {
        throw paymentRequired(`แพ็กเกจ ${plan.name} มีสมาชิกได้สูงสุด ${plan.member_limit} คน — นำสมาชิกที่ไม่ใช้แล้วออกก่อน`);
      }
      if (!u) u = await household.createPhoneUser(nm, p, await hasher.hash(crypto.randomBytes(24).toString('base64url')));
      await household.upsertMembership(u.id, houseId, role, d ? new Date(Date.now() + d * 864e5) : null);
      await audit.log(user.id, `resident.member.add.${role}`, u.id).catch(() => {});
      return { ok: true, name: u.name, phone: mask(p), role, expires_days: d };
    },
  };
}
