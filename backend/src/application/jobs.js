import { simulateHour } from '../domain/energy.js';
import { hourOf, dayKey } from '../infrastructure/shared/time.js';

/**
 * งานเบื้องหลังตามรอบเวลา
 *  - ลบรูป/วิดีโอที่หมดอายุตามแพ็กเกจ (6 ชม.)
 *  - ใบแจ้งหนี้เลยกำหนด -> ค้างชำระ (1 ชม.)
 *  - อุปกรณ์ขาดการติดต่อ -> ออฟไลน์ + แจ้งเตือนกล้องออฟไลน์ (2 นาที)
 *  - โหมดเดโม: จำลองอุปกรณ์ออนไลน์และค่าไฟรายชั่วโมงให้ข้อมูลเดินต่อเนื่อง
 */
export function createJobs({ services, repos, docs, settings, config }) {
  const timers = [];
  let lastHour = `${dayKey(new Date())}-${hourOf(new Date())}`;

  const safe = (name, fn) => async () => { try { await fn(); } catch (e) { console.warn(`[job:${name}]`, e.message); } };
  const every = (ms, name, fn, firstDelay = 15_000) => {
    const f = safe(name, fn);
    timers.push(setTimeout(f, firstDelay), setInterval(f, ms));
  };

  async function demoTick() {
    if (!(await settings.get('app')).demoMode) return false;
    await repos.devices.touchOnline();
    const now = new Date();
    const key = `${dayKey(now)}-${hourOf(now)}`;
    if (key !== lastHour) {
      lastHour = key;
      const prev = new Date(now.getTime() - 36e5);
      for (const houseId of await docs.energy.housesWithData()) {
        const h = await repos.projects.houseInfo(houseId);
        if (!h) continue;
        const v = simulateHour(prev, { solarKwp: Number(h.solar_kwp) || 0 });
        await docs.energy.addReading({ houseId, at: prev, loadKwh: v.load, solarKwh: v.solar });
      }
    }
    return true;
  }

  return {
    start() {
      every(6 * 3600e3, 'otp-purge', async () => { await services.residentAuth?.purge(); }, 60_000);
      // เว็บลูกบ้าน: คำสั่งที่อุปกรณ์ไม่ตอบ → "ไม่ได้รับการยืนยัน" · ฉากที่ตั้งเวลาไว้ (ตรวจทุก 20 วิ ให้ตรงนาที)
      every(5e3, 'resident-commands', async () => { await services.residentControl?.expireCommands(); }, 5_000);
      every(20e3, 'resident-scenes', async () => { await services.residentControl?.runScheduled(); }, 10_000);
      // ตัวเชื่อมอุปกรณ์: เปิดการเชื่อมต่อค้าง (MQTT) และอ่านสถานะ Home Assistant ทุก 30 วิ
      setTimeout(() => { services.integrations?.startAll().catch((e) => console.warn('[integrations]', e.message)); }, 3_000).unref?.();
      every(30e3, 'integrations-poll', async () => { await services.integrations?.pollAll(); }, 20_000);
      every(24 * 3600e3, 'resident-commands-purge', async () => { await services.residentControl?.purge(); }, 120_000);
      every(6 * 3600e3, 'media-purge', async () => { const n = await services.media.purgeExpired(); if (n) console.log(`[media] ลบไฟล์หมดอายุ ${n} ไฟล์`); }, 30_000);
      // ออกบิลค่าแพ็กเกจทุกเดือนตามวันที่เริ่มใช้แพ็กเกจของแต่ละบ้าน
      every(3600e3, 'invoice-cycle', async () => { const r = await services.billing.runCycle(); if (r.length) console.log(`[billing] ออกบิลตามรอบ ${r.length} ใบ: ${r.join(', ')}`); }, 20_000);
      every(3600e3, 'invoice-overdue', async () => { const r = await services.billing.markOverdue(); if (r.length) console.log(`[billing] ค้างชำระ ${r.length} ใบ`); });
      // แจ้งใบแจ้งหนี้ให้ลูกค้า (ใหม่/ใกล้ครบกำหนด/เกินกำหนด) · รายงานรายเดือนถึงแอดมิน · สำรองข้อมูลรายวัน
      every(3600e3, 'invoice-notify', async () => { const r = await services.invoiceNotify.run(); if (r.sent || r.reminded || r.overdue) console.log(`[billing] แจ้งใบแจ้งหนี้: ใหม่ ${r.sent} · ใกล้ครบ ${r.reminded} · เกินกำหนด ${r.overdue}`); }, 60_000);
      every(900e3, 'monthly-report', async () => { const r = await services.reports.runScheduled(); if (r) console.log(`[report] รายงาน ${r.period}: ${r.ok ? 'ส่งแล้ว' : r.error}`); }, 45_000);
      every(1800e3, 'backup', async () => { const r = await services.backup.runScheduled(); if (r) console.log(`[backup] สำรองข้อมูล ${r.name} (${Math.round(r.size / 1024)} KB)`); }, 90_000);
      every(120e3, 'devices', async () => {
        await demoTick();
        const n = await services.devices.checkStale(config.staleMinutes);
        if (n) console.log(`[devices] ออฟไลน์ ${n} เครื่อง`);
      }, 5_000);
      for (const t of timers) t.unref?.();
    },
    stop() { for (const t of timers) { clearTimeout(t); clearInterval(t); } },
    demoTick,
  };
}
