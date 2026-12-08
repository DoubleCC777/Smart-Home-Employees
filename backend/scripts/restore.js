// กู้คืนข้อมูลจากไฟล์สำรอง:  npm run restore -- <ไฟล์.json.gz[.enc]> --yes
//  - แทนที่ข้อมูลใน PostgreSQL (และ MongoDB ถ้ามีในไฟล์) ทั้งหมด · ไม่รวมรูป/คลิป
//  - ต้องหยุดเซิร์ฟเวอร์ (npm start) ก่อนรัน โดยเฉพาะเมื่อใช้ฐานข้อมูลในตัว (PGlite) เปิดพร้อมกันสองโปรเซสไม่ได้
//  - ไฟล์ที่เข้ารหัส (.enc) ต้องตั้ง BACKUP_KEY ใน .env หรือสภาพแวดล้อม
import path from 'node:path';
import { config } from '../src/config/env.js';
import { openPostgres } from '../src/infrastructure/postgres/client.js';
import { createOpsRepositories } from '../src/infrastructure/postgres/opsRepositories.js';
import { openDocumentStore } from '../src/infrastructure/mongo/connection.js';
import { createMongoBackup } from '../src/infrastructure/mongo/backup.js';
import { readBackupFile } from '../src/application/backupService.js';
import { acquireDataLock } from '../src/infrastructure/instanceLock.js';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
if (!file) { console.error('usage: npm run restore -- <backup-file> --yes'); process.exit(1); }
const full = path.resolve(file);

let data;
try { data = readBackupFile(full, config.backupKey); } catch (e) { console.error('อ่านไฟล์สำรองไม่ได้:', e.message); process.exit(1); }
const tables = Object.keys(data.postgres || {});
console.log(`ไฟล์สำรองเมื่อ ${data.createdAt} · PostgreSQL ${tables.length} ตาราง · MongoDB ${data.mongo ? Object.keys(data.mongo).length : 0} คอลเลกชัน`);
if (!args.includes('--yes')) { console.log('\nนี่จะ "แทนที่" ข้อมูลปัจจุบันทั้งหมด — เติม --yes เพื่อยืนยัน'); process.exit(0); }

const lock = acquireDataLock(config.dataDir, "restore");
if (!lock.ok) {
  console.error(`ฐานข้อมูลถูกใช้อยู่โดยโปรเซส ${lock.holder.pid} (${lock.holder.what || "backend"}) — ปิด backend / npm run dev ก่อน แล้วค่อยรันคำสั่งนี้`);
  process.exit(1);
}
const pg = await openPostgres(config);
const ops = createOpsRepositories(pg);
try {
  const n = await ops.backup.restore(data.postgres);
  console.log(`✔ กู้คืน PostgreSQL ${n} ตารางแล้ว`);
  if (data.mongo) {
    const docs = await openDocumentStore(config);
    if (docs.kind === 'mongodb') { await createMongoBackup().restore(data.mongo); console.log('✔ กู้คืน MongoDB แล้ว'); }
    else console.log('• ข้าม MongoDB (ไม่ได้เชื่อมต่อ MongoDB จริง)');
    await docs.close?.();
  }
  console.log('เสร็จสิ้น — เริ่มเซิร์ฟเวอร์ใหม่ได้');
} catch (e) {
  console.error('กู้คืนไม่สำเร็จ (PostgreSQL ย้อนกลับแล้ว ไม่เสียหาย):', e.message);
  process.exitCode = 1;
} finally { await pg.end(); }
