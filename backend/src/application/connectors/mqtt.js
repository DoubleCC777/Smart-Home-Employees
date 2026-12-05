// ตัวเชื่อม MQTT — สำหรับอุปกรณ์ DIY (ESP32/ESPHome/Tasmota), Zigbee2MQTT และระบบที่ส่งข้อความผ่าน MQTT ได้
// รูปแบบข้อความ 2 แบบ:
//   json        : <หัวข้อ>/<รหัสอุปกรณ์>/state (JSON สถานะ) · <หัวข้อ>/<รหัสอุปกรณ์>/set (JSON คำสั่ง) · /availability = online|offline
//   zigbee2mqtt : zigbee2mqtt/<ชื่ออุปกรณ์> และ /set ตามมาตรฐาน Zigbee2MQTT (ค้นหาอุปกรณ์จาก bridge/devices ได้)
import mqtt from 'mqtt';

const clean = (o) => { for (const k of Object.keys(o)) if (o[k] === undefined || Number.isNaN(o[k])) delete o[k]; return o; };

export function z2mToState(p = {}) {
  const st = typeof p.state === 'string' ? p.state.toUpperCase() : undefined;
  return clean({
    on: st === 'ON' ? true : st === 'OFF' ? false : undefined,
    brightness: p.brightness != null ? Math.max(1, Math.round((p.brightness / 254) * 100)) : undefined,
    color: p.color?.hex ? String(p.color.hex).toLowerCase() : undefined,
    position: p.position,
    locked: p.lock_state ? p.lock_state === 'locked' : st === 'LOCK' ? true : st === 'UNLOCK' ? false : undefined,
    temp: p.current_heating_setpoint ?? p.occupied_cooling_setpoint ?? p.occupied_heating_setpoint,
    mode: p.system_mode ? ({ cool: 'cool', heat: 'heat', auto: 'auto', dry: 'dry', fan_only: 'fan' }[p.system_mode]) : undefined,
    detected: p.occupancy ?? p.presence,
    open: p.contact != null ? !p.contact : undefined,
    leak: p.water_leak,
    alarm: p.smoke ?? p.gas,
    celsius: p.temperature,
    humidity: p.humidity,
    power_w: p.power,
  });
}
export function patchToZ2m(patch) {
  return clean({
    state: patch.locked !== undefined ? (patch.locked ? 'LOCK' : 'UNLOCK') : patch.on !== undefined ? (patch.on ? 'ON' : 'OFF') : undefined,
    brightness: patch.brightness !== undefined ? Math.round((patch.brightness / 100) * 254) : undefined,
    color: patch.color ? { hex: patch.color } : undefined,
    position: patch.position,
    current_heating_setpoint: patch.temp,
    system_mode: patch.mode ? ({ fan: 'fan_only' }[patch.mode] || patch.mode) : undefined,
  });
}
/** เดาชนิดอุปกรณ์จากข้อมูลที่ส่งมา */
export function guessKind(s = {}) {
  if (s.locked !== undefined) return 'lock';
  if (s.brightness !== undefined || s.color) return 'light';
  if (s.position !== undefined) return 'curtain';
  if (s.speed !== undefined) return 'fan';
  if (s.volume !== undefined) return 'speaker';
  if (s.status !== undefined && ['cleaning', 'docked', 'returning', 'idle'].includes(s.status)) return 'vacuum';
  if (s.temp !== undefined && s.mode) return 'ac';
  if (s.detected !== undefined) return 'motion';
  if (s.open !== undefined) return 'door';
  if (s.leak !== undefined) return 'water_leak';
  if (s.alarm !== undefined) return 'smoke';
  if (s.celsius !== undefined) return 'temperature';
  if (s.power_w !== undefined && s.on === undefined) return 'power_meter';
  if (s.on !== undefined) return 'switch';
  return 'sensor';
}
function z2mKind(def) {
  const ex = def?.exposes || [];
  const types = ex.map((e) => e.type);
  if (types.includes('light')) return 'light';
  if (types.includes('lock')) return 'lock';
  if (types.includes('cover')) return 'curtain';
  if (types.includes('climate')) return 'ac';
  if (types.includes('fan')) return 'fan';
  if (types.includes('switch')) return 'switch';
  const props = ex.map((e) => e.property || e.name);
  if (props.includes('occupancy') || props.includes('presence')) return 'motion';
  if (props.includes('contact')) return 'door';
  if (props.includes('water_leak')) return 'water_leak';
  if (props.includes('smoke') || props.includes('gas')) return 'smoke';
  if (props.includes('temperature')) return 'temperature';
  if (props.includes('power')) return 'power_meter';
  return 'sensor';
}

export default {
  kind: 'mqtt',
  label: 'MQTT',
  icon: 'mdi-access-point-network',
  desc: 'อุปกรณ์ DIY (ESP32/ESPHome/Tasmota), Zigbee2MQTT หรือระบบใดก็ได้ที่ส่ง/รับข้อความ MQTT',
  help: 'ใช้ MQTT broker ที่เข้าจากอินเทอร์เน็ตได้ (เช่น HiveMQ Cloud, EMQX Cloud) · แนะนำ mqtts:// (เข้ารหัส)',
  fields: [
    { key: 'url', label: 'ที่อยู่ Broker', type: 'url', required: true, placeholder: 'mqtts://xxxx.s1.eu.hivemq.cloud:8883' },
    { key: 'username', label: 'ชื่อผู้ใช้', type: 'text' },
    { key: 'password', label: 'รหัสผ่าน', type: 'password', secret: true },
    { key: 'dialect', label: 'รูปแบบข้อความ', type: 'select', options: [['json', 'JSON ทั่วไป'], ['zigbee2mqtt', 'Zigbee2MQTT']], default: 'json' },
    { key: 'base_topic', label: 'หัวข้อหลัก', type: 'text', placeholder: 'smarthome หรือ zigbee2mqtt' },
  ],
  discover: true,
  manual: true,
  persistent: true,

  base(cfg) { return String(cfg.base_topic || (cfg.dialect === 'zigbee2mqtt' ? 'zigbee2mqtt' : 'smarthome')).replace(/\/+$/, ''); },

  /** เปิดการเชื่อมต่อค้างไว้ (ฟังสถานะทุกอุปกรณ์ของตัวเชื่อมนี้) */
  async connect(ctx) {
    const cfg = ctx.config;
    let u;
    try { u = new URL(cfg.url); } catch { throw Object.assign(new Error('ที่อยู่ Broker ไม่ถูกต้อง'), { status: 400 }); }
    if (!['mqtt:', 'mqtts:', 'ws:', 'wss:'].includes(u.protocol)) throw Object.assign(new Error('ใช้ mqtt:// mqtts:// ws:// หรือ wss://'), { status: 400 });
    await ctx.net.checkHost(u.hostname);
    const z2m = cfg.dialect === 'zigbee2mqtt';
    const base = this.base(cfg);
    const seen = new Map();          // external_id → { state, kind? }
    let bridge = [];
    const client = mqtt.connect(cfg.url, { username: cfg.username || undefined, password: cfg.password || undefined, reconnectPeriod: 10_000, connectTimeout: 8_000, clientId: `smarthome-${ctx.id.slice(0, 8)}-${Math.random().toString(16).slice(2, 8)}` });
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => { client.end(true); reject(Object.assign(new Error('เชื่อมต่อ Broker ไม่ได้ (หมดเวลา)'), { status: 502 })); }, 9000);
      client.once('connect', () => { clearTimeout(t); resolve(); });
      client.once('error', (e) => { clearTimeout(t); client.end(true); reject(Object.assign(new Error(`เชื่อมต่อ Broker ไม่ได้: ${e.message}`), { status: 502 })); });
    });
    client.on('error', (e) => ctx.error(e.message));
    client.on('connect', () => ctx.ok());
    client.subscribe(z2m ? [`${base}/+`, `${base}/+/availability`, `${base}/bridge/devices`] : [`${base}/+/state`, `${base}/+/availability`]);
    client.on('message', (topic, buf) => {
      const rest = topic.slice(base.length + 1);
      const text = buf.toString();
      if (z2m && rest === 'bridge/devices') { try { bridge = JSON.parse(text); } catch { /* ข้าม */ } return; }
      const [id, sub] = rest.split('/');
      if (!id || id === 'bridge') return;
      if (sub === 'availability') {
        let on = text === 'online';
        try { const j = JSON.parse(text); if (j?.state) on = j.state === 'online'; } catch { /* ข้อความธรรมดา */ }
        ctx.report(id, null, on); return;
      }
      if (z2m ? sub !== undefined : sub !== 'state') return;
      let j; try { j = JSON.parse(text); } catch { return; }
      const state = z2m ? z2mToState(j) : j;
      seen.set(id, { state });
      ctx.report(id, state, true);
    });
    return {
      client,
      publish: (externalId, patch) => new Promise((res, rej) => client.publish(`${base}/${externalId}/set`, JSON.stringify(z2m ? patchToZ2m(patch) : patch), { qos: 1 }, (e) => (e ? rej(e) : res()))),
      discover: async () => {
        await new Promise((r) => setTimeout(r, 2500)); // รอข้อความ retained/สถานะ
        if (z2m && bridge.length) {
          return bridge.filter((d) => d.type !== 'Coordinator').map((d) => ({ external_id: d.friendly_name, name: d.definition?.description ? `${d.friendly_name} (${d.definition.description})` : d.friendly_name, kind: z2mKind(d.definition), state: seen.get(d.friendly_name)?.state || {}, online: true }));
        }
        return [...seen.entries()].map(([id, v]) => ({ external_id: id, name: id, kind: guessKind(v.state), state: v.state, online: true }));
      },
      close: () => new Promise((r) => client.end(false, {}, r)),
    };
  },
};
