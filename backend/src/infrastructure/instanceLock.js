// ล็อกโฟลเดอร์ข้อมูล: ให้มีโปรเซสเดียวเท่านั้นที่เปิดฐานข้อมูลในตัว (PGlite / MongoDB ในตัว) ได้
//
// ทำไมต้องมี: ถ้ามีสองโปรเซสเปิด data/pg พร้อมกัน (เช่น npm run dev สองหน้าต่าง หรือรีสตาร์ตพร้อมกัน)
// ไฟล์ checkpoint ของฐานข้อมูลจะถูกเขียนทับกันและเสีย เปิดไม่ขึ้นอีก
// การตรวจพอร์ตอย่างเดียวกันไม่ได้ เพราะเซิร์ฟเวอร์เริ่มฟังพอร์ต "หลัง" เปิดฐานข้อมูลเสร็จแล้ว
//
// วิธีทำ: สร้างไฟล์ data/backend.lock แบบ exclusive (wx) พร้อม pid ของเรา
// ถ้ามีไฟล์อยู่แล้วแต่โปรเซสเจ้าของตายไปแล้ว (ถูกปิดกะทันหัน) ถือว่าล็อกค้าง ลบแล้วล็อกใหม่
import fs from 'node:fs';
import path from 'node:path';

const alive = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
};

/**
 * @returns {{ ok: true, release: () => void } | { ok: false, holder: { pid: number, what?: string, since?: string } }}
 */
export function acquireDataLock(dataDir, what = 'backend') {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, 'backend.lock');
  const body = JSON.stringify({ pid: process.pid, what, since: new Date().toISOString() });
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      fs.writeFileSync(file, body, { flag: 'wx' });
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        try { if (JSON.parse(fs.readFileSync(file, 'utf8')).pid === process.pid) fs.rmSync(file, { force: true }); } catch { /* ไม่มีไฟล์แล้ว */ }
      };
      process.once('exit', release);
      return { ok: true, release };
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let holder = {};
      try { holder = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* ไฟล์เสีย/ว่าง = ถือว่าค้าง */ }
      if (alive(holder.pid) && holder.pid !== process.pid) return { ok: false, holder };
      fs.rmSync(file, { force: true }); // ล็อกค้างจากโปรเซสที่ตายไปแล้ว
    }
  }
  return { ok: false, holder: { pid: 0 } };
}
