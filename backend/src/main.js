import { config } from './config/env.js';
import { compose } from './composition.js';
import { buildApp } from './interfaces/http/app.js';

let ctx;
try {
  ctx = await compose(config);
} catch (e) {
  console.error('\n[เริ่มระบบไม่สำเร็จ]', e.message);
  if (/ECONNREFUSED|password authentication|does not exist|ENOTFOUND/i.test(e.message)) {
    console.error('ตรวจ PG_URL / MONGO_URL ใน backend/.env ว่าเซิร์ฟเวอร์ฐานข้อมูลเปิดอยู่และรหัสผ่านถูกต้อง (หรือลบค่าเหล่านั้นเพื่อใช้ฐานข้อมูลในตัว)');
  }
  process.exit(1);
}

const app = await buildApp({ ...ctx, config });
await app.listen({ port: config.port, host: '0.0.0.0' });
console.log(`\n  Smart Home พร้อมใช้งาน  ->  http://localhost:${config.port}`);
console.log(`  ที่เก็บข้อมูล: ${ctx.meta.postgres} · เหตุการณ์: ${ctx.meta.events} · รูป/วิดีโอ: ${ctx.meta.media}\n`);

ctx.jobs.start(); // งานเบื้องหลัง: ลบสื่อหมดอายุ, ใบแจ้งหนี้ค้างชำระ, อุปกรณ์ออฟไลน์

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => { await app.close(); await ctx.shutdown(); process.exit(0); });
}
