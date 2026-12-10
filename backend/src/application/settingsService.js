import { invalid } from '../domain/errors.js';
import { DEFAULT_TARIFF, mergeTariff } from '../domain/tariff.js';

// ตั้งค่าระบบที่แอดมินแก้ได้จากหน้าเว็บ (เก็บใน Postgres ตาราง settings) — ค่าลับแสดงแบบปิดบัง
const SECRET = { line: ['channelSecret', 'channelToken'], push: ['privateKey'], email: ['pass'] };
const INTERNAL = { report: ['lastPeriod'] }; // ระบบเขียนเอง แอดมินแก้ผ่านหน้าเว็บไม่ได้
const mask = (v) => (v ? `••••${String(v).slice(-4)}` : '');
const DEFAULTS = {
  company: { name: 'บริษัท สมาร์ทโฮม ทรีอินวัน จำกัด', taxId: '', address: '', phone: '', email: '', bank: '', promptpay: '' },
  invoice: { dueDay: 15, vatPct: 7, prefix: 'INV', autoSend: true, remindDays: 3, repeatDays: 7 },
  email: { enabled: false, host: '', port: 587, secure: false, user: '', pass: '', from: '' },
  report: { enabled: false, recipients: '', day: 1, lastPeriod: '' },
  app: { publicUrl: '', demoMode: false },
  line: { enabled: false, channelToken: '', channelSecret: '', basicId: '' },
  push: { enabled: true, subject: 'mailto:admin@smarthome.local', publicKey: '', privateKey: '' },
};

export function createSettingsService({ settings, access, audit, webPush, config }) {
  const cache = new Map();
  async function get(section) {
    if (section === 'tariff') return mergeTariff(await settings.get('tariff'));
    if (!cache.has(section)) cache.set(section, { ...DEFAULTS[section], ...((await settings.get(section)) || {}) });
    return cache.get(section);
  }
  async function set(section, value) { await settings.set(section, value); cache.delete(section); }
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  return {
    get,
    /** ค่าที่ระบบเขียนเอง (เช่น งวดล่าสุดที่ส่งรายงานแล้ว) */
    async setInternal(section, patch) { await set(section, { ...(await get(section)), ...patch }); },
    /** สร้างคีย์ VAPID ครั้งแรกอัตโนมัติ */
    async ensureVapid() {
      const p = await get('push');
      if (!p.publicKey || !p.privateKey) {
        const k = webPush.generateKeys();
        await set('push', { ...p, publicKey: k.publicKey, privateKey: k.privateKey });
        console.log('[push] สร้างคีย์ VAPID ใหม่');
      }
    },
    async publicUrl() { return (await get('app')).publicUrl || config.publicUrl || `http://localhost:${config.port}`; },
    async all(user) {
      access.requireAdmin(user);
      const out = {};
      for (const s of Object.keys(DEFAULTS)) {
        const v = { ...(await get(s)) };
        for (const k of SECRET[s] || []) v[k] = mask(v[k]);
        out[s] = v;
      }
      out.tariff = await get('tariff');
      out.tariffDefault = DEFAULT_TARIFF;
      return out;
    },
    async update(user, section, body = {}) {
      access.requireAdmin(user);
      if (section === 'tariff') {
        const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
        const t = { ft: num(body.ft, DEFAULT_TARIFF.ft), vatPct: num(body.vatPct, 7), buybackRate: num(body.buybackRate, DEFAULT_TARIFF.buybackRate),
          tou: { ...DEFAULT_TARIFF.tou, peak: num(body.tou?.peak, DEFAULT_TARIFF.tou.peak), offPeak: num(body.tou?.offPeak, DEFAULT_TARIFF.tou.offPeak) } };
        if (t.ft < -2 || t.ft > 5 || t.vatPct < 0 || t.vatPct > 30) throw invalid('ค่าไม่สมเหตุสมผล');
        await set('tariff', t);
      } else if (DEFAULTS[section]) {
        const cur = await get(section);
        const next = { ...cur };
        for (const k of Object.keys(DEFAULTS[section])) {
          if (body[k] === undefined || (INTERNAL[section] || []).includes(k)) continue;
          if ((SECRET[section] || []).includes(k) && String(body[k]).startsWith('••••')) continue; // ไม่ได้แก้ค่าลับ
          next[k] = typeof DEFAULTS[section][k] === 'number' ? Number(body[k]) : typeof DEFAULTS[section][k] === 'boolean' ? !!body[k] : String(body[k]).trim();
        }
        if (section === 'invoice' && (next.dueDay < 1 || next.dueDay > 28)) throw invalid('วันครบกำหนดต้องอยู่ระหว่าง 1–28');
        if (section === 'invoice' && (next.remindDays < 1 || next.remindDays > 30 || next.repeatDays < 1 || next.repeatDays > 60)) throw invalid('จำนวนวันแจ้งเตือนไม่สมเหตุสมผล');
        if (section === 'email' && (next.port < 1 || next.port > 65535)) throw invalid('พอร์ต SMTP ไม่ถูกต้อง');
        if (section === 'email' && next.from && !EMAIL.test(next.from.replace(/^.*<(.+)>$/, '$1'))) throw invalid('อีเมลผู้ส่งไม่ถูกต้อง');
        if (section === 'report') {
          if (next.day < 1 || next.day > 28) throw invalid('วันที่ส่งรายงานต้องอยู่ระหว่าง 1–28');
          const bad = String(next.recipients).split(/[,;\s]+/).filter(Boolean).find((x) => !EMAIL.test(x));
          if (bad) throw invalid(`อีเมลผู้รับไม่ถูกต้อง: ${bad}`);
        }
        if (section === 'app') next.publicUrl = next.publicUrl.replace(/\/$/, '');
        await set(section, next);
      } else throw invalid('unknown section');
      await audit.log(user.id, `settings.${section}`, null);
      return this.all(user);
    },
    async regenerateVapid(user) {
      access.requireAdmin(user);
      const k = webPush.generateKeys();
      await set('push', { ...(await get('push')), publicKey: k.publicKey, privateKey: k.privateKey });
      await audit.log(user.id, 'settings.push.regenerate', null);
      return this.all(user);
    },
  };
}
