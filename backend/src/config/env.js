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
  residentDist: path.resolve(root, '../resident-web/dist'),
  // ส่วนลูกบ้าน: SMS สำหรับ OTP
  smsProvider: env.SMS_PROVIDER || 'console',
  smsApiKey: env.SMS_API_KEY || '',
  smsApiSecret: env.SMS_API_SECRET || '',
  smsSender: env.SMS_SENDER || '',
  // แสดงรหัส OTP ในคำตอบ API เพื่อทดสอบ (ห้ามเปิดในระบบจริง) — ค่าเริ่มต้น: เปิดเมื่อไม่ใช่ production และยังไม่ได้ตั้ง SMS จริง
  // ฉบับของเงื่อนไข/ประกาศความเป็นส่วนตัว — เปลี่ยนเมื่อแก้เนื้อหา → ลูกบ้านต้องยอมรับใหม่
  pdpaVersion: env.PDPA_VERSION || '1.0 (5 ธ.ค. 2569)',
  // วิธีเปิดใช้งาน/ลืม PIN: approval = รอนิติบุคคลอนุมัติในหลังบ้าน (ค่าเริ่มต้น) · otp = รหัสทาง SMS
  residentActivation: env.RESIDENT_ACTIVATION === 'otp' ? 'otp' : 'approval',
  // ใส่อุปกรณ์ทดลอง (ไฟ แอร์ ม่าน ปลั๊ก เซนเซอร์) ให้บ้านที่ยังไม่มีอุปกรณ์ เพื่อเดโม — ระบบจริงตั้ง RESIDENT_DEMO_DEVICES=0
  residentDemoDevices: env.RESIDENT_DEMO_DEVICES === undefined ? env.SEED_DEMO !== '0' : env.RESIDENT_DEMO_DEVICES === '1',
  otpDevEcho: env.OTP_DEV_ECHO === undefined ? env.NODE_ENV !== 'production' : env.OTP_DEV_ECHO === '1',
  port: num('PORT', 3000),
  isProd: env.NODE_ENV === 'production',
  jwtSecret: env.JWT_SECRET || 'dev-secret-change-me',
  // ตัวเชื่อมอุปกรณ์: กุญแจเข้ารหัสค่าลับ (ไม่ตั้ง = ใช้ JWT_SECRET) · อนุญาตที่อยู่ในวงแลน (ใช้ทดสอบ/ติดตั้งในบ้านเท่านั้น)
  integrationKey: env.INTEGRATION_KEY || '',
  integrationsAllowPrivate: env.INTEGRATIONS_ALLOW_PRIVATE === '1',
  // บัญชี Tuya ของโครงการ (ไม่บังคับ): แอดมินจับคู่บัญชี Smart Life ของลูกบ้านกับบ้านได้ ลูกบ้านไม่ต้องมีคีย์เอง
  tuyaAccessId: env.TUYA_ACCESS_ID || '',
  tuyaAccessSecret: env.TUYA_ACCESS_SECRET || '',
  tuyaRegion: env.TUYA_REGION || 'us',
  tuyaBaseOverride: env.TUYA_BASE_URL || '',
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
