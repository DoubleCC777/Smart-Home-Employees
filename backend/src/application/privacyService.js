import crypto from 'node:crypto';
import { forbidden, invalid, notFound } from '../domain/errors.js';

export const POLICY_VERSION = '2026-11';
const KINDS = ['privacy', 'location'];

/**
 * PDPA: นโยบายความเป็นส่วนตัว · ความยินยอม · สิทธิ์เข้าถึง/ขอลบข้อมูลของเจ้าของข้อมูล
 *  - ขอลบ: ผู้ใช้ยื่นคำขอ -> แอดมินตรวจ/ดำเนินการ (ล้างข้อมูลส่วนตัว คงข้อมูลที่ต้องเก็บตามกฎหมายแบบไม่ผูกตัวตน)
 */
export function createPrivacyService({ ops, users, hasher, access, audit, settings, billing, config }) {
  const { privacy } = ops;

  return {
    VERSION: POLICY_VERSION,

    /** เนื้อหานโยบาย (สาธารณะ) — ระยะเวลาเก็บข้อมูลดึงจากค่าที่ใช้จริงในระบบ */
    async policy() {
      const company = await settings.get('company');
      const packages = await billing.listPackages(false);
      return {
        version: POLICY_VERSION,
        company: { name: company.name, address: company.address, email: company.email, phone: company.phone },
        retention: {
          eventDays: config.eventTtlDays, energyDays: config.energyTtlDays,
          videoDays: packages.map((p) => ({ package: p.name, days: p.video_days })),
          defaultVideoDays: config.mediaDefaultDays,
        },
      };
    },

    async myConsents(user) {
      const rows = await privacy.consents(user.id);
      const by = Object.fromEntries(rows.map((r) => [r.kind, r]));
      return {
        version: POLICY_VERSION,
        privacy: !!(by.privacy?.accepted && by.privacy.version === POLICY_VERSION),
        location: !!by.location?.accepted,
        needsPrivacy: !(by.privacy?.accepted && by.privacy.version === POLICY_VERSION),
        acceptedAt: by.privacy?.at ?? null,
      };
    },
    /** บันทึกความยินยอม: privacy ต้องยอมรับ · location เลือกได้ (เปลี่ยน/ถอนได้ตลอด) */
    async setConsents(user, { privacy: p, location } = {}) {
      if (p !== undefined) {
        if (p !== true) throw invalid('ต้องรับทราบนโยบายความเป็นส่วนตัวจึงจะใช้งานต่อได้');
        await privacy.setConsent(user.id, 'privacy', POLICY_VERSION, true);
      }
      if (location !== undefined) await privacy.setConsent(user.id, 'location', POLICY_VERSION, !!location);
      await audit.log(user.id, 'privacy.consent', `${p === undefined ? '-' : 'privacy'}${location === undefined ? '' : `,location=${!!location}`}`);
      return this.myConsents(user);
    },
    async hasLocationConsent(userId) { return !!(await privacy.consents(userId)).find((c) => c.kind === 'location' && c.accepted); },

    /** สิทธิ์เข้าถึงข้อมูล: ดาวน์โหลดข้อมูลของตัวเอง */
    async exportMine(user) {
      const data = await privacy.exportUser(user.id);
      await audit.log(user.id, 'privacy.export', user.id);
      return { exportedAt: new Date().toISOString(), policyVersion: POLICY_VERSION, ...data };
    },
    async requestDeletion(user, { reason } = {}) {
      if (await privacy.openRequest(user.id, 'delete')) throw invalid('มีคำขอลบข้อมูลที่รอดำเนินการอยู่แล้ว');
      const u = await users.findById(user.id);
      const r = await privacy.createRequest({ userId: user.id, email: u.email, kind: 'delete', reason: String(reason || '').slice(0, 500) || null });
      await audit.log(user.id, 'privacy.delete.request', r.id);
      return r;
    },
    myRequests: (user) => privacy.myRequests(user.id),

    // ------------------------------------------------------------------ ฝั่งแอดมิน
    async listRequests(user, status) { access.requireAdmin(user); return privacy.listRequests(['pending', 'done', 'rejected'].includes(status) ? status : null); },
    pendingCount: () => privacy.pendingCount(),
    async resolve(user, id, { action, note } = {}) {
      access.requireAdmin(user);
      const r = await privacy.findRequest(id);
      if (!r) throw notFound('request not found');
      if (r.status !== 'pending') throw invalid('คำขอนี้ดำเนินการแล้ว');
      const n = String(note || '').slice(0, 500) || null;
      if (action === 'reject') {
        if (!n) throw invalid('ระบุเหตุผลที่ปฏิเสธ');
        await privacy.finishRequest(id, 'rejected', n, user.id);
        await audit.log(user.id, 'privacy.request.reject', id);
        return { ok: true };
      }
      if (action !== 'execute') throw invalid('bad action');
      if (!r.user_id) throw invalid('บัญชีนี้ถูกลบไปแล้ว');
      const target = await users.findById(r.user_id);
      if (!target) throw invalid('ไม่พบบัญชี');
      if (target.platform_role === 'admin') throw forbidden('ลบบัญชีแอดมินผ่านช่องทางนี้ไม่ได้');
      const blocking = await privacy.ownedHousesWithOthers(r.user_id);
      if (blocking.length) throw invalid(`บัญชีนี้เป็นเจ้าของบ้านเพียงคนเดียวที่ยังมีสมาชิกอื่น (${blocking.map((h) => h.unit_no).join(', ')}) — โอนสิทธิ์เจ้าของให้สมาชิกอื่นก่อน`);
      await privacy.anonymizeUser(r.user_id, await hasher.hash(crypto.randomBytes(24).toString('hex')));
      await privacy.finishRequest(id, 'done', n || 'ล้างข้อมูลส่วนบุคคลแล้ว', user.id);
      await audit.log(user.id, 'privacy.request.execute', id);
      return { ok: true };
    },
  };
}
