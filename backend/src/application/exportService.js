import { invalid, notFound, forbidden } from '../domain/errors.js';

const MAX_MONTHS = 3;
const MAX_DAYS = MAX_MONTHS * 30; // ประมาณ 90 วัน

function parseDate(v) {
  if (!v) return null;
  const d = new Date(v);
  if (isNaN(d.getTime())) return null;
  return d;
}

function rangeCheck(from, to) {
  const f = parseDate(from);
  const t = parseDate(to);
  if (!f || !t) throw invalid('ระบุวันที่ไม่ถูกต้อง');
  if (t < f) throw invalid('วันที่สิ้นสุดต้องมากกว่าหรือเท่ากับวันที่เริ่มต้น');
  const days = Math.ceil((t - f) / (1000 * 60 * 60 * 24));
  if (days > MAX_DAYS) throw invalid(`ส่งออกข้อมูลได้สูงสุด ${MAX_MONTHS} เดือน (ประมาณ ${MAX_DAYS} วัน)`);
  return { from: f, to: t, days };
}

function rowsToCsv(rows) {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const esc = (v) => {
    const s = String(v === null || v === undefined ? '' : v);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  return [headers.map(esc).join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))].join('\n');
}

export function createExportService({ events, energy, billing, access, config }) {
  return {
    /** ส่งออกเหตุการณ์เป็น CSV */
    async events(user, houseId, { from, to } = {}) {
      await access.requireMember(user, houseId);
      const { from: f, to: t } = rangeCheck(from, to);
      const rows = await events.list(houseId, {
        from: f.toISOString(),
        to: t.toISOString(),
        limit: 10000,
      });
      return {
        filename: `events_${houseId}_${f.toISOString().slice(0, 10)}_${t.toISOString().slice(0, 10)}.csv`,
        content: rowsToCsv(rows.items.map((e) => ({
          id: e._id,
          type: e.type,
          label: e.label,
          category: e.category,
          severity: e.severity,
          camera: e.camera || '',
          device_id: e.deviceId || '',
          at: new Date(e.at).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }),
          ack_at: e.ackAt ? new Date(e.ackAt).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }) : '',
          data: JSON.stringify(e.data || {}),
        }))),
      };
    },

    /** ส่งออกพลังงานเป็น CSV */
    async energy(user, houseId, { from, to } = {}) {
      await access.requireMember(user, houseId);
      const { from: f, to: t } = rangeCheck(from, to);
      const fromKey = f.toISOString().slice(0, 10);
      const toKey = t.toISOString().slice(0, 10);
      const rows = await energy.daily(houseId, fromKey, toKey);
      return {
        filename: `energy_${houseId}_${fromKey}_${toKey}.csv`,
        content: rowsToCsv(rows.map((r) => ({
          date: r.date,
          load_kwh: r.load,
          solar_kwh: r.solar,
        }))),
      };
    },

    /** ส่งออกใบแจ้งหนี้เป็น CSV (แอดมิน/นิติบุคคลเท่านั้น) */
    async invoices(user, { from, to, houseId } = {}) {
      const isAdminOrDev = ['admin', 'developer'].includes(user.platform_role);
      if (!isAdminOrDev) throw forbidden('เฉพาะแอดมินหรือนิติบุคคลเท่านั้น');
      const { from: f, to: t } = rangeCheck(from, to);
      // ใช้ repo ตรง ๆ ผ่าน billing.searchInvoices แล้วกรองวันที่
      // billing repository searchInvoices รองรับ period, houseId, projectId แต่ไม่รองรับ from/to โดยตรง
      // ดึงทั้งหมดแล้วกรองใน JS (ข้อมูลไม่เยอะมาก)
      // ใช้ repository billing ตรง ๆ
      throw invalid('ใช้ endpoint /api/export/invoices?period=YYYY-MM แทน');
    },
  };
}