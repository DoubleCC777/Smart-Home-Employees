import { renderInvoiceMessage } from '../domain/report.js';

/**
 * ส่งใบแจ้งหนี้ให้เจ้าของบ้านอัตโนมัติ ทางอีเมล + LINE + กล่องแจ้งเตือนในแอป
 *  - ใบใหม่ที่ยังไม่เคยส่ง · ก่อนครบกำหนด N วัน (ครั้งเดียว) · เกินกำหนด (ซ้ำทุก M วัน)
 * บันทึกว่าแจ้งแล้วเมื่อส่งสำเร็จอย่างน้อย 1 ช่องทาง หรือไม่มีช่องทางให้ส่งเลย (ไม่วนซ้ำทุกชั่วโมง)
 */
export function createInvoiceNotifyService({ ops, email, notifications, docs, settings }) {
  const KIND_COL = { new: 'sent', reminder: 'reminded', overdue: 'overdue' };
  const SEVERITY = { new: 'info', reminder: 'warning', overdue: 'critical' };

  async function notifyInvoice(kind, inv, ctx) {
    const people = await ops.invoiceNotify.recipients(inv.house_id);
    const msg = renderInvoiceMessage(kind, inv, ctx);
    let attempted = 0; let ok = 0;
    for (const p of people) {
      const deliveries = [];
      if (p.email && ctx.emailReady) {
        attempted++;
        const r = await email.send({ to: p.email, subject: msg.subject, text: msg.text, html: msg.html });
        deliveries.push({ channel: 'email', ok: r.ok, ...(r.ok ? {} : { error: r.error }) });
        if (r.ok) ok++;
      }
      if (p.line_user_id && p.line_enabled) {
        attempted++;
        const r = await notifications.sendLineTo(p.line_user_id, msg.short);
        deliveries.push({ channel: 'line', ok: r.ok, ...(r.ok ? {} : { error: r.error }) });
        if (r.ok) ok++;
      }
      // กล่องแจ้งเตือนในแอปเสมอ (ไม่นับเป็นช่องทางที่ต้องสำเร็จ)
      await docs.notifications.add({ userId: p.id, houseId: inv.house_id, type: 'invoice', severity: SEVERITY[kind], title: msg.subject, body: msg.short.split('\n').slice(1).join(' · '), deliveries, at: new Date(), readAt: null });
    }
    return { attempted, ok, people: people.length };
  }

  return {
    async run() {
      const cfg = await settings.get('invoice');
      if (!cfg.autoSend) return { sent: 0, reminded: 0, overdue: 0 };
      const company = await settings.get('company');
      const base = await settings.publicUrl();
      const emailReady = await email.isReady();
      const out = { sent: 0, reminded: 0, overdue: 0 };
      const ctxFor = (inv) => ({ company: company.name, bank: company.bank, link: `${base}/invoice/${inv.id}`, emailReady });
      const batches = [
        ['new', await ops.invoiceNotify.unsent(), 'sent'],
        ['reminder', await ops.invoiceNotify.dueSoon(Math.min(Math.max(Number(cfg.remindDays) || 3, 1), 30)), 'reminded'],
        ['overdue', await ops.invoiceNotify.overdueUnnoticed(Math.min(Math.max(Number(cfg.repeatDays) || 7, 1), 60)), 'overdue'],
      ];
      for (const [kind, list, key] of batches) {
        for (const inv of list) {
          const r = await notifyInvoice(kind, inv, ctxFor(inv));
          if (r.ok > 0 || r.attempted === 0) { await ops.invoiceNotify.mark(inv.id, KIND_COL[kind]); out[key]++; }
        }
      }
      return out;
    },
  };
}
