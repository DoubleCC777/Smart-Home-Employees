// ใช้: npm run reset-db -- --yes
// ล้างข้อมูลทั้งหมด (Postgres + MongoDB/ไฟล์ในเครื่อง) แล้วเริ่มใหม่ — ครั้งถัดไปที่ npm start จะสร้างแอดมินและข้อมูลเดโมให้ (ถ้า SEED_DEMO=1)
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import mongoose from 'mongoose';
import { config } from '../src/config/env.js';
import { acquireDataLock } from '../src/infrastructure/instanceLock.js';

if (!process.argv.includes('--yes')) {
  console.error('คำสั่งนี้ลบข้อมูลทั้งหมด! ถ้าแน่ใจให้รัน: npm run reset-db -- --yes');
  process.exit(1);
}
const lock = acquireDataLock(config.dataDir, "reset-db");
if (!lock.ok) {
  console.error(`ฐานข้อมูลถูกใช้อยู่โดยโปรเซส ${lock.holder.pid} (${lock.holder.what || "backend"}) — ปิด backend / npm run dev ก่อน แล้วค่อยรันคำสั่งนี้`);
  process.exit(1);
}
if (config.pgUrl) {
  const c = new pg.Client({ connectionString: config.pgUrl });
  await c.connect();
  await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await c.end();
  console.log('ล้าง PostgreSQL แล้ว:', config.pgUrl.replace(/:[^:@/]*@/, ':***@'));
} else {
  fs.rmSync(path.join(config.dataDir, 'pg'), { recursive: true, force: true });
  console.log('ล้าง Postgres ในตัวแล้ว');
}
if (config.mongoUrl) {
  try { await mongoose.connect(config.mongoUrl, { serverSelectionTimeoutMS: 5000 }); await mongoose.connection.dropDatabase(); await mongoose.disconnect(); console.log('ล้าง MongoDB แล้ว'); }
  catch (e) { console.warn('ล้าง MongoDB ไม่ได้:', e.message); }
}
for (const f of ['store.json', 'media', 'mongo']) fs.rmSync(path.join(config.dataDir, f), { recursive: true, force: true });
console.log('เสร็จแล้ว — รัน npm start เพื่อเริ่มใหม่');
