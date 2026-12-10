import { test } from 'node:test';
import assert from 'node:assert/strict';
import { billingCycle, nextBillDate } from './billingRules.js';

// เวลาไทย = UTC+7 → เที่ยงวันไทย = 05:00Z
const th = (d) => new Date(`${d}T05:00:00Z`);

test('ออกบิลทุกวันที่ตรงกับวันเริ่มใช้แพ็กเกจ', () => {
  assert.equal(billingCycle(th('2026-12-05'), th('2026-12-04')), null); // ยังไม่ถึงวันเริ่ม
  assert.deepEqual(billingCycle(th('2026-12-05'), th('2026-12-05')), { period: '2026-12', billDate: '2026-12-05', nextDate: '2027-01-05' });
  assert.equal(billingCycle(th('2026-12-05'), th('2027-01-04')), null); // เดือนถัดไป ยังไม่ถึงวันที่ 5
  assert.equal(billingCycle(th('2026-12-05'), th('2027-01-20')).period, '2027-01'); // เลยวันมาแล้ว (เช่นเซิร์ฟเวอร์ปิดไป) ก็ยังออกให้
});

test('เริ่มวันที่ 31 → เดือนที่สั้นกว่าใช้วันสุดท้ายของเดือน', () => {
  assert.equal(billingCycle(th('2027-01-31'), th('2027-02-28')).billDate, '2027-02-28');
  assert.equal(billingCycle(th('2027-01-31'), th('2027-02-27')), null);
  assert.equal(billingCycle(th('2027-01-31'), th('2027-01-31')).nextDate, '2027-02-28');
});

test('วันออกบิลครั้งถัดไป', () => {
  assert.equal(nextBillDate(th('2026-11-20'), th('2026-12-10')), '2026-12-20');
  assert.equal(nextBillDate(th('2026-11-05'), th('2026-12-10')), '2027-01-05');
  assert.equal(nextBillDate(th('2027-03-08'), th('2026-12-10')), '2027-03-08');
});
