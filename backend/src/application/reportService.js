import { invalid } from '../domain/errors.js';
import { renderMonthlyReport } from '../domain/report.js';

const isPeriod = (p) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(p || ''));
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** เวลาตามเขตไทย (UTC+7) แยกเป็นส่วนๆ */
export function bangkokParts(d = new Date()) {
  const t = new Date(d.getTime() + 7 * 3600e3);
  return { year: t.getUTCFullYear(), month: t.getUTCMonth() + 1, day: t.getUTCDate(), hour: t.getUTCHours() };
}
export const prevPeriod = (d = new Date()) => { const { year, month } = bangkokParts(d); const y = month === 1 ? year - 1 : year; const m = month === 1 ? 12 : month - 1; return `${y}-${String(m).padStart(2, '0')}`; };

/** รายงานประจำเดือนถึงแอดมิน (รายได้ ค้างชำระ อุปกรณ์ออฟไลน์) — ข้อมูลรวม ไม่มีเนื้อหาส่วนตัวของลูกบ้าน */
export function createReportService({ ops, email, settings, access, audit }) {
  const recipientsOf = (cfg) => String(cfg.recipients || '').split(/[,;\s]+/).map((s) => s.trim()).filter((s) => EMAIL.test(s));

  async function build(period) {
    const r = await ops.reports.monthly(period);
    const company = (await settings.get('company')).name;
    return { data: r, ...renderMonthlyReport(r, company) };
  }

  async function sendReport(period, to) {
    const rep = await build(period);
    return { ...(await email.send({ to: to.join(', '), subject: rep.subject, text: rep.text, html: rep.html })), recipients: to.length };
  }

  return {
    async preview(user, { period } = {}) {
      access.requireAdmin(user);
      const p = period || prevPeriod();
      if (!isPeriod(p)) throw invalid('รูปแบบงวด YYYY-MM');
      const rep = await build(p);
      return { period: p, subject: rep.subject, text: rep.text, html: rep.html, data: rep.data };
    },
    async sendNow(user, { period } = {}) {
      access.requireAdmin(user);
      const p = period || prevPeriod();
      if (!isPeriod(p)) throw invalid('รูปแบบงวด YYYY-MM');
      const to = recipientsOf(await settings.get('report'));
      if (!to.length) throw invalid('ยังไม่ได้ใส่อีเมลผู้รับรายงานในหน้าตั้งค่า');
      const r = await sendReport(p, to);
      await audit.log(user.id, 'report.send', `${p}:${r.ok ? 'ok' : 'fail'}`);
      return { period: p, ...r };
    },
    /** งานตามรอบ: ถึงวันที่ตั้งไว้ (เวลา 08:00 ขึ้นไป) แล้วยังไม่เคยส่งงวดก่อนหน้า -> ส่ง (ถ้าเซิร์ฟเวอร์ปิดไปก็ส่งชดเชยภายหลัง) */
    async runScheduled(now = new Date()) {
      const cfg = await settings.get('report');
      if (!cfg.enabled) return null;
      const to = recipientsOf(cfg);
      const bk = bangkokParts(now);
      const period = prevPeriod(now);
      if (!to.length || bk.hour < 8 || bk.day < Math.min(Math.max(Number(cfg.day) || 1, 1), 28) || cfg.lastPeriod === period) return null;
      const r = await sendReport(period, to);
      if (r.ok) await settings.setInternal('report', { lastPeriod: period });
      await audit.log(null, 'report.auto', `${period}:${r.ok ? 'ok' : r.error}`);
      return { period, ...r };
    },
  };
}
