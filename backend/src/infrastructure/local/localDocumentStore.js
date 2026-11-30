import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { tooLarge } from '../../domain/errors.js';
import { dayKey, hourOf, dayStart } from '../shared/time.js';

/**
 * สำรองเมื่อใช้ MongoDB ไม่ได้ (สำหรับทดลอง/เดโมบนเครื่องเดียว) — อินเทอร์เฟซเหมือนชั้น MongoDB ทุกเมธอด
 * เหตุการณ์ พลังงาน กล่องแจ้งเตือน เก็บเป็น JSON · ไฟล์สื่อเก็บในโฟลเดอร์ data/media
 */
export function createLocalDocumentStore(config) {
  fs.mkdirSync(config.dataDir, { recursive: true });
  const jsonFile = path.join(config.dataDir, 'store.json');
  const mediaDir = path.join(config.dataDir, 'media');
  fs.mkdirSync(mediaDir, { recursive: true });

  let db = {};
  try { db = JSON.parse(fs.readFileSync(jsonFile, 'utf8')); } catch { /* ไฟล์ใหม่ */ }
  db.events ||= []; db.energyDays ||= {}; db.notes ||= [];
  const now = Date.now();
  db.events = db.events.filter((e) => now - new Date(e.at) < config.eventTtlDays * 864e5);
  db.notes = db.notes.filter((e) => now - new Date(e.at) < 60 * 864e5);
  for (const [k, d] of Object.entries(db.energyDays)) if (now - dayStart(d.date) > config.energyTtlDays * 864e5) delete db.energyDays[k];

  let timer;
  const flush = () => fs.writeFileSync(jsonFile, JSON.stringify(db));
  const save = () => { clearTimeout(timer); timer = setTimeout(flush, 300); };
  const stamp = (d) => ({ _id: crypto.randomUUID(), at: new Date().toISOString(), ...d, ...(d.at ? { at: new Date(d.at).toISOString() } : {}) });
  const byAtDesc = (a, b) => new Date(b.at) - new Date(a.at);
  const hasMediaOf = (e) => !!(e.snapshotMediaId || e.clipMediaId);

  // ---------------------------------------------------------------- เหตุการณ์
  const events = {
    add: async (d) => { const x = stamp(d); db.events.push(x); save(); return x; },
    addMany: async (docs) => { const out = docs.map((d) => stamp(d)); db.events.push(...out); save(); return out.map((x) => x._id); },
    async list(houseId, { types, from, to, deviceId, hasMedia, unacked, before, limit = 50 } = {}) {
      return db.events.filter((e) => e.houseId === houseId
        && (!types?.length || types.includes(e.type))
        && (!deviceId || e.deviceId === deviceId)
        && (!hasMedia || hasMediaOf(e))
        && (!unacked || !e.ackAt)
        && (!from || new Date(e.at) >= new Date(from))
        && (!to || new Date(e.at) < new Date(to))
        && (!before || new Date(e.at) < new Date(before)))
        .sort(byAtDesc).slice(0, Math.min(limit, 200));
    },
    findById: async (id) => db.events.find((e) => e._id === id) ?? null,
    countSince: async (date) => db.events.filter((e) => new Date(e.at) > date).length,
    async countByType(houseId, since) {
      const out = {};
      for (const e of db.events) if (e.houseId === houseId && new Date(e.at) >= since) out[e.type] = (out[e.type] || 0) + 1;
      return out;
    },
    async countByDay(since, houseId) {
      const m = new Map();
      for (const e of db.events) if (new Date(e.at) >= since && (!houseId || e.houseId === houseId)) { const k = dayKey(e.at); m.set(k, (m.get(k) || 0) + 1); }
      return [...m].sort(([a], [b]) => a.localeCompare(b)).map(([date, n]) => ({ date, n }));
    },
    unackedCount: async (houseId) => db.events.filter((e) => e.houseId === houseId && !e.ackAt && ['warning', 'critical'].includes(e.severity)).length,
    attachMedia: async (id, kind, mediaId) => {
      const e = db.events.find((x) => x._id === id);
      if (e) { e[kind === 'snapshot' ? 'snapshotMediaId' : 'clipMediaId'] = mediaId; save(); }
    },
    ack: async (id, userId) => { const e = db.events.find((x) => x._id === id); if (e) { e.ackAt = new Date().toISOString(); e.ackBy = userId; save(); } },
    ackAll: async (houseId, userId) => { for (const e of db.events) if (e.houseId === houseId && !e.ackAt) { e.ackAt = new Date().toISOString(); e.ackBy = userId; } save(); },
    latestSnapshots: async (houseId, limit = 12) => db.events.filter((e) => e.houseId === houseId && e.snapshotMediaId).sort(byAtDesc).slice(0, limit),
  };

  // ---------------------------------------------------------------- พลังงาน (bucket รายวัน)
  const key = (houseId, date) => `${houseId}|${date}`;
  const flatten = (d) => Array.from({ length: 24 }, (_, hr) => {
    const v = d.h?.[hr];
    return v ? { at: new Date(dayStart(d.date).getTime() + hr * 36e5), load: v.l || 0, solar: v.s || 0 } : null;
  }).filter(Boolean);
  const daysOf = (houseId, fromKey, toKey) => Object.values(db.energyDays)
    .filter((d) => d.houseId === houseId && d.date >= fromKey && (!toKey || d.date <= toKey))
    .sort((a, b) => a.date.localeCompare(b.date));
  const energy = {
    async addReading({ houseId, at = new Date(), loadKwh = 0, solarKwh = 0 }) {
      const date = dayKey(at); const hr = hourOf(at); const k = key(houseId, date);
      const d = (db.energyDays[k] ||= { houseId, date, h: {}, load: 0, solar: 0 });
      const slot = (d.h[hr] ||= { l: 0, s: 0 });
      slot.l += loadKwh; slot.s += solarKwh; d.load += loadKwh; d.solar += solarKwh;
      save();
      return { houseId, date, hour: hr };
    },
    async putDays(days) { for (const d of days) db.energyDays[key(d.houseId, d.date)] = { houseId: d.houseId, date: d.date, h: d.h, load: d.load, solar: d.solar }; save(); },
    hours: async (houseId, fromKey, toKey) => daysOf(houseId, fromKey, toKey).flatMap(flatten),
    daily: async (houseId, fromKey, toKey) => daysOf(houseId, fromKey, toKey).map((d) => ({ date: d.date, load: d.load, solar: d.solar })),
    hasData: async (houseId) => Object.values(db.energyDays).some((d) => d.houseId === houseId),
    housesWithData: async () => [...new Set(Object.values(db.energyDays).map((d) => d.houseId))],
  };

  // ---------------------------------------------------------------- กล่องแจ้งเตือน + บันทึกการส่ง
  const notifications = {
    add: async (d) => { const x = stamp(d); db.notes.push(x); save(); return x; },
    addMany: async (docs) => { db.notes.push(...docs.map((d) => stamp(d))); save(); },
    list: async (userId, { unread, before, limit = 30 } = {}) => db.notes
      .filter((n) => n.userId === userId && (!unread || !n.readAt) && (!before || new Date(n.at) < new Date(before)))
      .sort(byAtDesc).slice(0, Math.min(limit, 100)),
    unreadCount: async (userId) => db.notes.filter((n) => n.userId === userId && !n.readAt).length,
    async markRead(userId, ids) {
      for (const n of db.notes) if (n.userId === userId && !n.readAt && (!ids?.length || ids.includes(n._id))) n.readAt = new Date().toISOString();
      save();
    },
    async deliveryLog({ channel, ok, page = 1, size = 30 } = {}) {
      const rows = db.notes.filter((n) => n.deliveries?.length
        && (!channel && ok === undefined || n.deliveries.some((d) => (!channel || d.channel === channel) && (ok === undefined || d.ok === ok))))
        .sort(byAtDesc);
      const s = Math.min(Number(size) || 30, 100); const p = Math.max(Number(page) || 1, 1);
      return { items: rows.slice((p - 1) * s, p * s).map(({ _id, userId, type, severity, deliveries, at }) => ({ _id, userId, type, severity, deliveries, at })), total: rows.length, page: p, size: s };
    },
    async deliveryStats(since) {
      const out = {};
      for (const n of db.notes) {
        if (new Date(n.at) < since) continue;
        for (const d of n.deliveries || []) { const c = (out[d.channel] ||= { sent: 0, failed: 0 }); d.ok ? c.sent++ : c.failed++; }
      }
      return out;
    },
  };

  // ---------------------------------------------------------------- ไฟล์สื่อ
  const metaPath = (id) => path.join(mediaDir, `${id}.json`);
  const dataPath = (id) => path.join(mediaDir, id);
  const safeId = (id) => (/^[0-9a-f-]{36}$/.test(String(id)) ? String(id) : null);
  const media = {
    async save({ stream, filename, contentType, metadata, maxBytes }) {
      const id = crypto.randomUUID();
      let size = 0;
      const counter = new Transform({
        transform(chunk, _e, cb) { size += chunk.length; size > maxBytes ? cb(tooLarge(`ไฟล์ใหญ่เกิน ${Math.round(maxBytes / 1048576)} MB`)) : cb(null, chunk); },
      });
      try { await pipeline(stream, counter, fs.createWriteStream(dataPath(id))); }
      catch (e) { fs.rmSync(dataPath(id), { force: true }); throw e; }
      fs.writeFileSync(metaPath(id), JSON.stringify({ filename, contentType, metadata, size, uploadedAt: new Date().toISOString() }));
      return { id, size };
    },
    async stat(id) {
      if (!safeId(id) || !fs.existsSync(metaPath(id))) return null;
      const m = JSON.parse(fs.readFileSync(metaPath(id), 'utf8'));
      return { id, size: m.size, contentType: m.contentType, metadata: m.metadata || {}, uploadedAt: new Date(m.uploadedAt) };
    },
    read: (id, { start, end } = {}) => fs.createReadStream(dataPath(id), start === undefined ? {} : { start, end }),
    async remove(id) { if (safeId(id)) { fs.rmSync(dataPath(id), { force: true }); fs.rmSync(metaPath(id), { force: true }); } },
    async listOlderThan(date) {
      const out = [];
      for (const f of fs.readdirSync(mediaDir).filter((x) => x.endsWith('.json'))) {
        const s = await media.stat(f.slice(0, -5));
        if (s && s.uploadedAt < date) out.push(s);
      }
      return out;
    },
  };

  return { kind: 'local', events, energy, notifications, media, close: async () => { clearTimeout(timer); flush(); } };
}
