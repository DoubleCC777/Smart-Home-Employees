import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc16, promptPayPayload, normalizePromptPayId } from './promptpay.js';

test('CRC16-CCITT ตามค่ามาตรฐาน', () => { assert.equal(crc16('123456789'), '29B1'); });

test('พร้อมเพย์เบอร์มือถือ + ยอดเงิน (ค่าอ้างอิงจากไลบรารี promptpay-qr)', () => {
  assert.equal(promptPayPayload('0801234567', 4.22),
    '00020101021229370016A000000677010111011300668012345675303764540' + '44.225802TH' + '6304' + crc16('00020101021229370016A000000677010111011300668012345675303764540' + '44.225802TH6304'));
  assert.equal(promptPayPayload('0801234567').slice(0, 14), '00020101021129'); // ไม่มียอด = คิวอาร์ใช้ซ้ำได้
});

test('เลขผู้เสียภาษี 13 หลัก และรหัสไม่ถูกต้อง', () => {
  assert.equal(normalizePromptPayId('0-1055-69000-00-0').tag, '02');
  assert.equal(normalizePromptPayId('12345'), null);
  assert.equal(promptPayPayload('abc', 10), null);
  assert.ok(promptPayPayload('0105569000000', 17762).includes('540817762.00'));
});
