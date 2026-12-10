import { invalid, notFound } from '../domain/errors.js';
import { promptPayPayload } from '../domain/promptpay.js';
import { periodOf, invoiceNo, priceWithVat, dueDateOf, isValidPeriod, billingCycle, nextBillDate } from '../domain/billingRules.js';

const SUB_STATUS = ['trial', 'active', 'expired', 'cancelled'];
const INV_STATUS = ['issued', 'paid', 'overdue', 'void'];
const PAY_METHODS = ['transfer', 'promptpay', 'card', 'cash', 'other'];

export function createBillingService({ billing, projects, access, audit, settings, qr }) {
  /**
   * QR พร้อมเพย์สำหรับชำระใบนี้ (ล็อกยอดเงินไว้) — ใช้รหัสพร้อมเพย์ในตั้งค่าบริษัท
   * ยังไม่ได้ตั้ง → ใช้เลขผู้เสียภาษีของบริษัท หรือรหัสตัวอย่าง และติดป้าย "ตัวอย่าง" (ห้ามโอนจริง)
   */
  async function payQr(company, i) {
    if (!qr || ['paid', 'void'].includes(i.status)) return null;
    const real = promptPayPayload(company.promptpay, i.total);
    const payload = real || promptPayPayload(company.taxId, i.total) || promptPayPayload('0812345678', i.total);
    if (!payload) return null;
    const id = String(real ? company.promptpay : (promptPayPayload(company.taxId, 1) ? company.taxId : '0812345678')).replace(/\D/g, '');
    return { image: await qr.toDataUrl(payload), sample: !real, account: id.length === 10 ? `xxx-xxx-${id.slice(-4)}` : `x-xxxx-xxxxx-${id.slice(-3, -1)}-${id.slice(-1)}`, amount: Number(i.total) };
  }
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
    async subscription(user, houseId) {
      await access.requireAccess(user, houseId);
      const s = await billing.getSubscription(houseId);
      return s ? { ...s, next_bill: s.status === 'active' && Number(s.price_month) > 0 ? nextBillDate(s.started_at) : null } : s;
    },
    async setSubscription(user, houseId, { package_id, status = 'active', days = 30, started_at = null } = {}) {
      await access.requireManagerOfHouse(user, houseId);
      if (!(await billing.findPackage(package_id))) throw invalid('package not found');
      if (!SUB_STATUS.includes(status)) throw invalid('bad status');
      // วันเริ่มใช้ (YYYY-MM-DD เวลาไทย) = วันตัดรอบบิลทุกเดือน · ย้อนหลังได้ไม่เกิน 1 ปี ล่วงหน้าไม่เกิน 1 ปี
      let startedAt = null;
      if (started_at) {
        if (!/^d{4}-d{2}-d{2}$/.test(String(started_at))) throw invalid('รูปแบบวันเริ่มใช้ YYYY-MM-DD');
        startedAt = new Date(`${started_at}T00:00:00+07:00`);
        if (Number.isNaN(startedAt.getTime()) || Math.abs(startedAt - Date.now()) > 366 * 864e5) throw invalid('วันเริ่มใช้ต้องอยู่ภายใน 1 ปี');
      }
      const s = await billing.setSubscription({ houseId, packageId: package_id, status, startedAt, expiresAt: new Date(Date.now() + Math.min(Number(days) || 30, 3650) * 864e5) });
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
    /**
     * ออกใบแจ้งหนี้ให้บ้านหลังเดียว (แอดมิน) จากหน้ารายละเอียดบ้าน
     * - kind 'package' = ค่าแพ็กเกจรายเดือนตามแพ็กเกจปัจจุบัน (งวดละ 1 ใบ)
     * - kind 'service' = ค่าบริการอื่น เช่น ค่าติดตั้ง ค่าอุปกรณ์ ค่าซ่อม (ระบุรายการ+ยอดเอง ออกได้หลายใบ)
     * - paid=true = รับเงินแล้ว พิมพ์เป็นใบเสร็จได้ทันที
     */
    async createOne(user, houseId, b = {}) {
      access.requireAdmin(user);
      if (await billing.adminOwned(houseId)) throw invalid('บ้านนี้เป็นของบัญชีแอดมิน (ให้พนักงานใช้) ไม่มีค่าใช้จ่าย');
      const kind = b.kind === 'service' ? 'service' : 'package';
      const p = b.period || periodOf();
      if (!isValidPeriod(p)) throw invalid('รูปแบบงวด YYYY-MM');
      const inv = await settings.get('invoice');
      let packageName; let amount; let description = null;
      if (kind === 'package') {
        const sub = await billing.getSubscription(houseId);
        if (!sub) throw invalid('บ้านนี้ยังไม่มีแพ็กเกจ — ตั้งแพ็กเกจก่อน');
        const pkg = await billing.findPackage(sub.package_id);
        if (!pkg || !(Number(pkg.price_month) > 0)) throw invalid('แพ็กเกจของบ้านนี้ไม่มีค่าบริการรายเดือน');
        const dup = await billing.findPackageInvoice(houseId, p);
        if (dup) throw invalid(`งวดนี้ออกใบแจ้งหนี้ค่าแพ็กเกจแล้ว (${dup.no})`);
        packageName = pkg.name; amount = Number(pkg.price_month);
      } else {
        description = String(b.description || '').trim().slice(0, 200);
        if (!description) throw invalid('ระบุรายการ');
        amount = Math.round(Number(b.amount) * 100) / 100;
        if (!(amount > 0) || amount > 10_000_000) throw invalid('ยอดเงินไม่ถูกต้อง');
        packageName = 'ค่าบริการอื่น';
      }
      const price = b.vat === false ? { amount, vat: 0, total: amount } : priceWithVat(amount, inv.vatPct);
      const paid = b.paid === true;
      if (paid && !PAY_METHODS.includes(b.pay_method)) throw invalid('ระบุวิธีชำระเงิน');
      const days = Math.min(Math.max(Number(b.due_days) || 15, 1), 120);
      const dueDate = kind === 'package' && !b.due_days ? dueDateOf(p, inv.dueDay) : new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
      const row = await billing.createInvoice({ no: invoiceNo(p, await billing.nextInvoiceSeq(p)), houseId, packageName, period: p, ...price, dueDate,
        status: paid ? 'paid' : 'issued', paidAt: paid ? new Date() : null, payMethod: paid ? b.pay_method : null,
        payRef: paid ? String(b.pay_ref || '').slice(0, 80) || null : null, note: b.note ? String(b.note).slice(0, 300) : null, kind, description });
      if (!row) throw invalid('งวดนี้ออกใบแจ้งหนี้ค่าแพ็กเกจแล้ว');
      await audit.log(user.id, `invoice.create.${kind}`, row.id);
      return row;
    },
    /**
     * ออกบิลค่าแพ็กเกจอัตโนมัติ (รันทุกชั่วโมง): บ้านที่ถึงวันตัดรอบของเดือนนี้ (ตรงกับวันที่เริ่มใช้แพ็กเกจ)
     * และยังไม่มีบิลงวดนี้ → ออกใบแจ้งหนี้ ครบกำหนดชำระ 15 วันหลังวันออกบิล แล้วต่ออายุแพ็กเกจถึงรอบถัดไป
     * ใบใหม่จะขึ้นในหน้าใบแจ้งหนี้ของแอดมิน และเจ้าของบ้านได้รับแจ้ง (งาน invoice-notify)
     */
    async runCycle(now = new Date()) {
      const inv = await settings.get('invoice');
      const created = [];
      for (const s of await billing.cycleSubscriptions()) {
        const c = billingCycle(s.started_at, now);
        if (!c || await billing.findPackageInvoice(s.house_id, c.period)) continue;
        const due = new Date(new Date(`${c.billDate}T00:00:00+07:00`).getTime() + 15 * 864e5 + 7 * 3600e3).toISOString().slice(0, 10);
        const row = await billing.createInvoice({ no: invoiceNo(c.period, await billing.nextInvoiceSeq(c.period)), houseId: s.house_id,
          packageName: s.package_name, period: c.period, ...priceWithVat(s.price_month, inv.vatPct), dueDate: due, kind: 'package' });
        if (!row) continue;
        await billing.extendSubscription(s.house_id, new Date(`${c.nextDate}T23:59:59+07:00`));
        await audit.log(null, 'invoice.cycle', `${row.no}:${s.house_id}`);
        created.push(row.no);
      }
      return created;
    },
    /** เมนู "ใบแจ้งหนี้" ของเจ้าของบ้าน: ทุกใบของทุกบ้านที่เป็นเจ้าของ */
    myInvoices: (user) => billing.ownerInvoices(user.id),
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
      const company = await settings.get('company');
      return { ...i, company, owner: await projects.houseOwner(i.house_id), pay_qr: await payQr(company, i) };
    },
    async houseInvoices(user, houseId) {
      await access.requireOwnerOrManager(user, houseId);
      return (await billing.searchInvoices({ houseId, size: 24 })).items;
    },
    markOverdue: () => billing.markOverdue(),
  };
}
