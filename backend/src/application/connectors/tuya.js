// ตัวเชื่อม Tuya Cloud (แอป Smart Life / Tuya Smart) — ต่อตรงกับคลาวด์ Tuya ไม่ต้องมี Home Assistant
// สองแบบ: (ก) เจ้าของบ้านใช้คีย์โปรเจกต์ Tuya ของตัวเอง (ข) บริษัทใส่คีย์ครั้งเดียว (env) แล้วแอดมินจับคู่บัญชีแอปกับบ้าน
// ลายเซ็นตาม Tuya OpenAPI: HMAC-SHA256(client_id [+ access_token] + t + nonce + stringToSign) ตัวพิมพ์ใหญ่
import crypto from 'node:crypto';

export const TUYA_REGIONS = {
  us: 'https://openapi.tuyaus.com',
  eu: 'https://openapi.tuyaeu.com',
  in: 'https://openapi.tuyain.com',
  cn: 'https://openapi.tuyacn.com',
  sg: 'https://openapi-sg.iotbing.com',
};
const EMPTY_SHA = crypto.createHash('sha256').update('').digest('hex');
const tokens = new Map(); // access_id → { token, exp }
const rawCache = new Map(); // tuya device id → { status: {code: value}, category }

/** ลายเซ็น Tuya — แยกออกมาเพื่อทดสอบกับตัวอย่างในเอกสาร */
export function tuyaSign({ clientId, secret, t, nonce = '', accessToken = '', method, path, body = '', signHeaders = [] }) {
  const [p, qs = ''] = path.split('?');
  const sorted = qs ? qs.split('&').filter(Boolean).sort((a, b) => a.split('=')[0].localeCompare(b.split('=')[0])).join('&') : '';
  const url = sorted ? `${p}?${sorted}` : p;
  const contentSha = body ? crypto.createHash('sha256').update(body).digest('hex') : EMPTY_SHA;
  const hdr = signHeaders.map(([k, v]) => `${k}:${v}\n`).join('');
  const stringToSign = [method.toUpperCase(), contentSha, hdr, url].join('\n');
  return crypto.createHmac('sha256', secret).update(clientId + accessToken + t + nonce + stringToSign).digest('hex').toUpperCase();
}

const CAT = {
  light: ['dj', 'dd', 'fwd', 'xdd', 'dc', 'tgq', 'tyndj'],
  switch: ['kg', 'tdq', 'cjkg', 'qjdcz'],
  plug: ['cz', 'pc'],
  ac: ['kt', 'ktkzq', 'wk'],
  fan: ['fs', 'fsd'],
  curtain: ['cl', 'clkg'],
  garage_door: ['ckmkzq'],
  lock: ['ms', 'jtmspro', 'videolock'],
  vacuum: ['sd'],
  heater: ['rs', 'qn'],
  humidifier: ['jsq'],
  air_purifier: ['kj'],
  valve: ['sfkzq'],
  siren: ['sgbj'],
  motion: ['pir', 'hps'],
  door: ['mcs'],
  smoke: ['ywbj', 'rqbj', 'cobj'],
  water_leak: ['sj'],
  temperature: ['wsdcg', 'wnykq'],
  power_meter: ['zndb', 'dlq'],
  camera: ['sp'],
};
const KIND_OF = Object.fromEntries(Object.entries(CAT).flatMap(([k, cats]) => cats.map((c) => [c, k])));
const MODE_IN = { cold: 'cool', wet: 'dry', wind: 'fan', auto: 'auto', hot: 'heat' };
const MODE_OUT = Object.fromEntries(Object.entries(MODE_IN).map(([a, b]) => [b, a]));
const FAN_IN = { low: 'low', middle: 'mid', mid: 'mid', high: 'high', auto: 'auto', 1: 'low', 2: 'mid', 3: 'high' };
const VAC_IN = { cleaning: 'cleaning', smart: 'cleaning', sweep: 'cleaning', charging: 'docked', charge_done: 'docked', goto_charge: 'returning', standby: 'idle', sleep: 'idle', paused: 'idle' };
const ON_CODES = ['switch_led', 'switch', 'switch_1', 'power'];
const num = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? undefined : Number(v));

export function tuyaKind(category, codes) {
  if (KIND_OF[category]) return KIND_OF[category];
  if (codes.some((c) => ON_CODES.includes(c))) return 'switch';
  return 'sensor';
}

/** สถานะ Tuya ([{code,value}]) → สถานะของเรา */
export function tuyaToState(kind, statusArr = []) {
  const s = Object.fromEntries((statusArr || []).map((x) => [x.code, x.value]));
  const st = {};
  const on = ON_CODES.map((c) => s[c]).find((v) => typeof v === 'boolean');
  if (on !== undefined && !['curtain', 'garage_door', 'lock', 'door', 'motion', 'smoke', 'water_leak', 'temperature', 'vacuum'].includes(kind)) st.on = on;
  if (kind === 'light') {
    if (s.bright_value_v2 != null) st.brightness = Math.max(1, Math.round(Number(s.bright_value_v2) / 10));
    else if (s.bright_value != null) st.brightness = Math.max(1, Math.round(Number(s.bright_value) / 2.55));
  }
  if (kind === 'ac' || kind === 'heater') {
    const t = num(s.temp_set); if (t !== undefined) st.temp = t > 100 ? t / 10 : t;
    const c = num(s.temp_current); if (c !== undefined) st.current = c > 100 ? c / 10 : c;
    if (s.mode && MODE_IN[s.mode]) st.mode = MODE_IN[s.mode];
    if (s.windspeed != null && FAN_IN[s.windspeed]) st.fan = FAN_IN[s.windspeed];
  }
  if (kind === 'curtain') { const p = num(s.percent_state ?? s.percent_control); if (p !== undefined) st.position = p; }
  if (kind === 'garage_door') { if (typeof s.doorcontact_state === 'boolean') st.position = s.doorcontact_state ? 100 : 0; else if (typeof s.switch_1 === 'boolean') st.position = s.switch_1 ? 100 : 0; }
  if (kind === 'lock') { if (typeof s.lock_motor_state === 'boolean') st.locked = !s.lock_motor_state; else if (typeof s.closed_opened === 'string') st.locked = s.closed_opened === 'closed'; }
  if (kind === 'fan' || kind === 'air_purifier') { const v = num(s.fan_speed_percent ?? s.speed); if (v !== undefined) st.speed = v; }
  if (kind === 'vacuum') { if (s.status) st.status = VAC_IN[s.status] || s.status; }
  if (kind === 'motion') { if (s.pir != null) st.detected = s.pir === 'pir'; else if (s.presence_state != null) st.detected = s.presence_state === 'presence'; }
  if (kind === 'door' && typeof s.doorcontact_state === 'boolean') st.open = s.doorcontact_state;
  if (kind === 'smoke') st.alarm = [s.smoke_sensor_status, s.gas_sensor_status, s.co_status].some((v) => v === 'alarm' || v === '1');
  if (kind === 'water_leak' && s.watersensor_state != null) st.leak = s.watersensor_state === 'alarm';
  if (kind === 'temperature') {
    const t = num(s.va_temperature ?? s.temp_current); if (t !== undefined) st.celsius = Math.round((Math.abs(t) > 60 ? t / 10 : t) * 10) / 10;
    const h = num(s.va_humidity ?? s.humidity_value); if (h !== undefined) st.humidity = h > 100 ? h / 10 : h;
  }
  const p = num(s.cur_power); if (p !== undefined && (kind === 'plug' || kind === 'power_meter' || kind === 'switch')) st.power_w = Math.round(p / 10);
  const b = num(s.battery_percentage ?? s.va_battery); if (b !== undefined) st.battery = b;
  return st;
}

const hexToHsv = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b); const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: Math.round(((h * 60) + 360) % 360), s: Math.round((max ? d / max : 0) * 1000), v: Math.round(max * 1000) };
};

/** คำสั่งของเรา → คำสั่ง Tuya (ดูว่าอุปกรณ์มีรหัสไหนจากสถานะล่าสุด) */
export function patchToTuya(kind, patch, status = {}) {
  const has = (c) => Object.hasOwn(status, c);
  const out = [];
  const onCode = ON_CODES.find(has) || (kind === 'light' ? 'switch_led' : 'switch_1');
  if (patch.on !== undefined) out.push({ code: onCode, value: patch.on });
  if (patch.brightness !== undefined) {
    if (has('bright_value')) out.push({ code: 'bright_value', value: Math.round(patch.brightness * 2.55) });
    else out.push({ code: 'bright_value_v2', value: Math.max(10, patch.brightness * 10) });
  }
  if (patch.color) { out.push({ code: 'work_mode', value: 'colour' }); out.push({ code: has('colour_data') ? 'colour_data' : 'colour_data_v2', value: hexToHsv(patch.color) }); }
  if (patch.temp !== undefined) out.push({ code: 'temp_set', value: Number(status.temp_set) > 100 ? patch.temp * 10 : patch.temp });
  if (patch.mode) out.push({ code: 'mode', value: MODE_OUT[patch.mode] || patch.mode });
  if (patch.fan) out.push({ code: 'windspeed', value: patch.fan === 'mid' ? (has('windspeed') && /^\d$/.test(String(status.windspeed)) ? '2' : 'middle') : patch.fan });
  if (patch.position !== undefined) {
    if (kind === 'garage_door') out.push({ code: 'switch_1', value: patch.position > 0 });
    else out.push({ code: 'percent_control', value: patch.position });
  }
  if (patch.speed !== undefined) out.push({ code: has('speed') ? 'speed' : 'fan_speed_percent', value: patch.speed });
  if (patch.action) out.push(...({ start: [{ code: 'power_go', value: true }], stop: [{ code: 'power_go', value: false }], dock: [{ code: 'mode', value: 'chargego' }] }[patch.action] || []));
  if (patch.locked !== undefined) throw Object.assign(new Error('กลอนประตู Tuya ต้องปลดล็อกผ่านแอป Smart Life (คลาวด์ทั่วไปไม่อนุญาต)'), { status: 400 });
  return out;
}

function creds(ctx) {
  const c = ctx.config;
  if (c.managed === '1') {
    const p = ctx.platform?.tuya;
    if (!p?.accessId) throw Object.assign(new Error('ระบบยังไม่ได้ตั้งค่าบัญชี Tuya ของโครงการ'), { status: 400 });
    return { id: p.accessId, secret: p.accessSecret, base: ctx.platform.tuyaBase || TUYA_REGIONS[p.region] || TUYA_REGIONS.us };
  }
  return { id: c.access_id, secret: c.access_secret, base: ctx.platform?.tuyaBase || TUYA_REGIONS[c.region] || TUYA_REGIONS.us }; // tuyaBase = ใช้ทดสอบเท่านั้น
}

async function call(ctx, method, path, bodyObj, retry = true) {
  const k = creds(ctx);
  const tok = await token(ctx, k);
  const body = bodyObj ? JSON.stringify(bodyObj) : '';
  const t = String(Date.now()); const nonce = crypto.randomUUID();
  const sign = tuyaSign({ clientId: k.id, secret: k.secret, t, nonce, accessToken: tok, method, path, body });
  const r = await ctx.net.fetch(k.base + path, { method, body: body || undefined, headers: { client_id: k.id, sign, t, nonce, sign_method: 'HMAC-SHA256', access_token: tok, 'Content-Type': 'application/json' } });
  const j = await r.json().catch(() => ({}));
  if (!j.success) {
    if (retry && [1010, 1011, 1012].includes(Number(j.code))) { tokens.delete(k.id); return call(ctx, method, path, bodyObj, false); }
    throw Object.assign(new Error(`Tuya: ${explain(j)}`), { status: 502 });
  }
  return j.result;
}
async function token(ctx, k) {
  if (!k.id || !k.secret) throw Object.assign(new Error('ยังไม่ได้กรอก Access ID / Access Secret'), { status: 400 });
  const c = tokens.get(k.id);
  if (c && c.exp > Date.now() + 60_000) return c.token;
  const path = '/v1.0/token?grant_type=1';
  const t = String(Date.now()); const nonce = crypto.randomUUID();
  const sign = tuyaSign({ clientId: k.id, secret: k.secret, t, nonce, method: 'GET', path });
  const r = await ctx.net.fetch(k.base + path, { headers: { client_id: k.id, sign, t, nonce, sign_method: 'HMAC-SHA256' } });
  const j = await r.json().catch(() => ({}));
  if (!j.success) throw Object.assign(new Error(`Tuya: ${explain(j)}`), { status: 400 });
  tokens.set(k.id, { token: j.result.access_token, exp: Date.now() + Number(j.result.expire_time || 3600) * 1000 });
  return j.result.access_token;
}
function explain(j) {
  const m = { 1004: 'Access Secret ไม่ถูกต้อง', 1005: 'Access ID ไม่ถูกต้อง', 1106: 'ไม่มีสิทธิ์ — ตรวจว่าเปิดบริการ API ในโปรเจกต์ Tuya แล้ว', 2009: 'ศูนย์ข้อมูลไม่ตรงกับโปรเจกต์', 28841105: 'โปรเจกต์ไม่ได้เปิดสิทธิ์ API นี้ (เพิ่ม IoT Core ใน Service API)', 28841101: 'บริการ API ของโปรเจกต์หมดอายุ — ต่ออายุที่ Tuya' };
  return m[j.code] || j.msg || 'เชื่อมต่อไม่สำเร็จ';
}

/** อุปกรณ์ทั้งหมดของบัญชีแอปที่ผูกกับโปรเจกต์ (กรองตาม uid ถ้าระบุ) */
export async function listTuyaDevices(ctx, uidFilter) {
  const out = [];
  let last = '';
  for (let i = 0; i < 20; i++) {
    const r = await call(ctx, 'GET', `/v1.0/iot-01/associated-users/devices?size=100${last ? `&last_row_key=${encodeURIComponent(last)}` : ''}`);
    out.push(...(r?.devices || []));
    if (!r?.has_more || !r.last_row_key) break;
    last = r.last_row_key;
  }
  return uidFilter ? out.filter((d) => d.uid === uidFilter) : out;
}
function mapDevice(d) {
  const status = d.status || [];
  const kind = tuyaKind(d.category, status.map((x) => x.code));
  rawCache.set(d.id, { status: Object.fromEntries(status.map((x) => [x.code, x.value])), category: d.category });
  return { external_id: d.id, name: d.name || d.product_name || d.id, kind, state: tuyaToState(kind, status), online: !!d.online, uid: d.uid };
}

export default {
  kind: 'tuya',
  label: 'Smart Life / Tuya',
  icon: 'mdi-cellphone-link',
  desc: 'อุปกรณ์ที่เพิ่มไว้ในแอป Smart Life หรือ Tuya Smart (ปลั๊ก ไฟ สวิตช์ แอร์ ม่าน เซนเซอร์ ฯลฯ) — ต่อตรงกับคลาวด์ Tuya',
  help: 'ใช้คีย์จากโปรเจกต์ที่ iot.tuya.com (Cloud › Development) และผูกบัญชีแอปด้วย QR (Devices › Link Tuya App Account) — ดูคู่มือทีละขั้นด้านล่าง',
  fields: [
    { key: 'region', label: 'ศูนย์ข้อมูล', type: 'select', options: [['us', 'อเมริกา (บัญชีในไทยส่วนใหญ่)'], ['sg', 'สิงคโปร์'], ['eu', 'ยุโรป'], ['in', 'อินเดีย'], ['cn', 'จีน']], default: 'us' },
    { key: 'access_id', label: 'Access ID / Client ID', type: 'text', required: true },
    { key: 'access_secret', label: 'Access Secret / Client Secret', type: 'password', secret: true, required: true },
    { key: 'uid', label: 'UID บัญชีแอป (ไม่บังคับ — ใส่เมื่อผูกหลายบัญชี)', type: 'text' },
  ],
  discover: true,
  manual: false,
  poll: true,
  pollEveryMs: 60_000,

  async test(ctx) {
    const list = await listTuyaDevices(ctx, ctx.config.uid || undefined);
    return { ok: true, message: list.length ? `เชื่อมต่อสำเร็จ พบอุปกรณ์ ${list.length} ชิ้น` : 'เชื่อมต่อสำเร็จ แต่ยังไม่พบอุปกรณ์ — ผูกบัญชีแอปกับโปรเจกต์ด้วย QR ก่อน' };
  },
  async discover(ctx) { return (await listTuyaDevices(ctx, ctx.config.uid || undefined)).map(mapDevice); },
  async readAll(ctx) { return this.discover(ctx); },
  async send(ctx, device, patch) {
    let raw = rawCache.get(device.external_id);
    if (!raw) {
      const st = await call(ctx, 'GET', `/v1.0/devices/${encodeURIComponent(device.external_id)}/status`);
      raw = { status: Object.fromEntries((st || []).map((x) => [x.code, x.value])) };
    }
    const commands = patchToTuya(device.kind, patch, raw.status);
    if (!commands.length) throw Object.assign(new Error('อุปกรณ์ Tuya นี้ไม่รองรับคำสั่งนี้'), { status: 400 });
    await call(ctx, 'POST', `/v1.0/devices/${encodeURIComponent(device.external_id)}/commands`, { commands });
    for (const wait of [800, 1500, 2500]) {
      await new Promise((r) => setTimeout(r, wait));
      const st = await call(ctx, 'GET', `/v1.0/devices/${encodeURIComponent(device.external_id)}/status`).catch(() => null);
      if (!st) continue;
      rawCache.set(device.external_id, { ...raw, status: Object.fromEntries(st.map((x) => [x.code, x.value])) });
      const state = tuyaToState(device.kind, st);
      ctx.report(device.external_id, state, true);
      if (ctx.satisfied(patch, state)) return { confirmed: true, state };
    }
    return { pending: true };
  },
};
