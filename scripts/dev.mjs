// npm run dev — เปิด backend (API :3000) + frontend (Vite :5173) พร้อมกัน แล้วเปิดเบราว์เซอร์ให้เอง
// ไม่ต้องติดตั้งแพ็กเกจเพิ่ม · กด Ctrl+C เพื่อปิดทั้งคู่
// ตอนปิด: รอให้ backend ปิดฐานข้อมูลให้เรียบร้อยก่อนเสมอ (ฐานข้อมูลในตัวเสียได้ถ้าถูกฆ่ากลางคัน)
import { spawn, fork } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const BACKEND_STOP_TIMEOUT_MS = 20000;

function run(cmd, args, opts = {}) {
  return spawn(cmd, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32', ...opts });
}

// ติดตั้ง dependency ให้อัตโนมัติถ้ายังไม่มี node_modules
for (const dir of ['backend', 'frontend']) {
  if (!existsSync(path.join(root, dir, 'node_modules'))) {
    console.log(`[dev] ติดตั้งแพ็กเกจใน ${dir} ...`);
    const r = await new Promise((res) => run(npm, ['--prefix', dir, 'install']).on('exit', res));
    if (r !== 0) process.exit(r ?? 1);
  }
}

// backend: รันตัวเฝ้าไฟล์โดยตรง (มีช่อง IPC ไว้สั่ง "ปิดอย่างปลอดภัย")
const backend = fork(path.join(root, 'backend', 'scripts', 'dev-watch.mjs'), [], { cwd: path.join(root, 'backend'), stdio: 'inherit' });
const frontend = run(npm, ['--prefix', 'frontend', 'run', 'dev', '--', '--open']);

let stopping = false;
function stopAll(code = 0) {
  if (stopping) return;
  stopping = true;
  if (frontend.exitCode === null) frontend.kill();
  if (backend.exitCode === null && backend.connected) {
    console.log('\n[dev] กำลังปิด backend และฐานข้อมูลอย่างปลอดภัย...');
    backend.send('shutdown');
    backend.once('exit', () => process.exit(code));
    setTimeout(() => { console.warn('[dev] backend ปิดไม่ทันเวลา'); process.exit(code); }, BACKEND_STOP_TIMEOUT_MS);
  } else {
    setTimeout(() => process.exit(code), 300);
  }
}
backend.on('exit', (code) => stopAll(code ?? 0));
frontend.on('exit', (code) => stopAll(code ?? 0));
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => stopAll(0));
