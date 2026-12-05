#!/usr/bin/env node
// กล่องฮับในบ้าน — Smart Home 3 in 1
// 1) เปิดครั้งแรก: แสดงรหัสจับคู่ 6 ตัว (บนจอนี้ และหน้าเว็บของกล่อง http://<ip-กล่อง>:8780)
//    เจ้าของบ้านกรอกรหัสในเว็บลูกบ้าน › เชื่อมต่ออุปกรณ์ › กล่องฮับ → กล่องได้โทเคนอัตโนมัติ
// 2) ค้นหาอุปกรณ์ใน WiFi บ้านเอง (Shelly, Tasmota/Sonoff, WLED) ส่งรายการให้เว็บ → เจ้าของบ้านติ๊กนำเข้า
// 3) ดึงคำสั่งจากเว็บ (ไม่ต้องเปิดพอร์ตบ้าน) → สั่งอุปกรณ์ → อ่านสถานะจริง → ยืนยันกลับ
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DRIVERS, driverOf } from './drivers.js';

const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const DATA = path.resolve(arg('data') || process.env.HUB_DATA || 'hub-data.json');
const PORT = Number(arg('port') || process.env.HUB_PORT || 8780);
const DEFAULT_SERVER = 'https://smarthome-i6hs.onrender.com';
const VERSION = '1.0.0';

let cfg = {};
try { cfg = JSON.parse(fs.readFileSync(DATA, 'utf8')); } catch { /* ครั้งแรก */ }
cfg.server = String(arg('server') || process.env.HUB_SERVER || cfg.server || DEFAULT_SERVER).replace(/\/+$/, '');
const save = () => { fs.writeFileSync(DATA, JSON.stringify(cfg, null, 2), { mode: 0o600 }); };
const log = (...a) => console.log(new Date().toLocaleTimeString('th-TH'), ...a);
const api = (p) => `${cfg.server}/api${p}`;
const status = { phase: 'starting', message: '', lastScan: null, scanning: false };
const devices = new Map(); // external_id → { ...device, driver, state, online }

async function req(p, { method = 'GET', body, auth = true } = {}) {
  const r = await fetch(api(p), {
    method, body: body ? JSON.stringify(body) : undefined,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(auth && cfg.token ? { Authorization: `Bearer ${cfg.token}` } : {}) },
    signal: AbortSignal.timeout(15000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || `HTTP ${r.status}`), { status: r.status });
  return j;
}

// ---------------- จับคู่
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.randomBytes(6), (b) => ALPHA[b % ALPHA.length]).join('');
function banner() {
  const c = cfg.code;
  console.log(`\n  ┌──────────────────────────────────────┐\n  │  รหัสจับคู่กล่องฮับ:   ${c.slice(0, 3)}-${c.slice(3)}        │\n  │  กรอกในเว็บลูกบ้าน › เชื่อมต่ออุปกรณ์  │\n  └──────────────────────────────────────┘\n`);
}
async function pairLoop() {
  status.phase = 'pairing';
  if (!cfg.hub_id) { cfg.hub_id = crypto.randomBytes(12).toString('base64url'); cfg.secret = crypto.randomBytes(32).toString('base64url'); }
  if (!cfg.code) cfg.code = newCode();
  save();
  banner();
  let lastAnnounce = 0;
  while (!cfg.token) {
    try {
      if (Date.now() - lastAnnounce > 60_000) {
        try { await req('/hub-pair/announce', { method: 'POST', auth: false, body: { hub_id: cfg.hub_id, secret: cfg.secret, code: cfg.code, model: `${os.platform()}-${os.arch()} v${VERSION}` } }); }
        catch (e) { if (e.status === 409) { cfg.code = newCode(); save(); banner(); continue; } throw e; }
        lastAnnounce = Date.now();
        status.message = 'รอเจ้าของบ้านกรอกรหัสในเว็บ';
      }
      const s = await req(`/hub-pair/status?hub_id=${encodeURIComponent(cfg.hub_id)}&secret=${encodeURIComponent(cfg.secret)}`, { auth: false }).catch((e) => (e.status === 404 ? (lastAnnounce = 0, { status: 'waiting' }) : Promise.reject(e)));
      if (s.status === 'claimed') {
        cfg.integration_id = s.integration_id; cfg.token = s.token; delete cfg.code; save();
        log('✅ จับคู่สำเร็จ — กล่องนี้ผูกกับบ้านแล้ว');
        break;
      }
    } catch (e) { status.message = `ติดต่อเซิร์ฟเวอร์ไม่ได้: ${e.message}`; log(status.message); await sleep(10_000); }
    await sleep(3000);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------- ค้นหาอุปกรณ์ใน WiFi บ้าน
function targets() {
  const extra = String(process.env.HUB_SCAN || arg('scan') || '').split(',').map((s) => s.trim()).filter(Boolean);
  const list = [];
  for (const e of extra) {
    const m = e.match(/^(\d+\.\d+\.\d+)\.0\/24$/);
    if (m) for (let i = 1; i < 255; i++) list.push(`${m[1]}.${i}`); else list.push(e); // ip หรือ ip:port
  }
  if (!extra.length || process.env.HUB_SCAN_LAN === '1') {
    for (const ifs of Object.values(os.networkInterfaces())) {
      for (const a of ifs || []) {
        if (a.family !== 'IPv4' || a.internal) continue;
        const base = a.address.split('.').slice(0, 3).join('.');
        for (let i = 1; i < 255; i++) { const ip = `${base}.${i}`; if (ip !== a.address) list.push(ip); }
      }
    }
  }
  return [...new Set(list)];
}
async function scan() {
  if (status.scanning) return;
  status.scanning = true;
  const ips = targets();
  log(`🔎 ค้นหาอุปกรณ์ใน WiFi บ้าน (${ips.length} ที่อยู่)…`);
  const found = [];
  let i = 0;
  await Promise.all(Array.from({ length: 48 }, async () => {
    while (i < ips.length) {
      const ip = ips[i++];
      for (const [key, drv] of Object.entries(DRIVERS)) {
        const list = await drv.probe(ip).catch(() => null);
        if (list?.length) { found.push(...list.map((d) => ({ ...d, driver: key }))); break; }
      }
    }
  }));
  for (const d of found) {
    const state = await driverOf(d.external_id).read(d).catch(() => null);
    devices.set(d.external_id, { ...d, state: state || {}, online: !!state });
  }
  status.scanning = false; status.lastScan = new Date();
  log(`พบอุปกรณ์ ${found.length} ชิ้น`, found.map((d) => `${d.name} (${d.via} ${d.ip})`).join(', '));
  await req(`/integrations/${cfg.integration_id}/hub/discovered`, { method: 'POST', body: { devices: [...devices.values()].map(pub) } }).catch((e) => log('ส่งรายการอุปกรณ์ไม่สำเร็จ:', e.message));
}
const pub = (d) => ({ external_id: d.external_id, name: d.name, kind: d.kind, state: d.state, online: d.online, via: d.via });

// ---------------- สถานะ + คำสั่ง
const lastSent = new Map();
async function reportStates() {
  const reports = [];
  for (const d of devices.values()) {
    const st = await driverOf(d.external_id).read(d).catch(() => null);
    d.online = !!st; if (st) d.state = st;
    const sig = JSON.stringify([d.online, d.state]);
    if (lastSent.get(d.external_id) !== sig) { reports.push({ device: d.external_id, state: st || undefined, online: !!st }); lastSent.set(d.external_id, sig); }
  }
  if (reports.length) await req(`/integrations/${cfg.integration_id}/report`, { method: 'POST', body: { reports } }).catch((e) => { if (e.status === 401) unpair(); });
}
async function runCommands() {
  let list;
  try { list = await req(`/integrations/${cfg.integration_id}/hub/pending`); }
  catch (e) { if (e.status === 401) unpair(); else status.message = `ติดต่อเซิร์ฟเวอร์ไม่ได้: ${e.message}`; return; }
  status.message = 'เชื่อมต่อแล้ว';
  for (const c of list) {
    const d = devices.get(c.device);
    let body;
    if (!d) body = { command_id: c.id, ok: false, message: 'ฮับไม่พบอุปกรณ์นี้ใน WiFi บ้าน' };
    else {
      try {
        const st = await driverOf(d.external_id).send(d, c.patch);
        if (!st) throw new Error('อุปกรณ์ไม่ตอบ');
        d.state = st; d.online = true; lastSent.set(d.external_id, JSON.stringify([true, st]));
        body = { command_id: c.id, ok: true, state: st };
        log(`✔ ${d.name}`, JSON.stringify(c.patch));
      } catch (e) { body = { command_id: c.id, ok: false, message: e.message }; log(`✘ ${d.name}`, e.message); }
    }
    await req(`/integrations/${cfg.integration_id}/hub/ack`, { method: 'POST', body }).catch(() => {});
  }
}
let paired = false;
function unpair() {
  if (!paired) return;
  log('⚠️ เว็บยกเลิกการจับคู่กล่องนี้แล้ว — เริ่มจับคู่ใหม่');
  paired = false; delete cfg.token; delete cfg.integration_id; cfg.code = newCode(); save();
  main();
}

// ---------------- หน้าเว็บของกล่อง (ในวง WiFi บ้าน)
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
http.createServer((rq, rs) => {
  if (rq.url === '/scan' && rq.method === 'POST' && paired) { scan(); rs.writeHead(303, { Location: '/' }); return rs.end(); }
  const code = cfg.code ? `${cfg.code.slice(0, 3)}-${cfg.code.slice(3)}` : '';
  rs.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  rs.end(`<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="5"><title>กล่องฮับ Smart Home</title>
<style>body{font-family:system-ui,sans-serif;background:#0e0e10;color:#fff;margin:0;padding:24px;max-width:640px;margin:auto}.card{background:#18181b;border-radius:18px;padding:20px;margin:14px 0}
.code{font-size:48px;letter-spacing:6px;font-weight:800;color:#ff6b35;text-align:center;margin:10px 0}.m{color:#aaa}li{margin:6px 0}button{background:#ff6b35;border:0;color:#141416;font-weight:700;border-radius:999px;padding:10px 18px}</style></head><body>
<h2>🏠 กล่องฮับ Smart Home</h2>
${paired ? `<div class="card">✅ เชื่อมกับบ้านแล้ว · ${esc(status.message)}<br><span class="m">ค้นหาล่าสุด ${status.lastScan ? status.lastScan.toLocaleTimeString('th-TH') : '-'}${status.scanning ? ' (กำลังค้นหา…)' : ''}</span>
<form method="post" action="/scan" style="margin-top:12px"><button>ค้นหาอุปกรณ์อีกครั้ง</button></form></div>
<div class="card"><b>อุปกรณ์ใน WiFi บ้าน (${devices.size})</b><ul>${[...devices.values()].map((d) => `<li>${esc(d.name)} <span class="m">· ${esc(d.via)} ${esc(d.ip)} · ${d.online ? 'ออนไลน์' : 'ออฟไลน์'}</span></li>`).join('') || '<li class="m">ยังไม่พบ — รองรับ Shelly, Tasmota (Sonoff ที่แฟลช), WLED</li>'}</ul>
<span class="m">นำเข้าอุปกรณ์ได้ที่เว็บลูกบ้าน › เชื่อมต่ออุปกรณ์ › กล่องฮับ › ค้นหาอุปกรณ์</span></div>`
    : `<div class="card"><div class="m">รหัสจับคู่</div><div class="code">${esc(code)}</div>
<ol><li>เปิดเว็บลูกบ้าน › <b>เชื่อมต่ออุปกรณ์</b></li><li>เลือก <b>กล่องฮับของโครงการ</b></li><li>กรอกรหัสด้านบน</li></ol><span class="m">${esc(status.message)}</span></div>`}
<p class="m">เซิร์ฟเวอร์ ${esc(cfg.server)} · v${VERSION}</p></body></html>`);
}).listen(PORT, () => log(`หน้าเว็บของกล่อง: http://<ip-ของกล่อง>:${PORT}`)).on('error', (e) => log('เปิดหน้าเว็บของกล่องไม่ได้:', e.message));

// ---------------- เริ่มทำงาน
async function main() {
  if (!cfg.token) await pairLoop();
  paired = true;
  status.phase = 'running';
  log(`เชื่อมกับ ${cfg.server} แล้ว (ตัวเชื่อม ${cfg.integration_id})`);
  scan().catch((e) => log('ค้นหาไม่สำเร็จ:', e.message));
  const loop = async (fn, ms) => { while (paired) { await fn().catch((e) => log(e.message)); await sleep(ms); } };
  loop(runCommands, Number(process.env.HUB_CMD_MS || 1500));
  loop(reportStates, Number(process.env.HUB_STATE_MS || 15_000));
  loop(async () => { await sleep(10 * 60_000); if (paired) await scan(); }, 0);
}
process.on('SIGINT', () => process.exit(0));
process.on('SIGTERM', () => process.exit(0));
main();
