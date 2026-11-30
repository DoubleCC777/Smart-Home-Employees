import test from 'node:test';
import assert from 'node:assert/strict';
import { billNormal, billTou, DEFAULT_TARIFF, isPeak } from './tariff.js';
import { forecastMonth, summarize } from './energy.js';
import { channelsFor, inQuietHours } from './notifyPolicy.js';
import { distanceM } from './geo.js';
import { render } from './eventTypes.js';

const t0 = { ...DEFAULT_TARIFF, ft: 0, vatPct: 0 };

test('อัตราก้าวหน้า 1.1.1: 100 หน่วย', () => {
  // 15*2.3488 + 10*2.9882 + 10*3.2405 + 65*3.6237 = 35.232+29.882+32.405+235.5405
  const b = billNormal(100, t0);
  assert.equal(b.scheme, '1.1.1');
  assert.equal(b.energy, 333.06);
  assert.equal(b.total, 341.25);
});

test('อัตราก้าวหน้า 1.1.2: 500 หน่วย พร้อม Ft และ VAT', () => {
  const b = billNormal(500, { ...DEFAULT_TARIFF, ft: 0.2, vatPct: 7 });
  const energy = 150 * 3.2484 + 250 * 4.2218 + 100 * 4.4217;
  assert.equal(b.energy, Math.round(energy * 100) / 100);
  assert.equal(b.total, Math.round((energy + 24.62 + 100) * 1.07 * 100) / 100);
});

test('TOU คิด Peak/Off-Peak แยกกัน', () => {
  const b = billTou(100, 200, t0);
  assert.equal(b.energy, Math.round((100 * 5.7982 + 200 * 2.6369) * 100) / 100);
});

test('ช่วง Peak: จันทร์ 10:00 ใช่ · เสาร์ 10:00 ไม่ใช่ · จันทร์ 23:00 ไม่ใช่', () => {
  assert.equal(isPeak(new Date('2026-11-23T03:00:00Z')), true);  // จันทร์ 10:00 น. เวลาไทย
  assert.equal(isPeak(new Date('2026-11-28T03:00:00Z')), false); // เสาร์
  assert.equal(isPeak(new Date('2026-11-23T16:00:00Z')), false); // จันทร์ 23:00
});

test('สรุปโซลาร์: ใช้เอง/ซื้อ/ขายคืน', () => {
  const s = summarize([{ at: '2026-11-23T05:00:00Z', load: 1, solar: 3 }, { at: '2026-11-23T14:00:00Z', load: 2, solar: 0 }]);
  assert.equal(s.self, 1); assert.equal(s.export, 2); assert.equal(s.grid, 2); assert.equal(s.selfUsePct, 33);
});

test('พยากรณ์ทั้งเดือนขยายตามจำนวนวัน และโซลาร์ช่วยประหยัด', () => {
  const hours = Array.from({ length: 24 * 10 }, (_, i) => ({ at: new Date(Date.UTC(2026, 10, 1) + i * 36e5).toISOString(), load: 1, solar: i % 24 >= 3 && i % 24 <= 9 ? 1.5 : 0 }));
  const f = forecastMonth(hours, { daysElapsed: 10, daysInMonth: 30, tariff: DEFAULT_TARIFF });
  assert.equal(f.projectedLoad, 720);
  assert.ok(f.solarSaving > 0);
});

test('นโยบายแจ้งเตือน: ปิดชนิด / โหมดบ้าน / ห้ามรบกวน', () => {
  assert.deepEqual(channelsFor({ type: 'person', mode: 'home', prefs: {} }), []);
  assert.deepEqual(channelsFor({ type: 'person', mode: 'away', prefs: {} }), ['inapp', 'push', 'line']);
  assert.deepEqual(channelsFor({ type: 'person_dwell', mode: 'home', prefs: { event_types: ['person_dwell'] } }), []);
  const night = new Date('2026-11-23T16:30:00Z'); // 23:30 น.
  const quiet = { quiet_from: '22:00', quiet_to: '07:00' };
  assert.equal(inQuietHours(quiet, night), true);
  assert.deepEqual(channelsFor({ type: 'parcel', mode: 'home', prefs: quiet, at: night }), ['inapp']);
  assert.deepEqual(channelsFor({ type: 'person_dwell', mode: 'off', prefs: quiet, at: night }), ['inapp', 'push', 'line']);
});

test('ระยะทางและเทมเพลต', () => {
  assert.ok(Math.abs(distanceM({ lat: 13.7563, lng: 100.5018 }, { lat: 13.7573, lng: 100.5018 }) - 111) <= 1);
  assert.equal(render('บ้าน {house} {x}', { house: 'A1' }), 'บ้าน A1 ');
});
