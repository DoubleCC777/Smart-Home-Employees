import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validatePatch, describePatch } from './deviceControl.js';
import { defaultActions, SCENE_KEYS } from './scenes.js';

test('validatePatch: รับเฉพาะฟิลด์และช่วงค่าที่อุปกรณ์รองรับ', () => {
  assert.deepEqual(validatePatch('light', { on: true, brightness: 40.4, color: '#AABBCC' }), { on: true, brightness: 40, color: '#aabbcc' });
  assert.deepEqual(validatePatch('curtain', { position: 0 }), { position: 0, open: false });
  assert.throws(() => validatePatch('ac', { temp: 40 }), /16–30/);
  assert.throws(() => validatePatch('ac', { mode: 'turbo' }), /cool/);
  assert.throws(() => validatePatch('light', { temp: 25 }), /สั่ง "temp"/);
  assert.throws(() => validatePatch('camera', { on: true }), /สั่งงานไม่ได้/);
  assert.throws(() => validatePatch('plug', {}), /ไม่มีค่า/);
  assert.throws(() => validatePatch('plug', { on: 'yes' }), /true\/false/);
});

test('describePatch: ข้อความภาษาไทยสั้นๆ', () => {
  assert.equal(describePatch('ac', { on: true, temp: 25, mode: 'cool' }), 'เปิด · 25°C · โหมดเย็น');
  assert.equal(describePatch('curtain', { position: 100 }), 'เปิดม่าน');
});

test('defaultActions: ฉากเริ่มต้นสร้างจากอุปกรณ์ในบ้าน', () => {
  const rooms = new Map([['r1', { kind: 'bedroom', name: 'ห้องนอน' }], ['r2', { kind: 'living', name: 'ห้องนั่งเล่น' }]]);
  const devs = [
    { id: 'a1', kind: 'ac', room_id: 'r1' }, { id: 'a2', kind: 'ac', room_id: 'r2' },
    { id: 'l1', kind: 'light', room_id: 'r2' }, { id: 'c1', kind: 'curtain', room_id: 'r1' },
  ];
  const night = defaultActions('good_night', devs, rooms);
  assert.deepEqual(night.find((a) => a.device_id === 'a1').patch, { on: true, temp: 26, mode: 'cool', fan: 'low' });
  assert.deepEqual(night.find((a) => a.device_id === 'a2').patch, { on: false });
  assert.deepEqual(night.find((a) => a.device_id === 'c1').patch, { position: 0 });
  for (const k of SCENE_KEYS) for (const a of defaultActions(k, devs, rooms)) assert.ok(a.device_id && a.patch);
});

test('ชนิดอุปกรณ์ใหม่: กลอน พัดลม ทีวี หุ่นยนต์ดูดฝุ่น + ยืนยันผล', async () => {
  const { patchSatisfied } = await import('./deviceControl.js');
  assert.deepEqual(validatePatch('lock', { locked: true }), { locked: true });
  assert.deepEqual(validatePatch('fan', { on: true, speed: 55 }), { on: true, speed: 55 });
  assert.deepEqual(validatePatch('vacuum', { action: 'dock' }), { action: 'dock' });
  assert.throws(() => validatePatch('motion', { on: true }), /สั่งงานไม่ได้/);
  assert.ok(patchSatisfied({ on: true, brightness: 50 }, { on: true, brightness: 51 }));
  assert.ok(!patchSatisfied({ on: true }, { on: false }));
  assert.ok(patchSatisfied({ position: 0, open: false }, { position: 0 }));
});
