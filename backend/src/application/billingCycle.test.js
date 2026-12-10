import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBillingService } from './billingService.js';

// ออกบิลอัตโนมัติตามวันเริ่มใช้แพ็กเกจ: ถึงวัน → ออก 1 ใบ/งวด · ยังไม่ถึง/ออกแล้ว → ข้าม
function setup(subs, existing = []) {
  const made = []; const extended = [];
  const billing = {
    cycleSubscriptions: async () => subs,
    findPackageInvoice: async (h, p) => existing.find((e) => e.house_id === h && e.period === p) || made.find((e) => e.houseId === h && e.period === p) || null,
    nextInvoiceSeq: async () => made.length + 1,
    createInvoice: async (f) => { made.push(f); return { ...f, id: `i${made.length}` }; },
    extendSubscription: async (h, until) => extended.push([h, until.toISOString()]),
  };
  const svc = createBillingService({ billing, projects: {}, access: {}, audit: { log: async () => {} }, settings: { get: async () => ({ vatPct: 7, dueDay: 15 }) } });
  return { svc, made, extended };
}
const th = (d) => new Date(`${d}T05:00:00Z`);

test('ถึงวันตัดรอบ → ออกบิลงวดนี้ ครบกำหนด 15 วัน และต่ออายุแพ็กเกจถึงรอบถัดไป', async () => {
  const { svc, made, extended } = setup([
    { house_id: 'A', started_at: th('2026-11-05'), package_name: 'Basic', price_month: 199 }, // ถึงวันที่ 5 แล้ว
    { house_id: 'B', started_at: th('2026-11-20'), package_name: 'Premium', price_month: 499 }, // ยังไม่ถึงวันที่ 20
    { house_id: 'C', started_at: th('2026-10-01'), package_name: 'Basic', price_month: 199 }, // ออกงวดนี้ไปแล้ว
  ], [{ house_id: 'C', period: '2026-12' }]);
  const r = await svc.runCycle(th('2026-12-10'));
  assert.equal(r.length, 1);
  assert.equal(made[0].houseId, 'A'); assert.equal(made[0].period, '2026-12'); assert.equal(made[0].kind, 'package');
  assert.equal(made[0].dueDate, '2026-12-20'); assert.equal(made[0].total, 212.93);
  assert.equal(extended[0][0], 'A'); assert.ok(extended[0][1].startsWith('2027-01-05'));
  assert.equal((await svc.runCycle(th('2026-12-11'))).length, 0); // รันซ้ำวันถัดไป ไม่ออกซ้ำ
});
