import test from 'node:test';
import assert from 'node:assert/strict';
import { createDwellTracker } from './dwell.js';

const inZone = () => true;
const person = (id = 1) => [{ trackId: id, label: 'person', bbox: [0, 0, 1, 1] }];
const run = (tr, fromS, toS, step = 10, dets = person(), zone = inZone) => {
  const alerts = [];
  for (let s = fromS; s <= toS; s += step) alerts.push(...tr.update(s * 1000, dets, zone));
  return alerts;
};

test('แจ้งเตือนเมื่อยืนครบ 3 นาที และไม่แจ้งก่อนหน้า', () => {
  const tr = createDwellTracker();
  assert.equal(run(tr, 0, 170).length, 0);
  assert.equal(run(tr, 180, 180).length, 1);
});

test('ไม่แจ้งซ้ำภายในช่วง cooldown', () => {
  const tr = createDwellTracker();
  assert.equal(run(tr, 0, 600).length, 1);
});

test('ออกจากโซนสั้นๆ (ไม่เกิน 10 วินาที) ยังนับต่อ', () => {
  const tr = createDwellTracker();
  run(tr, 0, 100);
  assert.equal(tr.update(105_000, person(), () => false).length, 0); // ออกนอกโซน 5 วิ
  assert.equal(run(tr, 110, 180).length, 1);
});

test('ออกจากโซนนานเกิน 10 วินาที เริ่มนับใหม่', () => {
  const tr = createDwellTracker();
  run(tr, 0, 150);
  tr.update(170_000, person(), () => false);
  assert.equal(run(tr, 200, 340).length, 0); // นับใหม่จาก 200 → ถึง 380 จึงแจ้ง
  assert.equal(run(tr, 350, 380).length, 1);
});

test('ไม่นับสิ่งที่ไม่ใช่คน และคนนอกโซน', () => {
  const tr = createDwellTracker();
  assert.equal(run(tr, 0, 400, 10, [{ trackId: 2, label: 'dog', bbox: [] }]).length, 0);
  assert.equal(run(tr, 0, 400, 10, person(3), () => false).length, 0);
});
