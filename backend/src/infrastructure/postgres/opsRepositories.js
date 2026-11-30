// ที่เก็บข้อมูลของงานปฏิบัติการ: รายงานรายเดือน · แจ้งใบแจ้งหนี้ · ควบคุมอุปกรณ์ · PDPA · สำรอง/กู้คืน
const one = async (p) => (await p).rows[0] ?? null;
const many = async (p) => (await p).rows;
const num = async (p) => Number((await p).rows[0]?.c ?? 0);
const ident = (n) => `"${String(n).replace(/"/g, '""')}"`;

export function createOpsRepositories(db) {
  const q = (sql, params) => db.query(sql, params);

  // ---------------------------------------------------------------- รายงานรายเดือน
  const reports = {
    async monthly(period) {
      const inv = await one(q(
        `SELECT coalesce(sum(total) FILTER (WHERE status='paid'),0)::float AS paid, count(*) FILTER (WHERE status='paid')::int AS paid_n,
                coalesce(sum(total) FILTER (WHERE status IN ('issued','overdue')),0)::float AS outstanding, count(*) FILTER (WHERE status IN ('issued','overdue'))::int AS outstanding_n
         FROM invoices WHERE period=$1`, [period]));
      const overdue = await many(q(
        `SELECT i.no, i.total::float AS total, i.due_date, h.unit_no, p.name AS project FROM invoices i JOIN houses h ON h.id=i.house_id LEFT JOIN projects p ON p.id=h.project_id
         WHERE i.status='overdue' ORDER BY i.due_date LIMIT 50`));
      const overdueTotal = await one(q("SELECT coalesce(sum(total),0)::float AS t, count(*)::int AS n FROM invoices WHERE status='overdue'"));
      const offline = await many(q(
        `SELECT d.name, d.kind, h.unit_no, p.name AS project FROM devices d JOIN houses h ON h.id=d.house_id LEFT JOIN projects p ON p.id=h.project_id
         WHERE d.status='offline' ORDER BY p.name, h.unit_no LIMIT 100`));
      const [y, m] = period.split('-').map(Number);
      const from = new Date(Date.UTC(y, m - 1, 1)); const to = new Date(Date.UTC(y, m, 1));
      return {
        period,
        mrr: await num(q("SELECT coalesce(sum(p.price_month),0) c FROM subscriptions s JOIN packages p ON p.id=s.package_id WHERE s.status='active'")),
        activeSubscriptions: await num(q("SELECT count(*) c FROM subscriptions WHERE status IN ('active','trial')")),
        paid: inv.paid, paidCount: inv.paid_n, outstanding: inv.outstanding, outstandingCount: inv.outstanding_n,
        overdue, overdueCount: overdueTotal.n, overdueTotal: overdueTotal.t, offline,
        newUsers: await num(q('SELECT count(*) c FROM users WHERE created_at >= $1 AND created_at < $2', [from, to])),
        houses: await num(q('SELECT count(*) c FROM houses')),
      };
    },
  };

  // ---------------------------------------------------------------- แจ้งใบแจ้งหนี้
  const INV_JOIN = `SELECT i.id, i.no, i.house_id, i.package_name, i.period, i.total::float AS total, i.due_date, i.status, h.unit_no, p.name AS project
    FROM invoices i JOIN houses h ON h.id=i.house_id LEFT JOIN projects p ON p.id=h.project_id`;
  const invoiceNotify = {
    unsent: () => many(q(`${INV_JOIN} WHERE i.status='issued' AND i.sent_at IS NULL ORDER BY i.created_at LIMIT 200`)),
    dueSoon: (days) => many(q(`${INV_JOIN} WHERE i.status='issued' AND i.reminded_at IS NULL AND i.sent_at IS NOT NULL AND i.due_date <= CURRENT_DATE + $1::int ORDER BY i.due_date LIMIT 200`, [days])),
    overdueUnnoticed: (repeatDays) => many(q(`${INV_JOIN} WHERE i.status='overdue' AND (i.overdue_notice_at IS NULL OR i.overdue_notice_at < now() - make_interval(days => $1::int)) ORDER BY i.due_date LIMIT 200`, [repeatDays])),
    mark: (id, col) => q(`UPDATE invoices SET ${{ sent: 'sent_at', reminded: 'reminded_at', overdue: 'overdue_notice_at' }[col]}=now() WHERE id=$1`, [id]),
    /** ผู้รับ: เจ้าของบ้านที่ใช้งานอยู่ พร้อมช่องทาง LINE */
    recipients: (houseId) => many(q(
      `SELECT u.id, u.name, u.email, nc.line_user_id, coalesce(nc.line_enabled, true) AS line_enabled
       FROM memberships m JOIN users u ON u.id=m.user_id LEFT JOIN notification_channels nc ON nc.user_id=u.id
       WHERE m.house_id=$1 AND m.role='owner' AND m.status='active' AND u.status='active'`, [houseId])),
  };

  // ---------------------------------------------------------------- ควบคุมอุปกรณ์
  const commands = {
    create: ({ deviceId, houseId, action, requestedBy }) => one(q('INSERT INTO device_commands(device_id,house_id,action,requested_by) VALUES ($1,$2,$3,$4) RETURNING *', [deviceId, houseId, action, requestedBy])),
    findById: (id) => one(q('SELECT * FROM device_commands WHERE id=$1', [id])),
    pending: (houseId) => many(q(
      `SELECT c.id, c.device_id, c.action, c.created_at, d.kind, d.name, d.serial FROM device_commands c JOIN devices d ON d.id=c.device_id
       WHERE c.house_id=$1 AND c.status='pending' AND c.created_at > now() - interval '5 minutes' ORDER BY c.created_at`, [houseId])),
    finish: (id, status, result) => one(q("UPDATE device_commands SET status=$2, result=$3, done_at=now() WHERE id=$1 AND status='pending' RETURNING *", [id, status, result ?? null])),
    expireOld: () => q("UPDATE device_commands SET status='failed', result='หมดเวลา — อุปกรณ์ไม่ตอบสนอง', done_at=now() WHERE status='pending' AND created_at < now() - interval '5 minutes'"),
    recent: (houseId, limit = 20) => many(q(
      `SELECT c.id, c.action, c.status, c.result, c.created_at, c.done_at, d.name AS device, u.name AS by
       FROM device_commands c JOIN devices d ON d.id=c.device_id LEFT JOIN users u ON u.id=c.requested_by WHERE c.house_id=$1 ORDER BY c.created_at DESC LIMIT $2`, [houseId, limit])),
    setState: (deviceId, state) => q('UPDATE devices SET state=$2::jsonb WHERE id=$1', [deviceId, JSON.stringify(state)]),
  };

  // ---------------------------------------------------------------- PDPA
  const privacy = {
    consents: (userId) => many(q('SELECT kind, version, accepted, at FROM consents WHERE user_id=$1', [userId])),
    setConsent: (userId, kind, version, accepted) => q(
      `INSERT INTO consents(user_id,kind,version,accepted,at) VALUES ($1,$2,$3,$4,now())
       ON CONFLICT (user_id,kind) DO UPDATE SET version=$3, accepted=$4, at=now()`, [userId, kind, version, accepted]),
    createRequest: ({ userId, email, kind, reason }) => one(q('INSERT INTO data_requests(user_id,user_email,kind,reason) VALUES ($1,$2,$3,$4) RETURNING *', [userId, email, kind, reason])),
    openRequest: (userId, kind) => one(q("SELECT * FROM data_requests WHERE user_id=$1 AND kind=$2 AND status='pending'", [userId, kind])),
    myRequests: (userId) => many(q('SELECT id, kind, status, reason, result_note, created_at, handled_at FROM data_requests WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20', [userId])),
    listRequests: (status) => many(q(
      `SELECT r.id, r.user_id, r.user_email, r.kind, r.status, r.reason, r.result_note, r.created_at, r.handled_at, u.name
       FROM data_requests r LEFT JOIN users u ON u.id=r.user_id ${status ? 'WHERE r.status=$1' : ''} ORDER BY (r.status='pending') DESC, r.created_at DESC LIMIT 200`, status ? [status] : [])),
    findRequest: (id) => one(q('SELECT * FROM data_requests WHERE id=$1', [id])),
    finishRequest: (id, status, note, by) => one(q("UPDATE data_requests SET status=$2, result_note=$3, handled_by=$4, handled_at=now() WHERE id=$1 AND status='pending' RETURNING *", [id, status, note ?? null, by])),
    pendingCount: () => num(q("SELECT count(*) c FROM data_requests WHERE status='pending'")),
    /** บ้านที่ผู้ใช้เป็นเจ้าของ และมีสมาชิกคนอื่นที่ยังใช้งานอยู่ (ต้องโอนสิทธิ์ก่อนลบบัญชี) */
    ownedHousesWithOthers: (userId) => many(q(
      `SELECT h.id, h.unit_no FROM memberships m JOIN houses h ON h.id=m.house_id
       WHERE m.user_id=$1 AND m.role='owner' AND m.status='active'
         AND EXISTS (SELECT 1 FROM memberships o WHERE o.house_id=m.house_id AND o.user_id<>$1 AND o.status='active')
         AND NOT EXISTS (SELECT 1 FROM memberships o2 WHERE o2.house_id=m.house_id AND o2.user_id<>$1 AND o2.status='active' AND o2.role='owner')`, [userId])),
    /** ข้อมูลของผู้ใช้เองทั้งหมดที่เก็บไว้ในฐานข้อมูลหลัก (สำหรับส่งออกตามสิทธิ์ PDPA) */
    async exportUser(userId) {
      const user = await one(q('SELECT id,email,name,phone,platform_role,status,created_at,last_login_at FROM users WHERE id=$1', [userId]));
      return {
        user,
        memberships: await many(q('SELECT m.role,m.status,m.expires_at,m.created_at,h.unit_no,p.name AS project FROM memberships m JOIN houses h ON h.id=m.house_id LEFT JOIN projects p ON p.id=h.project_id WHERE m.user_id=$1', [userId])),
        consents: await many(q('SELECT kind,version,accepted,at FROM consents WHERE user_id=$1', [userId])),
        notification_prefs: await many(q('SELECT house_id,event_types,channels,quiet_from,quiet_to,away_only FROM notification_prefs WHERE user_id=$1', [userId])),
        line_linked: !!(await one(q('SELECT 1 FROM notification_channels WHERE user_id=$1 AND line_user_id IS NOT NULL', [userId]))),
        push_devices: await many(q('SELECT user_agent,created_at,last_ok_at FROM push_subscriptions WHERE user_id=$1', [userId])),
        presence: await many(q('SELECT house_id,state,distance_m,updated_at FROM presence WHERE user_id=$1', [userId])),
        data_requests: await many(q('SELECT kind,status,reason,created_at,handled_at FROM data_requests WHERE user_id=$1', [userId])),
        audit: await many(q('SELECT at,action,target FROM audit_logs WHERE actor_id=$1 ORDER BY id DESC LIMIT 500', [userId])),
      };
    },
    /** ลบ/ทำให้ไม่สามารถระบุตัวตนได้: ข้อมูลส่วนตัวถูกล้าง ส่วนที่กฎหมายต้องเก็บ (ใบแจ้งหนี้ของบ้าน, audit) คงไว้โดยไม่ผูกชื่อ */
    async anonymizeUser(userId, hash) {
      await q("UPDATE users SET email=$2, name='ผู้ใช้ที่ถูกลบ', phone=NULL, password_hash=$3, pin_hash=NULL, status='suspended', sessions_valid_after=now() WHERE id=$1", [userId, `deleted-${userId}@deleted.invalid`, hash]);
      await q("UPDATE memberships SET status='revoked' WHERE user_id=$1", [userId]);
      for (const t of ['notification_channels', 'notification_prefs', 'push_subscriptions', 'presence', 'consents']) await q(`DELETE FROM ${t} WHERE user_id=$1`, [userId]);
    },
  };

  // ---------------------------------------------------------------- สำรอง/กู้คืน (ตรรกะระดับตาราง ใช้ได้ทั้ง Postgres จริงและ PGlite)
  const backup = {
    async tables() {
      const names = (await many(q("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> 'schema_migrations'"))).map((r) => r.tablename);
      const fks = await many(q("SELECT conrelid::regclass::text AS child, confrelid::regclass::text AS parent FROM pg_constraint WHERE contype='f'"));
      const strip = (s) => s.replace(/^public\./, '').replace(/^"(.*)"$/, '$1');
      const deps = new Map(names.map((n) => [n, new Set()]));
      for (const f of fks) { const c = strip(f.child); const p = strip(f.parent); if (c !== p && deps.has(c) && deps.has(p)) deps.get(c).add(p); }
      const ordered = []; const seen = new Set();
      const visit = (n) => { if (seen.has(n)) return; seen.add(n); for (const p of deps.get(n)) visit(p); ordered.push(n); };
      for (const n of names.sort()) visit(n);
      return ordered; // ตารางแม่มาก่อนตารางลูก
    },
    async dump() {
      const out = {};
      for (const t of await backup.tables()) out[t] = (await one(q(`SELECT coalesce(json_agg(t),'[]'::json) AS j FROM ${ident(t)} t`))).j;
      return out;
    },
    /** แทนที่ข้อมูลทั้งหมดด้วยข้อมูลจากไฟล์สำรอง (ทำในทรานแซกชันเดียว: ผิดพลาดแล้วย้อนกลับ) */
    async restore(data) {
      const known = await backup.tables();
      const missing = Object.keys(data).filter((t) => !known.includes(t));
      if (missing.length) throw new Error(`ไฟล์สำรองมีตารางที่ฐานข้อมูลนี้ไม่มี: ${missing.join(', ')} (ต้อง migrate ให้เวอร์ชันตรงกันก่อน)`);
      await db.tx(async (t) => {
        await t.query(`TRUNCATE ${known.map(ident).join(', ')} RESTART IDENTITY CASCADE`);
        for (const name of known) {
          const rows = data[name];
          if (!rows?.length) continue;
          await t.query(`INSERT INTO ${ident(name)} SELECT * FROM json_populate_recordset(null::${ident(name)}, $1::json)`, [JSON.stringify(rows)]);
        }
        const numericId = (await t.query("SELECT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='id' AND data_type IN ('bigint','integer')")).rows.map((r) => r.table_name);
        for (const name of known.filter((n) => numericId.includes(n))) {
          const seq = (await t.query('SELECT pg_get_serial_sequence($1, $2) AS s', [ident(name), 'id'])).rows[0]?.s;
          if (seq) await t.query(`SELECT setval($1, greatest((SELECT coalesce(max(id),0) FROM ${ident(name)}), 1))`, [seq]);
        }
      });
      return known.length;
    },
  };

  return { reports, invoiceNotify, commands, privacy, backup };
}
