import { invalid, notFound } from '../domain/errors.js';
import { periodOf, invoiceNo, priceWithVat, dueDateOf, isValidPeriod } from '../domain/billingRules.js';

const SUB_STATUS = ['trial', 'active', 'expired', 'cancelled'];
const INV_STATUS = ['issued', 'paid', 'overdue', 'void'];
const PAY_METHODS = ['transfer', 'promptpay', 'card', 'cash', 'other'];

export function createBillingService({ billing, projects, access, audit, settings }) {
  return {
    packages: (all) => billing.listPackages(all),
    async allPackages(user) { access.requireAdmin(user); return billing.listPackages(true); },
    async upsertPackage(user, b = {}) {
      access.requireAdmin(user);
      if (!String(b.name || '').trim()) throw invalid('ต้องมีชื่อแพ็กเกจ');
      const features = Array.isArray(b.features) ? b.features.map((x) => String(x).trim()).filter(Boolean).slice(0, 20)
        : String(b.features || '').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 20);
      const p = await billing.upsertPackage({
        id: b.id || null, name: b.name.trim().slice(0, 60), price_month: Math.max(Number(b.price_month) || 0, 0),
        camera_limit: Math.min(Math.max(Number(b.camera_limit) || 1, 1), 64), video_days: Math.min(Math.max(Number(b.video_days) || 1, 1), 365),
        member_limit: Math.min(Math.max(Number(b.member_limit) || 1, 1), 100),
        description: String(b.description || '').slice(0, 300) || null, features, active: b.active !== false, sort: Number(b.sort) || 0,
      });
      if (!p) throw notFound('package not found');
      await audit.log(user.id, 'package.upsert', p.id);
      return p;
    },
    async subscription(user, houseId) { await access.requireAccess(user, houseId); return billing.getSubscription(houseId); },
    async setSubscription(user, houseId, { package_id, status = 'active', days = 30 } = {}) {
      await access.requireManagerOfHouse(user, houseId);
      if (!(await billing.findPackage(package_id))) throw invalid('package not found');
      if (!SUB_STATUS.includes(status)) throw invalid('bad status');
      const s = await billing.setSubscription({ houseId, packageId: package_id, status, expiresAt: new Date(Date.now() + Math.min(Number(days) || 30, 3650) * 864e5) });
      await audit.log(user.id, `subscription.${status}`, houseId);
      return s;
    },

    // ---------------------------------------------------------------- ใบแจ้งหนี้
    /** ออกใบแจ้งหนี้ประจำเดือนให้ทุกบ้านที่สมัครแพ็กเกจแบบชำระเงิน (ออกซ้ำไม่ได้) */
    async generate(user, { period } = {}) {
      access.requireAdmin(user);
      const p = period || periodOf();
      if (!isValidPeriod(p)) throw invalid('รูปแบบงวด YYYY-MM');
      const inv = await settings.get('invoice');
      let seq = await billing.nextInvoiceSeq(p);
      let created = 0; let skipped = 0;
      for (const s of await billing.billableSubscriptions()) {
        const price = priceWithVat(s.price_month, inv.vatPct);
        const row = await billing.createInvoice({ no: invoiceNo(p, seq), houseId: s.house_id, packageName: s.package_name, period: p, ...price, dueDate: dueDateOf(p, inv.dueDay) });
        if (row) { created++; seq++; } else skipped++;
      }
      await audit.log(user.id, 'invoice.generate', `${p}:${created}`);
      return { period: p, created, skipped };
    },
    async search(user, q = {}) { access.requireAdmin(user); return billing.searchInvoices(q); },
    async summary(user, { period } = {}) {
      access.requireAdmin(user);
      return { period: period || null, byStatus: await billing.invoiceSummary(period), months: (await billing.revenueByMonth(12)).reverse() };
    },
    async setStatus(user, id, { status, pay_method, pay_ref, note } = {}) {
      access.requireAdmin(user);
      if (!INV_STATUS.includes(status)) throw invalid('bad status');
      if (status === 'paid' && !PAY_METHODS.includes(pay_method)) throw invalid('ระบุวิธีชำระเงิน');
      const r = await billing.setInvoiceStatus(id, { status, payMethod: status === 'paid' ? pay_method : null, payRef: status === 'paid' ? String(pay_ref || '').slice(0, 80) : null, note: note ? String(note).slice(0, 300) : null });
      if (!r) throw notFound('invoice not found');
      await audit.log(user.id, `invoice.${status}`, id);
      return r;
    },
    /** ใบแจ้งหนี้ฉบับพิมพ์: แอดมิน หรือเจ้าของบ้าน/ผู้ดูแลบ้านนั้น */
    async detail(user, id) {
      const i = await billing.findInvoice(id);
      if (!i) throw notFound('invoice not found');
      if (user.role !== 'admin') await access.requireOwnerOrManager(user, i.house_id);
      return { ...i, company: await settings.get('company'), owner: await projects.houseOwner(i.house_id) };
    },
    async houseInvoices(user, houseId) {
      await access.requireOwnerOrManager(user, houseId);
      return (await billing.searchInvoices({ houseId, size: 24 })).items;
    },
    markOverdue: () => billing.markOverdue(),
  };
}
