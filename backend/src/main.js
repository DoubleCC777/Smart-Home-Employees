import net from 'node:net';
import { config } from './config/env.js';
import { compose } from './composition.js';
import { buildApp } from './interfaces/http/app.js';
import { acquireDataLock } from './infrastructure/instanceLock.js';

// ---- ห้ามมี backend สองตัวใช้ฐานข้อมูลเดียวกัน ----
// PGlite / MongoDB ในตัว เปิดพร้อมกันสองโปรเซสไม่ได้ — ถ้าเปิดซ้อน ไฟล์ใน data/pg จะเสีย
// 1) ตรวจพอร์ต (เจอตัวที่รันเต็มที่แล้ว)  2) ล็อกโฟลเดอร์ข้อมูล (เจอตัวที่กำลังเริ่ม/กำลังเปิดฐานข้อมูลอยู่)
const refuse = (why) => {
  console.error(`\n[เริ่มระบบไม่สำเร็จ] ${why}`);
  console.error('ปิดตัวเดิมก่อน (Ctrl+C ในหน้าต่างนั้น) แล้วค่อยรันใหม่ · ตัวนี้ยังไม่ได้เปิดฐานข้อมูล ข้อมูลจึงปลอดภัย');
  process.exit(1);
};
const portFree = await new Promise((resolve) => {
  const s = net.createServer().once('error', () => resolve(false)).once('listening', () => s.close(() => resolve(true)));
  s.listen(config.port, '0.0.0.0');
});
if (!portFree) refuse(`พอร์ต ${config.port} ถูกใช้อยู่ — มี backend อีกตัวรันอยู่แล้ว (เช่น npm run dev / npm start ในหน้าต่างอื่น)`);
const lock = acquireDataLock(config.dataDir, 'backend');
if (!lock.ok) refuse(`ฐานข้อมูลถูกใช้อยู่โดยโปรเซส ${lock.holder.pid} (${lock.holder.what || 'backend'} เริ่มเมื่อ ${lock.holder.since || '?'})`);

// ---- ปิดระบบอย่างปลอดภัย: ปิด HTTP แล้วปิดฐานข้อมูลก่อนออกเสมอ ----
// PGlite ถ้าถูกฆ่ากลางคันตอนเขียน checkpoint ไฟล์ใน data/pg จะเสีย
// รับคำสั่งได้ 3 ทาง: Ctrl+C / SIGTERM, ข้อความ "shutdown" จาก scripts/dev-watch.mjs,
// และโปรเซสแม่หายไป (ช่อง IPC ขาด) — เช่น หน้าต่าง npm run dev ถูกปิด
let ctx; let app; let closing = false;
async function shutdown(reason) {
  if (closing) return;
  closing = true;
  if (!ctx) return; // ยังเปิดฐานข้อมูลไม่เสร็จ: รอให้เสร็จก่อน แล้วค่อยปิด (ดูด้านล่าง)
  console.log(`\n[ปิดระบบ] ${reason} — กำลังปิดฐานข้อมูล...`);
  try { await app?.close(); } catch (e) { console.error('[ปิดระบบ] ปิด HTTP ไม่สำเร็จ:', e.message); }
  try { await ctx.shutdown(); console.log('[ปิดระบบ] ปิดฐานข้อมูลเรียบร้อย'); } catch (e) { console.error('[ปิดระบบ] ปิดฐานข้อมูลไม่สำเร็จ:', e.message); }
  lock.release();
  process.exit(0);
}
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => shutdown(sig));
process.on('message', (m) => { if (m === 'shutdown') shutdown('รีสตาร์ต/ปิดจาก npm run dev'); });
process.on('disconnect', () => shutdown('โปรเซสแม่ปิดไปแล้ว'));

try {
  ctx = await compose(config);
} catch (e) {
  console.error('\n[เริ่มระบบไม่สำเร็จ]', e.message);
  if (/ECONNREFUSED|password authentication|does not exist|ENOTFOUND/i.test(e.message)) {
    console.error('ตรวจ PG_URL / MONGO_URL ใน backend/.env ว่าเซิร์ฟเวอร์ฐานข้อมูลเปิดอยู่และรหัสผ่านถูกต้อง (หรือลบค่าเหล่านั้นเพื่อใช้ฐานข้อมูลในตัว)');
  }
  if (/PGlite failed to initialize/i.test(e.message)) {
    console.error('ฐานข้อมูลในตัว (backend/data/pg) เสียหาย — กู้คืนจากไฟล์สำรอง: npm --prefix backend run restore -- data/backups/<ไฟล์ล่าสุด> --yes');
  }
  process.exit(1);
}

if (closing) { closing = false; await shutdown('ได้รับคำสั่งปิดระหว่างเริ่มระบบ'); }
app = await buildApp({ ...ctx, config });
await app.listen({ port: config.port, host: '0.0.0.0' });
console.log(`\n  Smart Home พร้อมใช้งาน  ->  http://localhost:${config.port}`);
console.log(`  ที่เก็บข้อมูล: ${ctx.meta.postgres} · เหตุการณ์: ${ctx.meta.events} · รูป/วิดีโอ: ${ctx.meta.media}\n`);

ctx.jobs.start(); // งานเบื้องหลัง: ลบสื่อหมดอายุ, ใบแจ้งหนี้ค้างชำระ, อุปกรณ์ออฟไลน์, สำรองข้อมูล

// สำรองข้อมูลตอนเริ่มระบบ ถ้าไฟล์ล่าสุดเก่ากว่า 1 ชั่วโมง — ถ้าฐานข้อมูลเสีย จะเสียข้อมูลไม่เกินช่วงนั้น
ctx.services.backup?.runIfOlderThan?.(3600e3)
  .then((r) => { if (r) console.log(`[backup] สำรองข้อมูลตอนเริ่มระบบ ${r.name} (${Math.round(r.size / 1024)} KB)`); })
  .catch((e) => console.warn('[backup] สำรองตอนเริ่มระบบไม่สำเร็จ:', e.message));
