// ใช้: npm run reset-admin -- <email> [รหัสผ่านใหม่]
// ตั้งรหัสผ่านและยกให้เป็นแอดมิน ถ้าไม่มีบัญชีจะสร้างใหม่ ถ้าไม่ใส่รหัสผ่านจะสุ่มให้
import crypto from 'node:crypto';
import { config } from '../src/config/env.js';
import { openPostgres } from '../src/infrastructure/postgres/client.js';
import { createPostgresRepositories } from '../src/infrastructure/postgres/repositories.js';
import { createPasswordHasher } from '../src/infrastructure/security/passwordHasher.js';

const email = (process.argv[2] || '').toLowerCase();
if (!email) { console.error('usage: npm run reset-admin -- <email> [password]'); process.exit(1); }
const password = process.argv[3] || crypto.randomBytes(6).toString('base64url');

const pg = await openPostgres(config);
const { users } = createPostgresRepositories(pg);
const hash = await createPasswordHasher().hash(password);
const existing = await users.findByEmail(email);
if (existing) { await users.setPassword(existing.id, hash); await users.setRole(existing.id, 'admin'); await users.setStatus(existing.id, 'active'); }
else await users.create({ email, passwordHash: hash, name: 'ผู้ดูแลระบบ', role: 'admin' });
console.log(`${existing ? 'อัปเดต' : 'สร้าง'}แอดมิน: ${email}\nPASSWORD: ${password}`);
await pg.end();
