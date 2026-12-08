// ตัวเชื่อม Home Assistant — ครอบคลุมอุปกรณ์เกือบทุกยี่ห้อที่ HA รองรับ (Zigbee, Tuya, Xiaomi, Sonoff, Matter, Google/Alexa ฯลฯ)
// ใช้ REST API ของ HA: GET /api/states (ดู/นำเข้า/อ่านสถานะ) · POST /api/services/<domain>/<service> (สั่งงาน)
const r2 = (n) => Math.round(n * 100) / 100;
const toHex = (rgb) => (Array.isArray(rgb) && rgb.length === 3 ? `#${rgb.map((v) => Number(v).toString(16).padStart(2, '0')).join('')}` : undefined);
const fromHex = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const HVAC_IN = { cool: 'cool', dry: 'dry', fan_only: 'fan', auto: 'auto', heat_cool: 'auto', heat: 'heat' };
const HVAC_OUT = { cool: 'cool', dry: 'dry', fan: 'fan_only', auto: 'auto', heat: 'heat' };
const FAN_IN = { auto: 'auto', low: 'low', medium: 'mid', middle: 'mid', mid: 'mid', high: 'high' };
const FAN_OUT = { auto: 'auto', low: 'low', mid: 'medium', high: 'high' };

/** แปลง entity ของ HA เป็นอุปกรณ์ในบ้าน 3D (null = ไม่รองรับ/ไม่นำเข้า เช่น กล้อง — กล้องใช้ระบบกล้องของโครงการ) */
export function mapEntity(e) {
  const [domain] = String(e.entity_id).split('.');
  const a = e.attributes || {};
  const name = a.friendly_name || e.entity_id;
  const dc = a.device_class;
  const st = e.state;
  const online = st !== 'unavailable';
  let kind; let state = {};
  switch (domain) {
    case 'light':
      kind = 'light';
      state = { on: st === 'on', brightness: a.brightness != null ? Math.max(1, Math.round((a.brightness / 255) * 100)) : undefined, color: toHex(a.rgb_color) };
      break;
    case 'switch': case 'input_boolean':
      kind = dc === 'outlet' ? 'plug' : 'switch'; state = { on: st === 'on' }; break;
    case 'climate':
      kind = 'ac'; state = { on: st !== 'off', temp: a.temperature, mode: HVAC_IN[st] || undefined, fan: FAN_IN[a.fan_mode] || undefined, current: a.current_temperature }; break;
    case 'cover':
      kind = dc === 'garage' || dc === 'gate' ? 'garage_door' : 'curtain';
      state = { position: a.current_position ?? (st === 'open' ? 100 : st === 'closed' ? 0 : undefined) }; break;
    case 'lock': kind = 'lock'; state = { locked: st === 'locked' }; break;
    case 'fan': kind = 'fan'; state = { on: st === 'on', speed: a.percentage ?? undefined }; break;
    case 'media_player':
      kind = dc === 'speaker' ? 'speaker' : 'tv';
      state = { on: !['off', 'standby', 'unavailable'].includes(st), volume: a.volume_level != null ? Math.round(a.volume_level * 100) : undefined }; break;
    case 'vacuum': kind = 'vacuum'; state = { status: st }; break;
    case 'water_heater': kind = 'heater'; state = { on: st !== 'off', temp: a.temperature }; break;
    case 'humidifier': kind = 'humidifier'; state = { on: st === 'on' }; break;
    case 'valve': kind = 'valve'; state = { on: st === 'open' }; break;
    case 'siren': kind = 'siren'; state = { on: st === 'on' }; break;
    case 'binary_sensor':
      if (['motion', 'occupancy', 'presence'].includes(dc)) { kind = 'motion'; state = { detected: st === 'on' }; }
      else if (['door', 'window', 'opening', 'garage_door'].includes(dc)) { kind = 'door'; state = { open: st === 'on' }; }
      else if (['smoke', 'gas', 'carbon_monoxide'].includes(dc)) { kind = 'smoke'; state = { alarm: st === 'on' }; }
      else if (dc === 'moisture') { kind = 'water_leak'; state = { leak: st === 'on' }; }
      else { kind = 'sensor'; state = { value: st === 'on' ? 'ทำงาน' : 'ปกติ' }; }
      break;
    case 'sensor': {
      const v = Number(st);
      if (dc === 'temperature') { kind = 'temperature'; state = { celsius: Number.isFinite(v) ? r2(v) : undefined }; }
      else if (dc === 'power') { kind = 'power_meter'; state = { power_w: Number.isFinite(v) ? Math.round(v) : undefined }; }
      else { kind = 'sensor'; state = { value: st, unit: a.unit_of_measurement || '' }; }
      break;
    }
    default: return null;
  }
  for (const k of Object.keys(state)) if (state[k] === undefined) delete state[k];
  return { external_id: e.entity_id, name, kind, state, online, domain };
}

/** คำสั่งของเรา → service ของ HA */
export function servicesFor(entityId, kind, patch) {
  const [domain] = entityId.split('.');
  const t = { entity_id: entityId };
  const out = [];
  const onOff = (on, d = domain) => out.push({ domain: d, service: on ? 'turn_on' : 'turn_off', data: t });
  switch (domain) {
    case 'light':
      if (patch.on === false) onOff(false);
      else if (patch.on || patch.brightness !== undefined || patch.color) {
        out.push({ domain, service: 'turn_on', data: { ...t, ...(patch.brightness !== undefined ? { brightness_pct: patch.brightness } : {}), ...(patch.color ? { rgb_color: fromHex(patch.color) } : {}) } });
      }
      break;
    case 'climate':
      if (patch.on === false) { onOff(false); break; }
      if (patch.on === true && !patch.mode) onOff(true);
      if (patch.mode) out.push({ domain, service: 'set_hvac_mode', data: { ...t, hvac_mode: HVAC_OUT[patch.mode] } });
      if (patch.temp !== undefined) out.push({ domain, service: 'set_temperature', data: { ...t, temperature: patch.temp } });
      if (patch.fan) out.push({ domain, service: 'set_fan_mode', data: { ...t, fan_mode: FAN_OUT[patch.fan] } });
      break;
    case 'cover':
      if (patch.position === 0) out.push({ domain, service: 'close_cover', data: t });
      else if (patch.position === 100) out.push({ domain, service: 'open_cover', data: t });
      else if (patch.position !== undefined) out.push({ domain, service: 'set_cover_position', data: { ...t, position: patch.position } });
      break;
    case 'lock': out.push({ domain, service: patch.locked ? 'lock' : 'unlock', data: t }); break;
    case 'fan':
      if (patch.on === false) onOff(false);
      else if (patch.speed !== undefined) out.push({ domain, service: 'set_percentage', data: { ...t, percentage: patch.speed } });
      else if (patch.on) onOff(true);
      break;
    case 'media_player':
      if (patch.on !== undefined) onOff(patch.on);
      if (patch.volume !== undefined) out.push({ domain, service: 'volume_set', data: { ...t, volume_level: patch.volume / 100 } });
      break;
    case 'vacuum': out.push({ domain, service: { start: 'start', stop: 'stop', dock: 'return_to_base' }[patch.action], data: t }); break;
    case 'water_heater':
      if (patch.on !== undefined) onOff(patch.on);
      if (patch.temp !== undefined) out.push({ domain, service: 'set_temperature', data: { ...t, temperature: patch.temp } });
      break;
    case 'valve': out.push({ domain, service: patch.on ? 'open_valve' : 'close_valve', data: t }); break;
    default:
      if (patch.on !== undefined) onOff(patch.on);
  }
  return out;
}

export default {
  kind: 'homeassistant',
  label: 'Home Assistant',
  icon: 'mdi-home-assistant',
  desc: 'เชื่อมอุปกรณ์เกือบทุกยี่ห้อผ่าน Home Assistant (Zigbee, Tuya/Smart Life, Xiaomi, Sonoff, Matter, Philips Hue ฯลฯ)',
  help: 'ใน Home Assistant: โปรไฟล์ › ความปลอดภัย › สร้าง Long-lived access token · ต้องเปิดให้เข้าจากอินเทอร์เน็ตได้ (Nabu Casa หรือ Cloudflare Tunnel)',
  fields: [
    { key: 'url', label: 'ที่อยู่ Home Assistant', type: 'url', required: true, placeholder: 'https://xxxx.ui.nabu.casa' },
    { key: 'token', label: 'Long-lived access token', type: 'password', secret: true, required: true },
  ],
  discover: true,
  manual: false,
  poll: true,

  async request(ctx, path, opts = {}) {
    const base = String(ctx.config.url || '').replace(/\/+$/, '');
    const r = await ctx.net.fetch(`${base}${path}`, {
      ...opts, headers: { Authorization: `Bearer ${ctx.config.token}`, 'Content-Type': 'application/json', ...(opts.headers || {}) },
    });
    if (r.status === 401) throw Object.assign(new Error('โทเคนของ Home Assistant ไม่ถูกต้องหรือหมดอายุ'), { status: 400 });
    if (r.status >= 300) throw Object.assign(new Error(`Home Assistant ตอบกลับ ${r.status}`), { status: 502 });
    return r.json();
  },
  async test(ctx) {
    const r = await this.request(ctx, '/api/');
    return { ok: true, message: r?.message || 'เชื่อมต่อสำเร็จ' };
  },
  async discover(ctx) {
    const states = await this.request(ctx, '/api/states');
    return (Array.isArray(states) ? states : []).map(mapEntity).filter(Boolean);
  },
  async readAll(ctx) {
    return this.discover(ctx);
  },
  /** สั่งงาน แล้วอ่านสถานะจริงกลับมา (ไม่เดาว่าสำเร็จ) */
  async send(ctx, device, patch) {
    const calls = servicesFor(device.external_id, device.kind, patch);
    if (!calls.length) throw Object.assign(new Error('Home Assistant ไม่รองรับคำสั่งนี้กับอุปกรณ์นี้'), { status: 400 });
    for (const c of calls) await this.request(ctx, `/api/services/${c.domain}/${c.service}`, { method: 'POST', body: JSON.stringify(c.data) });
    for (const wait of [600, 1200, 2000]) {
      await new Promise((r) => setTimeout(r, wait));
      const e = await this.request(ctx, `/api/states/${encodeURIComponent(device.external_id)}`).catch(() => null);
      const m = e && mapEntity(e);
      if (m) { ctx.report(device.external_id, m.state, m.online); if (ctx.satisfied(patch, m.state)) return { confirmed: true, state: m.state }; }
    }
    return { pending: true }; // ยังไม่ตรง — รอรอบอ่านสถานะถัดไป (หมดเวลา = อุปกรณ์ไม่ตอบ)
  },
};
