// npm run dev (backend) — รันเซิร์ฟเวอร์แล้วรีสตาร์ตเองเมื่อแก้ไฟล์ใน src/
//
// ทำไมไม่ใช้ `node --watch`: บน Windows มันฆ่าโปรเซสทันทีตอนรีสตาร์ต (ไม่มีโอกาสปิดฐานข้อมูล)
// ถ้าฐานข้อมูลในตัว (PGlite) กำลังเขียน checkpoint อยู่พอดี ไฟล์ใน data/pg จะเสียและเปิดไม่ขึ้นอีก
// สคริปต์นี้จึง "ขอให้ปิดตัว" ผ่าน IPC ก่อน (เซิร์ฟเวอร์ปิด HTTP + ปิดฐานข้อมูลเรียบร้อย) แล้วค่อยเริ่มใหม่
import { fork } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const entry = path.join(root, 'src', 'main.js');
const FORCE_KILL_MS = 15000; // ถ้าปิดตัวเองไม่ได้ภายในเวลานี้จริงๆ ค่อยบังคับ (กันค้าง)

let child = null;
let restarting = false;
let stopping = false;
let forceTimer;

function start() {
  child = fork(entry, process.argv.slice(2), { cwd: root, stdio: 'inherit' });
  child.on('exit', (code) => {
    clearTimeout(forceTimer);
    child = null;
    if (stopping) process.exit(0);
    if (restarting) { restarting = false; start(); return; }
    console.log(`\n[dev] backend หยุดทำงาน (code ${code}) — แก้ไฟล์ใน src/ แล้วบันทึก เพื่อเริ่มใหม่`);
  });
}

function askToStop() {
  if (!child) return;
  try { child.send('shutdown'); } catch { /* ช่อง IPC ปิดไปแล้ว */ }
  clearTimeout(forceTimer);
  forceTimer = setTimeout(() => {
    if (child) { console.warn('[dev] backend ไม่ยอมปิดตัวภายในเวลา — บังคับปิด'); child.kill(); }
  }, FORCE_KILL_MS);
}

function restart(file) {
  if (stopping) return;
  console.log(`\n[dev] ${file || 'ไฟล์'} เปลี่ยน — กำลังปิดฐานข้อมูลอย่างปลอดภัยแล้วรีสตาร์ต...`);
  if (!child) { start(); return; }
  if (restarting) return;
  restarting = true;
  askToStop();
}

let debounce;
fs.watch(path.join(root, 'src'), { recursive: true }, (_ev, file) => {
  if (!file || !/\.(js|mjs|cjs|json|sql)$/.test(file) || /\.test\./.test(file)) return;
  clearTimeout(debounce);
  debounce = setTimeout(() => restart(file), 300);
});

// Ctrl+C / ปิดหน้าต่าง: ให้ backend ปิดฐานข้อมูลก่อนแล้วค่อยออก
function stopAll() {
  if (stopping) return;
  stopping = true;
  if (!child) process.exit(0);
  askToStop();
}
process.on('SIGINT', stopAll);
process.on('SIGTERM', stopAll);
process.on('SIGHUP', stopAll);
// ถูกเรียกจาก npm run dev ที่โฟลเดอร์หลัก (scripts/dev.mjs): รับคำสั่งปิดผ่าน IPC และปิดตามถ้าตัวแม่หายไป
process.on('message', (m) => { if (m === 'shutdown') stopAll(); });
process.on('disconnect', stopAll);

start();
