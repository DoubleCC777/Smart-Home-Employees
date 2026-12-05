// ไดรเวอร์อุปกรณ์ในวง WiFi บ้าน (ไม่ต้องใช้คลาวด์ของยี่ห้อ): Shelly (Gen1/Gen2+), Tasmota (Sonoff ที่แฟลชแล้ว ฯลฯ), WLED
// แต่ละตัว: probe(ip) → รายการอุปกรณ์ | null · read(dev) → สถานะ · send(dev, patch) → สถานะหลังสั่ง

const TIMEOUT = 1500;
async function getJson(url, { method = 'GET', body, timeout = TIMEOUT } = {}) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeout);
  try {
    const r = await fetch(url, { method, body, signal: ac.signal, redirect: 'manual', headers: body ? { 'Content-Type': 'application/json' } : undefined });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; } finally { clearTimeout(t); }
}
const mac = (m) => String(m || '').replace(/[^0-9a-f]/gi, '').toLowerCase();

// ---------------- Shelly
const shelly = {
  name: 'Shelly',
  async probe(ip) {
    const info = await getJson(`http://${ip}/shelly`, { timeout: 900 });
    if (!info || !(info.type || info.gen || info.model)) return null;
    const id = mac(info.mac);
    const gen = Number(info.gen || 1);
    const out = [];
    if (gen >= 2) {
      const st = await getJson(`http://${ip}/rpc/Shelly.GetStatus`);
      if (!st) return null;
      for (const key of Object.keys(st)) {
        const [comp, ch] = key.split(':');
        if (comp === 'switch') out.push({ external_id: `shelly:${id}:switch:${ch}`, kind: 'switch', name: `${info.name || info.app || 'Shelly'} ${Number(ch) + 1}` });
        if (comp === 'light') out.push({ external_id: `shelly:${id}:light:${ch}`, kind: 'light', name: info.name || `Shelly Light ${Number(ch) + 1}` });
        if (comp === 'cover') out.push({ external_id: `shelly:${id}:cover:${ch}`, kind: 'curtain', name: info.name || 'Shelly ม่าน' });
        if (comp === 'temperature' && !out.some((x) => x.kind === 'temperature')) out.push({ external_id: `shelly:${id}:temperature:${ch}`, kind: 'temperature', name: `${info.name || 'Shelly'} อุณหภูมิ` });
      }
    } else {
      const st = await getJson(`http://${ip}/status`);
      if (!st) return null;
      (st.relays || []).forEach((_, ch) => out.push({ external_id: `shelly:${id}:relay:${ch}`, kind: 'switch', name: `Shelly ${info.type} ${ch + 1}` }));
      (st.lights || []).forEach((_, ch) => out.push({ external_id: `shelly:${id}:light1:${ch}`, kind: 'light', name: `Shelly ${info.type}` }));
      (st.rollers || []).forEach((_, ch) => out.push({ external_id: `shelly:${id}:roller:${ch}`, kind: 'curtain', name: `Shelly ${info.type} ม่าน` }));
    }
    return out.map((d) => ({ ...d, ip, gen, via: 'Shelly' }));
  },
  async read(d) {
    const [, , comp, chs] = d.external_id.split(':'); const ch = Number(chs);
    if (d.gen >= 2) {
      const cap = comp[0].toUpperCase() + comp.slice(1);
      const s = await getJson(`http://${d.ip}/rpc/${cap}.GetStatus?id=${ch}`);
      if (!s) return null;
      if (comp === 'switch') return { on: !!s.output, ...(s.apower != null ? { power_w: Math.round(s.apower) } : {}) };
      if (comp === 'light') return { on: !!s.output, brightness: s.brightness ?? 100 };
      if (comp === 'cover') return { position: s.current_pos ?? (s.state === 'open' ? 100 : 0) };
      if (comp === 'temperature') return { celsius: s.tC };
      return {};
    }
    const s = await getJson(`http://${d.ip}/status`);
    if (!s) return null;
    if (comp === 'relay') return { on: !!s.relays?.[ch]?.ison, ...(s.meters?.[ch]?.power != null ? { power_w: Math.round(s.meters[ch].power) } : {}) };
    if (comp === 'light1') return { on: !!s.lights?.[ch]?.ison, brightness: s.lights?.[ch]?.brightness ?? 100 };
    if (comp === 'roller') return { position: s.rollers?.[ch]?.current_pos ?? 0 };
    return {};
  },
  async send(d, p) {
    const [, , comp, chs] = d.external_id.split(':'); const ch = Number(chs);
    const q = (path) => getJson(`http://${d.ip}${path}`, { timeout: 4000 });
    if (d.gen >= 2) {
      if (comp === 'switch' && p.on !== undefined) await q(`/rpc/Switch.Set?id=${ch}&on=${p.on}`);
      if (comp === 'light') await q(`/rpc/Light.Set?id=${ch}${p.on !== undefined ? `&on=${p.on}` : ''}${p.brightness !== undefined ? `&brightness=${p.brightness}` : ''}`);
      if (comp === 'cover' && p.position !== undefined) await q(`/rpc/Cover.GoToPosition?id=${ch}&pos=${p.position}`);
    } else {
      if (comp === 'relay' && p.on !== undefined) await q(`/relay/${ch}?turn=${p.on ? 'on' : 'off'}`);
      if (comp === 'light1') await q(`/light/${ch}?${p.on !== undefined ? `turn=${p.on ? 'on' : 'off'}&` : ''}${p.brightness !== undefined ? `brightness=${p.brightness}` : ''}`);
      if (comp === 'roller' && p.position !== undefined) await q(`/roller/${ch}?go=to_pos&roller_pos=${p.position}`);
    }
    return this.read(d);
  },
};

// ---------------- Tasmota
const tasmota = {
  name: 'Tasmota',
  async probe(ip) {
    const s = await getJson(`http://${ip}/cm?cmnd=Status%200`, { timeout: 900 });
    if (!s?.Status) return null;
    const id = mac(s.StatusNET?.Mac) || ip.replace(/\./g, '-');
    const names = s.Status.FriendlyName || [s.Status.DeviceName || 'Tasmota'];
    const st = s.StatusSTS || {};
    const relays = Object.keys(st).filter((k) => /^POWER\d*$/.test(k));
    const out = [];
    const dimmable = st.Dimmer !== undefined;
    relays.forEach((k, i) => out.push({ external_id: `tasmota:${id}:${k}`, kind: dimmable && relays.length === 1 ? 'light' : (s.StatusSNS?.ENERGY ? 'plug' : 'switch'), name: names[i] || `${names[0]} ${i + 1}` }));
    const sns = s.StatusSNS || {};
    const tKey = Object.keys(sns).find((k) => sns[k] && typeof sns[k] === 'object' && sns[k].Temperature !== undefined);
    if (tKey) out.push({ external_id: `tasmota:${id}:SNS:${tKey}`, kind: 'temperature', name: `${names[0]} อุณหภูมิ` });
    return out.map((d) => ({ ...d, ip, via: 'Tasmota' }));
  },
  async read(d) {
    const [, , key, sub] = d.external_id.split(':');
    if (key === 'SNS') {
      const s = await getJson(`http://${d.ip}/cm?cmnd=Status%2010`);
      const v = s?.StatusSNS?.[sub];
      return v ? { celsius: v.Temperature, ...(v.Humidity != null ? { humidity: v.Humidity } : {}) } : null;
    }
    const s = await getJson(`http://${d.ip}/cm?cmnd=Status%2011`);
    if (!s?.StatusSTS) return null;
    const st = { on: s.StatusSTS[key] === 'ON' };
    if (s.StatusSTS.Dimmer !== undefined && d.kind === 'light') st.brightness = Math.max(1, s.StatusSTS.Dimmer);
    if (d.kind === 'plug') { const e = await getJson(`http://${d.ip}/cm?cmnd=Status%208`); if (e?.StatusSNS?.ENERGY?.Power != null) st.power_w = Math.round(Number(e.StatusSNS.ENERGY.Power)); }
    return st;
  },
  async send(d, p) {
    const [, , key] = d.external_id.split(':');
    const c = (cmd) => getJson(`http://${d.ip}/cm?cmnd=${encodeURIComponent(cmd)}`, { timeout: 4000 });
    if (p.brightness !== undefined) await c(`Dimmer ${p.brightness}`);
    if (p.on !== undefined) await c(`${key} ${p.on ? 'ON' : 'OFF'}`);
    return this.read(d);
  },
};

// ---------------- WLED (ไฟเส้น LED)
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgbHex = (a = []) => `#${a.slice(0, 3).map((x) => Number(x).toString(16).padStart(2, '0')).join('')}`;
const wled = {
  name: 'WLED',
  async probe(ip) {
    const i = await getJson(`http://${ip}/json/info`, { timeout: 900 });
    if (!i?.leds || !i.ver) return null;
    return [{ external_id: `wled:${mac(i.mac) || ip}`, kind: 'light', name: i.name || 'WLED', ip, via: 'WLED' }];
  },
  async read(d) {
    const s = await getJson(`http://${d.ip}/json/state`);
    if (!s) return null;
    return { on: !!s.on, brightness: Math.max(1, Math.round((s.bri / 255) * 100)), ...(s.seg?.[0]?.col?.[0] ? { color: rgbHex(s.seg[0].col[0]) } : {}) };
  },
  async send(d, p) {
    const body = {};
    if (p.on !== undefined) body.on = p.on;
    if (p.brightness !== undefined) { body.bri = Math.round((p.brightness / 100) * 255); body.on = true; }
    if (p.color) { body.seg = [{ col: [hexRgb(p.color)] }]; body.on = true; }
    await getJson(`http://${d.ip}/json/state`, { method: 'POST', body: JSON.stringify(body), timeout: 4000 });
    return this.read(d);
  },
};

export const DRIVERS = { shelly, tasmota, wled };
export const driverOf = (externalId) => DRIVERS[String(externalId).split(':')[0]] || null;
