import test from 'node:test';
import assert from 'node:assert/strict';
import { tuyaSign, tuyaToState, patchToTuya, tuyaKind } from './tuya.js';

const base = { clientId: '1KAD46OrT9HafiKdsXeg', secret: '4OHBOnWOqaEC1mWXOpVL3yV50s0qGSRC', t: '1588925778000', nonce: '5138cc3a9033d69856923fd07b491173', method: 'GET',
  signHeaders: [['area_id', '29a33e8796834b1efa6'], ['call_id', '8afdb70ab2ed11eb85290242ac130003']] };

test('ลายเซ็น Tuya ตรงกับตัวอย่างในเอกสาร', () => {
  assert.equal(tuyaSign({ ...base, path: '/v1.0/token?grant_type=1' }), '9E48A3E93B302EEECC803C7241985D0A34EB944F40FB573C7B5C2A82158AF13E');
  assert.equal(tuyaSign({ ...base, accessToken: '3f4eda2bdec17232f67c0b188af3eec1', path: '/v2.0/apps/schema/users?page_size=50&page_no=1' }), 'AE4481C692AA80B25F3A7E12C3A5FD9BBF6251539DD78E565A1A72A508A88784');
});

test('แปลงสถานะ/คำสั่ง Tuya', () => {
  assert.equal(tuyaKind('dj', []), 'light');
  assert.equal(tuyaKind('zzz', ['switch_1']), 'switch');
  assert.deepEqual(tuyaToState('light', [{ code: 'switch_led', value: true }, { code: 'bright_value_v2', value: 500 }]), { on: true, brightness: 50 });
  assert.deepEqual(tuyaToState('ac', [{ code: 'switch', value: true }, { code: 'temp_set', value: 250 }, { code: 'mode', value: 'cold' }]), { on: true, temp: 25, mode: 'cool' });
  assert.deepEqual(tuyaToState('plug', [{ code: 'switch_1', value: false }, { code: 'cur_power', value: 1234 }]), { on: false, power_w: 123 });
  assert.deepEqual(tuyaToState('temperature', [{ code: 'va_temperature', value: 273 }, { code: 'va_humidity', value: 61 }]), { celsius: 27.3, humidity: 61 });
  assert.deepEqual(patchToTuya('light', { on: true, brightness: 40 }, { switch_led: false, bright_value_v2: 10 }), [{ code: 'switch_led', value: true }, { code: 'bright_value_v2', value: 400 }]);
  assert.deepEqual(patchToTuya('ac', { temp: 24 }, { temp_set: 260 }), [{ code: 'temp_set', value: 240 }]);
  assert.throws(() => patchToTuya('lock', { locked: false }, {}));
});
