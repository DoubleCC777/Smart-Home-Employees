import crypto from 'node:crypto';
import { conflict, forbidden, invalid, notFound } from '../domain/errors.js';
import { isPlatformRole } from '../domain/roles.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const tempPassword = () => `Sh-${crypto.randomBytes(5).toString('base64url')}${crypto.randomInt(10, 99)}`;

export function createAdminService({ repos, docs, access, hasher, auth, notifications }) {
  const { stats, users, audit, billing } = repos;
  return {
    /** ภาพรวมแพลตฟอร์ม: ตัวเลขรวมและกราฟ — ไม่มีเนื้อหาส่วนตัวของลูกบ้าน */
    async stats(user) {
      access.requireAdmin(user);
      const since30 = new Date(Date.now() - 30 * 864e5);
      return {
        ...(await stats.platform()),
        events24h: await docs.events.countSince(new Date(Date.now() - 864e5)),
        eventsByDay: await docs.events.countByDay(since30),
        ...(await stats.breakdown()),
        revenue: (await billing.revenueByMonth(12)).reverse(),
        invoices: await billing.invoiceSummary(null),
        delivery: await docs.notifications.deliveryStats(new Date(Date.now() - 7 * 864e5)),
      };
    },
    async users(user, q = {}) { access.requireAdmin(user); return users.search(q); },
    async managers(user) { access.requireManagerRole(user); return users.managers(); },
    async userDetail(user, id) {
      access.requireAdmin(user);
      const u = await users.findById(id);
      if (!u) throw notFound('user not found');
      return { ...u, houses: await users.housesOf(id), channels: await notifications.myChannels({ id }) };
    },
    async createUser(user, { email, name, phone, platform_role = 'user', password } = {}) {
      access.requireAdmin(user);
      const e = String(email || '').trim().toLowerCase();
      if (!EMAIL.test(e) || !String(name || '').trim()) throw invalid('ต้องมีอีเมลและชื่อ');
      if (!isPlatformRole(platform_role)) throw invalid('bad role');
      if (await users.findByEmail(e)) throw conflict('อีเมลนี้มีบัญชีแล้ว');
      const pw = password && String(password).length >= 8 ? String(password) : tempPassword();
      const u = await users.create({ email: e, name: String(name).trim().slice(0, 80), phone: phone || null, role: platform_role, passwordHash: await hasher.hash(pw), mustChange: !password });
      await audit.log(user.id, 'user.create', u.id);
      return { user: u, tempPassword: password ? null : pw };
    },
    async updateUser(user, id, { name, phone, platform_role } = {}) {
      access.requireAdmin(user);
      if (platform_role !== undefined && !isPlatformRole(platform_role)) throw invalid('bad role');
      if (platform_role !== undefined && id === user.id) throw forbidden('เปลี่ยนบทบาทของตัวเองไม่ได้');
      const u = await users.update(id, { name: name !== undefined ? String(name).trim().slice(0, 80) : undefined, phone: phone !== undefined ? (phone || null) : undefined, platform_role });
      if (!u) throw notFound('user not found');
      auth.forget(id);
      await audit.log(user.id, 'user.update', id);
      return u;
    },
    async setRole(user, targetId, role) { return this.updateUser(user, targetId, { platform_role: role }); },
    async setStatus(user, id, status) {
      access.requireAdmin(user);
      if (!['active', 'suspended'].includes(status)) throw invalid('bad status');
      if (id === user.id) throw forbidden('ระงับบัญชีตัวเองไม่ได้');
      await users.setStatus(id, status);
      auth.forget(id);
      await audit.log(user.id, `user.${status === 'active' ? 'activate' : 'suspend'}`, id);
      return { ok: true };
    },
    async resetPassword(user, id) {
      access.requireAdmin(user);
      if (!(await users.findById(id))) throw notFound('user not found');
      const pw = tempPassword();
      await users.setPassword(id, await hasher.hash(pw), true);
      await users.setPin(id, null); // รีเซ็ตรหัสผ่านโดยแอดมิน → ล้าง PIN เดิมและเซสชันเก่าด้วย
      auth.forget(id);
      await audit.log(user.id, 'user.password.reset', id);
      return { tempPassword: pw };
    },
    async auditLog(user, q = {}) {
      access.requireAdmin(user);
      return { ...(await audit.search(q)), actions: await audit.actions() };
    },
  };
}
