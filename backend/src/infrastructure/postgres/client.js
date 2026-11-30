import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// ถ้าฐานข้อมูลที่ระบุใน PG_URL ยังไม่มี ให้สร้างให้ (ต้องมีสิทธิ์ CREATEDB)
async function ensureDatabase(url, ssl) {
  const u = new URL(url);
  const name = decodeURIComponent(u.pathname.slice(1));
  if (!/^[\w-]+$/.test(name)) return;
  u.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: u.toString(), ...(ssl ? { ssl: { rejectUnauthorized: false } } : {}) });
  try {
    await admin.connect();
    const r = await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [name]);
    if (!r.rows.length) { await admin.query(`CREATE DATABASE "${name}"`); console.log(`[postgres] สร้างฐานข้อมูล ${name}`); }
  } catch (e) {
    console.warn('[postgres] ตรวจ/สร้างฐานข้อมูลอัตโนมัติไม่ได้:', e.message);
  } finally { await admin.end().catch(() => {}); }
}

async function migrate(db, exec) {
  await exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now())');
  const dir = path.join(here, 'migrations');
  for (const f of fs.readdirSync(dir).filter((x) => /^\d+_.*\.sql$/.test(x)).sort()) {
    if ((await db.query('SELECT 1 FROM schema_migrations WHERE name=$1', [f])).rows.length) continue;
    await exec(fs.readFileSync(path.join(dir, f), 'utf8'));
    await db.query('INSERT INTO schema_migrations(name) VALUES ($1)', [f]);
    console.log('[postgres] migrate', f);
  }
}

/** PG_URL ตั้งไว้ -> PostgreSQL จริง, ไม่ตั้ง -> PGlite (Postgres ในตัว เก็บไฟล์ใน data/pg) */
export async function openPostgres(config) {
  let db; let kind;
  if (config.pgUrl) {
    await ensureDatabase(config.pgUrl, config.pgSsl);
    db = new pg.Pool({ connectionString: config.pgUrl, ...(config.pgSsl ? { ssl: { rejectUnauthorized: false } } : {}) });
    await db.query('SELECT 1'); // ล้มเหลวตรงนี้ = ต่อไม่ได้ จะแจ้งสาเหตุชัดเจนตอนเริ่ม
    kind = 'postgres';
    console.log('[postgres] ต่อ PostgreSQL:', config.pgUrl.replace(/:[^:@/]*@/, ':***@'));
    await migrate(db, (sql) => db.query(sql));
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    fs.mkdirSync(config.dataDir, { recursive: true });
    db = new PGlite(path.join(config.dataDir, 'pg'));
    await db.waitReady;
    kind = 'pglite';
    console.log('[postgres] ใช้ PostgreSQL ในตัว (PGlite) — ตั้ง PG_URL ใน .env เพื่อใช้ Postgres จริง');
    await migrate(db, (sql) => db.exec(sql));
  }
  // ทรานแซกชัน: ใช้การเชื่อมต่อเดียวตลอดงาน ล้มเหลวแล้วย้อนกลับทั้งหมด
  const tx = async (fn) => {
    if (kind === 'pglite') return db.transaction((t) => fn({ query: (s, p) => t.query(s, p) }));
    const c = await db.connect();
    try { await c.query('BEGIN'); const r = await fn({ query: (s, p) => c.query(s, p) }); await c.query('COMMIT'); return r; }
    catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
  };
  return { kind, query: (sql, params) => db.query(sql, params), tx, end: async () => (db.end ? db.end() : db.close()) };
}
