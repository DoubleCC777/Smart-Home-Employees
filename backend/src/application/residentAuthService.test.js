import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone, weakPin } from './residentAuthService.js';

test('normalizePhone รับเบอร์หลายรูปแบบ', () => {
  assert.equal(normalizePhone('081-234-5678'), '0812345678');
  assert.equal(normalizePhone('+66 81 234 5678'), '0812345678');
  assert.equal(normalizePhone('66812345678'), '0812345678');
  assert.equal(normalizePhone('021112222'), '021112222');
  assert.equal(normalizePhone('12345'), null);
  assert.equal(normalizePhone(''), null);
});

test('weakPin ไม่รับ PIN ที่เดาง่าย', () => {
  assert.ok(weakPin('123456'));
  assert.ok(weakPin('654321'));
  assert.ok(weakPin('111111'));
  assert.ok(weakPin('12345'));
  assert.ok(weakPin('12a456'));
  assert.equal(weakPin('258014'), null);
  assert.equal(weakPin('481937'), null);
});
