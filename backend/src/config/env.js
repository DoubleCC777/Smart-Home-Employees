import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// อ่านไฟล์ backend/.env (รูปแบบ KEY=VALUE) โดยไม่ต้องใช้แพ็กเกจเพิ่ม ตัวแปรจากระบบมีสิทธิ์เหนือกว่า
function loadDotEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
    if (!m || line.trim().startsWith('#')) continue;
    process.env[m[1]] ??= m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}
loadDotEnv(path.join(root, '.env'));

const env = process.env;
const num = (k, d) => (env[k] === undefined || env[k] === '' ? d : Number(env[k]));

export const config = Object.freeze({
  root,
  dataDir: env.DATA_DIR || path.join(root, 'data'),
  webDist: path.resolve(root, '../frontend/dist'),
  port: num('PORT', 3000),
  isProd: env.NODE_ENV === 'production',
  jwtSecret: env.JWT_SECRET || 'dev-secret-change-me',
  pgUrl: env.PG_URL || '',
  pgSsl: env.PG_SSL === '1',
  mongoUrl: env.MONGO_URL || '',
  embeddedMongo: env.EMBEDDED_MONGO !== '0',
  adminEmail: (env.ADMIN_EMAIL || 'admin@smarthome.local').toLowerCase(),
  adminPassword: env.ADMIN_PASSWORD || '',
  eventTtlDays: num('EVENT_TTL_DAYS', 30),
  energyTtlDays: num('ENERGY_TTL_DAYS', 400),
  seedDemo: env.SEED_DEMO !== '0',
  // หน้าเอกสาร API (Swagger) ที่ /docs · เปิดเป็นค่าเริ่มต้นในโหมดพัฒนา, production ต้องตั้ง DOCS=1
  docs: env.DOCS === '1' || (env.DOCS !== '0' && env.NODE_ENV !== 'production'),
  publicUrl: (env.PUBLIC_URL || '').replace(/\/$/, ''),
  staleMinutes: num('DEVICE_STALE_MINUTES', 10),
  mediaMaxMb: num('MEDIA_MAX_MB', 200),
  mediaDefaultDays: num('MEDIA_RETENTION_DAYS', 30),
  backupAuto: env.BACKUP_AUTO !== '0',
  backupKeep: num('BACKUP_KEEP', 10), // เก็บไฟล์สำรองล่าสุด 10 ไฟล์ เกินนี้ลบไฟล์เก่าทิ้งอัตโนมัติ
  backupKey: env.BACKUP_KEY || '',
  sessionHours: num('SESSION_HOURS', 24),
  corsOrigins: (env.CORS_ORIGINS || '').split(',').map((x) => x.trim()).filter(Boolean),
  signedUrlSeconds: num('SIGNED_URL_SECONDS', 600),
});

if (config.isProd && config.jwtSecret === 'dev-secret-change-me') {
  throw new Error('ตั้ง JWT_SECRET ก่อนรันในโหมด production');
}
