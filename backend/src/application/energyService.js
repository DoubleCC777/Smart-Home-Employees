import { invalid } from '../domain/errors.js';
import { forecastMonth, summarize, abnormalUsage, simulateHour, splitHour, round1, round2 } from '../domain/energy.js';
import { billNormal, billTou } from '../domain/tariff.js';
import { dayKey, addDays, dayStart } from '../infrastructure/shared/time.js';

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const daysIn = (month) => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const prevMonth = (month) => { const [y, m] = month.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };

export function createEnergyService({ energy, events, projects, access, settings, notifications }) {
  async function monthReport(houseId, month, tariff, tariffType) {
    const today = dayKey(new Date());
    const first = `${month}-01`;
    const last = `${month}-${String(daysIn(month)).padStart(2, '0')}`;
    const end = last < today ? last : today;
    const hours = await energy.hours(houseId, first, end);
    const isCurrent = today >= first && today <= last;
    const daysElapsed = isCurrent ? Math.max((Date.now() - dayStart(first)) / 864e5, 0.5) : daysIn(month);
    const f = forecastMonth(hours, { daysElapsed, daysInMonth: daysIn(month), tariff });
    return { month, isCurrent, daysElapsed: round1(daysElapsed), daysInMonth: daysIn(month), ...f, actual: tariffType === 'tou' ? f.tou : f.normal };
  }

  return {
    /** บันทึกค่าจากมิเตอร์/อินเวอร์เตอร์ (หน่วย kWh ที่ใช้ในช่วงนั้น) + ตรวจการใช้ไฟผิดปกติ */
    async addReading(user, houseId, { loadKwh, solarKwh = 0, at } = {}) {
      await access.requireAccess(user, houseId);
      const l = Number(loadKwh); const s = Number(solarKwh);
      if (!Number.isFinite(l) || !Number.isFinite(s) || l < 0 || s < 0 || l > 100 || s > 100) throw invalid('loadKwh/solarKwh ต้องเป็นตัวเลข 0–100');
      const when = at ? new Date(at) : new Date();
      if (Number.isNaN(when.getTime()) || when > new Date(Date.now() + 6e4)) throw invalid('เวลาไม่ถูกต้อง');
      const r = await energy.addReading({ houseId, at: when, loadKwh: l, solarKwh: s });
      // ใช้ไฟสูงผิดปกติ: เตือนวันละครั้ง
      const today = dayKey(when);
      const days = await energy.daily(houseId, addDays(today, -14), today);
      const t = days.find((d) => d.date === today);
      const ab = t && abnormalUsage(t.load, days.filter((d) => d.date !== today).map((d) => d.load));
      if (ab) {
        const sent = await events.list(houseId, { types: ['energy_high'], from: dayStart(today), limit: 1 });
        if (!sent.length) {
          const ev = await events.add({ houseId, type: 'energy_high', severity: 'warning', data: { kwh: round1(t.load), pct: ab.pct } });
          await notifications.dispatch(ev);
        }
      }
      return r;
    },

    /** สร้างข้อมูลตัวอย่างย้อนหลัง 120 วัน (บ้านที่ยังไม่มีมิเตอร์จริง) */
    async demo(user, houseId) {
      await access.requireOwnerOrManager(user, houseId);
      const h = await projects.houseInfo(houseId);
      const docs = buildDemoDays(houseId, { solarKwp: Number(h?.solar_kwp) || 5, days: 120 });
      await energy.putDays(docs);
      return { inserted: docs.length };
    },

    /** ภาพรวมพลังงานสำหรับหน้าแดชบอร์ด/หน้าพลังงานของบ้าน */
    async overview(user, houseId, { month, day, range = 30 } = {}) {
      await access.requireAccess(user, houseId);
      const house = await projects.houseInfo(houseId);
      const tariff = await settings.get('tariff');
      const today = dayKey(new Date());
      const m = MONTH_RE.test(month || '') ? month : today.slice(0, 7);
      const d = /^\d{4}-\d{2}-\d{2}$/.test(day || '') ? day : today;
      const n = Math.min(Math.max(Number(range) || 30, 7), 365);

      const [cur, prev, rangeHours, dayHours] = await Promise.all([
        monthReport(houseId, m, tariff, house.tariff),
        monthReport(houseId, prevMonth(m), tariff, house.tariff),
        energy.hours(houseId, addDays(today, -(n - 1)), today),
        energy.hours(houseId, d, d),
      ]);
      // แยกรายวันจากข้อมูลรายชั่วโมง: ไฟที่ซื้อ/ใช้จากโซลาร์/ขายคืน ต้องคิดทีละชั่วโมง (กลางวันผลิตเกิน กลางคืนต้องซื้อ)
      const byDay = new Map();
      for (const h of rangeHours) {
        const k = dayKey(h.at); const x = splitHour(h);
        const v = byDay.get(k) || { date: k, load: 0, solar: 0, net: 0, self: 0, export: 0 };
        v.load += h.load; v.solar += h.solar; v.net += x.grid; v.self += x.self; v.export += x.export;
        byDay.set(k, v);
      }
      const daily = [...byDay.values()].map((v) => ({ date: v.date, load: round1(v.load), solar: round1(v.solar), net: round1(v.net), self: round1(v.self), export: round1(v.export) }));
      const dailyRows = daily;
      const hourly = Array.from({ length: 24 }, (_, hr) => {
        const x = dayHours.find((v) => new Date(v.at).getTime() === dayStart(d).getTime() + hr * 36e5);
        return { hour: hr, load: round2(x?.load || 0), solar: round2(x?.solar || 0) };
      });
      const months = [];
      for (let i = 5, mm = m; i >= 0; i--) { months.unshift(mm); mm = prevMonth(mm); }
      const monthly = [];
      for (const mm of months) {
        const rows = await energy.daily(houseId, `${mm}-01`, `${mm}-31`);
        const load = rows.reduce((a, r) => a + r.load, 0); const solar = rows.reduce((a, r) => a + r.solar, 0);
        monthly.push({ month: mm, load: round1(load), solar: round1(solar), days: rows.length });
      }
      return {
        hasData: dailyRows.length > 0,
        house: { tariff: house.tariff, solarKwp: Number(house.solar_kwp) || 0 },
        tariff: { ft: tariff.ft, vatPct: tariff.vatPct, buybackRate: tariff.buybackRate },
        today: { date: today, ...summarize(dayHours.length && d === today ? dayHours : await energy.hours(houseId, today, today)) },
        day: { date: d, hourly, summary: summarize(dayHours) },
        month: cur,
        prevMonth: { month: prev.month, units: prev.monthToDate.grid, load: prev.monthToDate.load, bill: prev.actual },
        daily, monthly,
      };
    },

    /** เครื่องคิดเลขค่าไฟ: เทียบอัตราปกติกับ TOU */
    async calculate({ units, peak, offPeak } = {}, tariffOverride) {
      const tariff = tariffOverride || await settings.get('tariff');
      const u = Number(units) || 0;
      return { normal: billNormal(u, tariff), tou: billTou(Number(peak) || u * 0.45, Number(offPeak) || u * 0.55, tariff) };
    },
  };
}

/** ข้อมูลพลังงานจำลองรายชั่วโมง (ใช้ร่วมกับข้อมูลเดโม) */
export function buildDemoDays(houseId, { solarKwp = 5, days = 120, rnd = Math.random, profile = {} } = {}) {
  const today = dayKey(new Date());
  const nowHour = new Date(Date.now() + 7 * 3600e3).getUTCHours();
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    const h = {}; let load = 0; let solar = 0;
    for (let hr = 0; hr < 24; hr++) {
      if (i === 0 && hr >= nowHour) break; // ชั่วโมงปัจจุบันยังไม่ครบ
      const v = simulateHour(new Date(dayStart(date).getTime() + hr * 36e5), { solarKwp, rnd, ...profile });
      h[hr] = { l: v.load, s: v.solar }; load += v.load; solar += v.solar;
    }
    out.push({ houseId, date, h, load: round2(load), solar: round2(solar) });
  }
  return out;
}
