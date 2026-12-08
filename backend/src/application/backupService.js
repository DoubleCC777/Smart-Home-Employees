import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { invalid, notFound } from '../domain/errors.js';
import { bangkokParts } from './reportService.js';

const NAME_RE = /^backup-\d{8}-\d{6}\.json\.gz(\.enc)?$/;
const MAGIC = Buffer.from('SHBK1');

/** เข้ารหัส AES-256-GCM ด้วยคีย์ที่สกัดจาก BACKUP_KEY — ไฟล์สำรองมีข้อมูลลูกค้า ควรเข้ารหัสเมื่อเก็บนอกเครื่อง */
export function encrypt(buf, secret) {
  const salt = crypto.randomBytes(16); const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', crypto.scryptSync(secret, salt, 32), iv);
  const body = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), body]);
}
export function decrypt(buf, secret) {
  if (!buf.subarray(0, 5).equals(MAGIC)) throw invalid('ไฟล์สำรองเข้ารหัสไม่ถูกต้อง');
  const salt = buf.subarray(5, 21); const iv = buf.subarray(21, 33); const tag = buf.subarray(33, 49);
  const d = crypto.createDecipheriv('aes-256-gcm', crypto.scryptSync(secret, salt, 32), iv);
  d.setAuthTag(tag);
  try { return Buffer.concat([d.update(buf.subarray(49)), d.final()]); } catch { throw invalid('ถอดรหัสไม่สำเร็จ — คีย์ BACKUP_KEY ไม่ตรงหรือไฟล์เสียหาย'); }
}

/** อ่านไฟล์สำรอง (gz, อาจเข้ารหัส) เป็นออบเจ็กต์ */
export function readBackupFile(file, secret) {
  let buf = fs.readFileSync(file);
  if (file.endsWith('.enc')) { if (!secret) throw invalid('ไฟล์นี้เข้ารหัส ต้องตั้ง BACKUP_KEY'); buf = decrypt(buf, secret); }
  return JSON.parse(zlib.gunzipSync(buf).toString('utf8'));
}

/** สำรองข้อมูล: PostgreSQL (ลูกค้า บ้าน ใบแจ้งหนี้ ตั้งค่า ฯลฯ) + MongoDB (เหตุการณ์ พลังงาน กล่องแจ้งเตือน) · ไม่รวมไฟล์รูป/คลิป */
export function createBackupService({ ops, mongoBackup, config, access, audit }) {
  const dir = path.join(config.dataDir, 'backups');
  const keep = Math.max(Number(config.backupKeep) || 10, 1);
  const list = () => {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter((f) => NAME_RE.test(f)).sort().reverse().map((name) => {
      const st = fs.statSync(path.join(dir, name));
      return { name, size: st.size, at: st.mtime, encrypted: name.endsWith('.enc') };
    });
  };
  const pathOf = (name) => { if (!NAME_RE.test(String(name))) throw invalid('ชื่อไฟล์ไม่ถูกต้อง'); const p = path.join(dir, name); if (!fs.existsSync(p)) throw notFound('ไม่พบไฟล์สำรอง'); return p; };

  async function create() {
    fs.mkdirSync(dir, { recursive: true });
    const payload = { format: 1, createdAt: new Date().toISOString(), postgres: await ops.backup.dump(), mongo: mongoBackup ? await mongoBackup.dump() : null };
    let buf = zlib.gzipSync(Buffer.from(JSON.stringify(payload)));
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
    let name = `backup-${stamp}.json.gz`;
    if (config.backupKey) { buf = encrypt(buf, config.backupKey); name += '.enc'; }
    const file = path.join(dir, name);
    fs.writeFileSync(`${file}.tmp`, buf); fs.renameSync(`${file}.tmp`, file);
    for (const old of list().slice(keep)) fs.rmSync(path.join(dir, old.name), { force: true });
    return { name, size: buf.length, tables: Object.keys(payload.postgres).length, mongoCollections: payload.mongo ? Object.keys(payload.mongo).length : 0, encrypted: !!config.backupKey };
  }

  return {
    list: async (user) => { access.requireAdmin(user); return { items: list(), keep, encrypted: !!config.backupKey, mediaIncluded: false, mongo: !!mongoBackup }; },
    async createNow(user) { access.requireAdmin(user); const r = await create(); await audit.log(user.id, 'backup.create', r.name); return r; },
    filePath: (user, name) => { access.requireAdmin(user); return pathOf(name); },
    async download(user, name) { const p = this.filePath(user, name); await audit.log(user.id, 'backup.download', name); return p; },
    async remove(user, name) { access.requireAdmin(user); fs.rmSync(pathOf(name), { force: true }); await audit.log(user.id, 'backup.delete', name); return { ok: true }; },
    /** สำรองทันทีถ้าไฟล์ล่าสุดเก่ากว่า maxAgeMs (หรือยังไม่มีเลย) — ใช้ตอนเริ่มระบบ */
    async runIfOlderThan(maxAgeMs, now = new Date()) {
      if (!config.backupAuto) return null;
      const last = list()[0]?.at;
      if (last && now - new Date(last) < maxAgeMs) return null;
      const r = await create();
      await audit.log(null, 'backup.startup', r.name);
      return r;
    },
    /** งานตามรอบ: วันละครั้ง หลัง 03:00 (เวลาไทย) ถ้ายังไม่มีไฟล์ของวันนี้ */
    async runScheduled(now = new Date()) {
      if (!config.backupAuto) return null;
      const bk = bangkokParts(now);
      if (bk.hour < 3) return null;
      const today = list()[0]?.at;
      if (today) { const t = bangkokParts(new Date(today)); if (t.year === bk.year && t.month === bk.month && t.day === bk.day) return null; }
      const r = await create();
      await audit.log(null, 'backup.auto', r.name);
      return r;
    },
  };
}
