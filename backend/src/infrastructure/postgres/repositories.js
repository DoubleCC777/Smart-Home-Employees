// ที่เก็บข้อมูลถาวรทั้งหมดใน PostgreSQL (SQL อยู่ที่นี่ที่เดียว) ชั้นบนเรียกผ่านเมธอดเหล่านี้เท่านั้น
const one = async (p) => (await p).rows[0] ?? null;
const many = async (p) => (await p).rows;
const count = async (p) => Number((await p).rows[0].c);

/** ตัวช่วยสร้าง WHERE แบบไดนามิกและการแบ่งหน้า */
function builder() {
  const where = []; const params = [];
  const add = (sql, ...vals) => {
    let s = sql;
    for (const v of vals) { params.push(v); s = s.replace('?', `$${params.length}`); }
    where.push(s);
  };
  const p = (v) => { params.push(v); return `$${params.length}`; };
  const clause = () => (where.length ? `WHERE ${where.join(' AND ')}` : '');
  return { add, p, params, clause };
}
const pageOf = ({ page = 1, size = 20 } = {}) => {
  const s = Math.min(Math.max(Number(size) || 20, 1), 200);
  const pg = Math.max(Number(page) || 1, 1);
  return { size: s, page: pg, offset: (pg - 1) * s };
};
const like = (q) => `%${String(q).trim().replace(/[%_]/g, (m) => `\\${m}`)}%`;
const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));

export function createPostgresRepositories(db) {
  const q = (sql, params) => db.query(sql, params);

  async function paged(baseSql, b, { page, size, order }, mapRow) {
    const pg = pageOf({ page, size });
    const total = await count(q(`SELECT count(*) c FROM (${baseSql} ${b.clause()}) t`, b.params));
    const rows = await many(q(`${baseSql} ${b.clause()} ORDER BY ${order} LIMIT ${pg.size} OFFSET ${pg.offset}`, b.params));
    return { items: mapRow ? rows.map(mapRow) : rows, total, page: pg.page, size: pg.size };
  }

  /** UPDATE เฉพาะฟิลด์ที่อนุญาต */
  async function patch(table, id, fields, allowed, returning = '*') {
    const f = pick(fields, allowed);
    const keys = Object.keys(f);
    if (!keys.length) return one(q(`SELECT ${returning} FROM ${table} WHERE id=$1`, [id]));
    const sets = keys.map((k, i) => `${k}=$${i + 2}`).join(', ');
    return one(q(`UPDATE ${table} SET ${sets} WHERE id=$1 RETURNING ${returning}`, [id, ...keys.map((k) => f[k])]));
  }

  // ---------------------------------------------------------------- ผู้ใช้
  const USER_COLS = 'id,email,name,phone,platform_role,status,last_login_at,created_at,must_change_password,(pin_hash IS NOT NULL) AS has_pin';
  const users = {
    create: ({ email, passwordHash, name, role = 'user', phone = null, mustChange = false }) =>
      one(q(`INSERT INTO users(email,password_hash,name,platform_role,phone,must_change_password) VALUES ($1,$2,$3,$4,$5,$6) RETURNING ${USER_COLS}`,
        [email, passwordHash, name, role, phone, mustChange])),
    findByEmail: (email) => one(q('SELECT * FROM users WHERE email=$1', [email])),
    findById: (id) => one(q(`SELECT ${USER_COLS} FROM users WHERE id=$1`, [id])),
    findAuth: (id) => one(q('SELECT * FROM users WHERE id=$1', [id])),
    count: () => count(q('SELECT count(*) c FROM users')),
    list: () => many(q(`SELECT ${USER_COLS} FROM users ORDER BY created_at DESC LIMIT 500`)),
    search({ q: text, role, status, page, size }) {
      const b = builder();
      if (text) { const v = like(text); b.add('(u.email ILIKE ? OR u.name ILIKE ? OR coalesce(u.phone,\'\') ILIKE ?)', v, v, v); }
      if (role) b.add('u.platform_role = ?', role);
      if (status) b.add('u.status = ?', status);
      return paged(`SELECT u.id,u.email,u.name,u.phone,u.platform_role,u.status,u.last_login_at,u.created_at,
        (SELECT count(*) FROM memberships m WHERE m.user_id=u.id AND m.status='active')::int AS houses FROM users u`, b,
      { page, size, order: 'u.created_at DESC' });
    },
    update: (id, f) => patch('users', id, f, ['name', 'phone', 'platform_role'], USER_COLS),
    setRole: (id, role) => q('UPDATE users SET platform_role=$1 WHERE id=$2', [role, id]),
    // เปลี่ยน/รีเซ็ตรหัสผ่าน → โทเคนที่ออกก่อนหน้านี้ใช้ไม่ได้อีก และปลดล็อกบัญชี
    setPassword: (id, hash, mustChange = false) => q('UPDATE users SET password_hash=$1, must_change_password=$3, sessions_valid_after=now(), login_fails=0, locked_until=NULL WHERE id=$2', [hash, id, mustChange]),
    findSession: (id) => one(q('SELECT id, platform_role, status, sessions_valid_after FROM users WHERE id=$1', [id])),
    /** นับรหัสผ่านผิดแบบอะตอมมิก ครบ maxFails แล้วล็อก lockMinutes นาที */
    loginFailed: (id, maxFails, lockMinutes) => one(q(
      `UPDATE users SET login_fails=login_fails+1,
         locked_until = CASE WHEN login_fails+1 >= $2 THEN now() + make_interval(mins => $3) ELSE locked_until END
       WHERE id=$1 RETURNING login_fails, locked_until`, [id, maxFails, lockMinutes])),
    setStatus: (id, status) => q('UPDATE users SET status=$1 WHERE id=$2', [status, id]),
    setPin: (id, hash) => q('UPDATE users SET pin_hash=$1, pin_fails=0 WHERE id=$2', [hash, id]),
    /** นับ PIN ผิดแบบอะตอมมิก คืนจำนวนครั้งที่ผิดสะสม */
    pinReset: (id) => q('UPDATE users SET pin_fails=0 WHERE id=$1', [id]),
    pinFailed: async (id) => (await one(q('UPDATE users SET pin_fails=pin_fails+1 WHERE id=$1 RETURNING pin_fails', [id])))?.pin_fails ?? 0,
    touchLogin: (id) => q('UPDATE users SET last_login_at=now(), pin_fails=0, login_fails=0, locked_until=NULL WHERE id=$1', [id]),
    housesOf: (id) => many(q(`SELECT h.id, h.unit_no, p.name AS project, m.role, m.status FROM memberships m
      JOIN houses h ON h.id=m.house_id LEFT JOIN projects p ON p.id=h.project_id WHERE m.user_id=$1 ORDER BY p.name, h.unit_no`, [id])),
    managers: () => many(q("SELECT id,name,email FROM users WHERE platform_role IN ('admin','developer') AND status='active' ORDER BY name")),
  };

  // ---------------------------------------------------------------- โครงการและบ้าน
  const PROJECT_FIELDS = ['name', 'code', 'company', 'address', 'province', 'phone', 'planned_units', 'status', 'lat', 'lng', 'kind', 'tax_id', 'contact_name', 'contact_email', 'open_hours'];
  const HOUSE_FIELDS = ['unit_no', 'house_no', 'zone', 'house_type', 'area_sqm', 'status', 'meter_no', 'tariff', 'solar_kwp', 'note'];
  const managesSql = `(p.created_by = ? OR EXISTS (SELECT 1 FROM project_staff s WHERE s.project_id=p.id AND s.user_id=?))`;

  const projects = {
    create: (f, createdBy) => {
      const v = pick(f, PROJECT_FIELDS); const keys = Object.keys(v);
      return one(q(`INSERT INTO projects(${[...keys, 'created_by'].join(',')}) VALUES (${[...keys, 'x'].map((_, i) => `$${i + 1}`).join(',')}) RETURNING *`,
        [...keys.map((k) => v[k]), createdBy]));
    },
    update: (id, f) => patch('projects', id, f, PROJECT_FIELDS),
    remove: (id) => q('DELETE FROM projects WHERE id=$1', [id]),
    list: (managerId) => many(managerId
      ? q(`SELECT p.* FROM projects p WHERE ${managesSql.replace('?', '$1').replace('?', '$1')} ORDER BY p.created_at`, [managerId])
      : q('SELECT * FROM projects ORDER BY created_at')),
    search({ q: text, status, kind, managerId, page, size }) {
      const b = builder();
      if (text) { const v = like(text); b.add('(p.name ILIKE ? OR coalesce(p.code,\'\') ILIKE ? OR coalesce(p.province,\'\') ILIKE ? OR coalesce(p.company,\'\') ILIKE ?)', v, v, v, v); }
      if (status) b.add('p.status = ?', status);
      // kind: ประเภทเดียว หรือหลายประเภทคั่นด้วยจุลภาค เช่น office,factory
      if (kind) b.add('p.kind = ANY(?::text[])', String(kind).split(',').map((s) => s.trim()).filter(Boolean));
      if (managerId) b.add(managesSql, managerId, managerId);
      return paged(`SELECT p.*, u.name AS created_by_name,
          (SELECT count(*) FROM houses h WHERE h.project_id=p.id)::int AS houses,
          (SELECT count(*) FROM houses h WHERE h.project_id=p.id AND h.status IN ('transferred','occupied'))::int AS handed_over,
          (SELECT count(*) FROM subscriptions s JOIN houses h ON h.id=s.house_id WHERE h.project_id=p.id AND s.status IN ('active','trial'))::int AS subscribed
        FROM projects p LEFT JOIN users u ON u.id=p.created_by`, b, { page, size, order: 'p.created_at DESC' });
    },
    findById: (id) => one(q('SELECT p.*, u.name AS created_by_name FROM projects p LEFT JOIN users u ON u.id=p.created_by WHERE p.id=$1', [id])),
    managesProject: async (userId, projectId) => !!(await one(q(`SELECT 1 FROM projects p WHERE p.id=$3 AND ${managesSql.replace('?', '$1').replace('?', '$2')}`, [userId, userId, projectId]))),
    managesHouse: async (userId, houseId) => !!(await one(q(`SELECT 1 FROM houses h JOIN projects p ON p.id=h.project_id WHERE h.id=$3 AND ${managesSql.replace('?', '$1').replace('?', '$2')}`, [userId, userId, houseId]))),
    houseExists: async (houseId) => !!(await one(q('SELECT 1 FROM houses WHERE id=$1', [houseId]))),
    countHouses: (projectId) => count(q('SELECT count(*) c FROM houses WHERE project_id=$1', [projectId])),

    staff: (projectId) => many(q(`SELECT u.id,u.name,u.email,u.phone,s.title FROM project_staff s JOIN users u ON u.id=s.user_id WHERE s.project_id=$1 ORDER BY u.name`, [projectId])),
    addStaff: (projectId, userId, title) => q(`INSERT INTO project_staff(project_id,user_id,title) VALUES ($1,$2,$3) ON CONFLICT (project_id,user_id) DO UPDATE SET title=$3`, [projectId, userId, title || null]),
    removeStaff: (projectId, userId) => q('DELETE FROM project_staff WHERE project_id=$1 AND user_id=$2', [projectId, userId]),

    createHouse: (projectId, f) => {
      const v = pick(typeof f === 'string' ? { unit_no: f } : f, HOUSE_FIELDS); const keys = Object.keys(v);
      return one(q(`INSERT INTO houses(${['project_id', ...keys].join(',')}) VALUES (${['x', ...keys].map((_, i) => `$${i + 1}`).join(',')}) RETURNING *`,
        [projectId, ...keys.map((k) => v[k])]));
    },
    updateHouse: (id, f) => patch('houses', id, f, HOUSE_FIELDS),
    /** ลบบ้านพร้อมข้อมูลที่ผูกอยู่ (ใช้เมื่อยังไม่มีผู้อยู่อาศัย) */
    async removeHouse(id) {
      for (const t of ['memberships', 'invitations', 'subscriptions', 'devices', 'detection_rules']) await q(`DELETE FROM ${t} WHERE house_id=$1`, [id]);
      await q('DELETE FROM houses WHERE id=$1', [id]);
    },
    listHouses: (projectId) => many(q(
      `SELECT h.*, (SELECT count(*) FROM memberships m WHERE m.house_id=h.id AND m.status='active')::int AS members,
         pk.name AS package, s.status AS sub_status
       FROM houses h LEFT JOIN subscriptions s ON s.house_id=h.id LEFT JOIN packages pk ON pk.id=s.package_id
       WHERE project_id=$1 ORDER BY h.zone NULLS FIRST, h.unit_no`, [projectId])),
    searchHouses({ q: text, projectId, status, packageId, owner, residents, managerId, page, size }) {
      const b = builder();
      if (text) { const v = like(text); b.add('(h.unit_no ILIKE ? OR coalesce(h.house_no,\'\') ILIKE ? OR coalesce(h.meter_no,\'\') ILIKE ? OR coalesce(ou.name,\'\') ILIKE ? OR p.name ILIKE ?)', v, v, v, v, v); }
      if (projectId) b.add('h.project_id = ?', projectId);
      if (status) b.add('h.status = ?', status);
      if (packageId === 'none') b.add('s.id IS NULL'); else if (packageId) b.add('s.package_id = ?', packageId);
      if (owner === 'yes') b.add('ou.id IS NOT NULL'); if (owner === 'no') b.add('ou.id IS NULL');
      // หน้า ลูกบ้าน: มีคนอยู่ / มีคำขอรออนุมัติ
      if (residents === 'yes') b.add("EXISTS (SELECT 1 FROM memberships mm WHERE mm.house_id=h.id AND mm.status='active')");
      if (residents === 'pending') b.add("EXISTS (SELECT 1 FROM memberships mm WHERE mm.house_id=h.id AND mm.status='pending')");
      if (managerId) b.add(managesSql, managerId, managerId);
      return paged(`SELECT h.id,h.unit_no,h.house_no,h.zone,h.house_type,h.area_sqm,h.status,h.tariff,h.solar_kwp,h.security_mode,h.created_at,
          p.id AS project_id, p.name AS project, pk.name AS package, s.status AS sub_status, s.expires_at AS sub_expires,
          ou.name AS owner_name, ou.phone AS owner_phone,
          (SELECT count(*) FROM devices d WHERE d.house_id=h.id)::int AS devices,
          (SELECT count(*) FROM devices d WHERE d.house_id=h.id AND d.status='online')::int AS devices_online,
          (SELECT count(*) FROM memberships mm WHERE mm.house_id=h.id AND mm.status='active')::int AS members,
          (SELECT count(*) FROM memberships mm WHERE mm.house_id=h.id AND mm.status='pending')::int AS members_pending
        FROM houses h JOIN projects p ON p.id=h.project_id
        LEFT JOIN subscriptions s ON s.house_id=h.id LEFT JOIN packages pk ON pk.id=s.package_id
        LEFT JOIN LATERAL (SELECT u.id,u.name,u.phone FROM memberships m JOIN users u ON u.id=m.user_id
          WHERE m.house_id=h.id AND m.role='owner' AND m.status='active' ORDER BY m.created_at LIMIT 1) ou ON true`, b,
      { page, size, order: 'p.name, h.zone NULLS FIRST, h.unit_no' });
    },
    houseInfo: (houseId) => one(q(`SELECT h.*, p.name AS project, p.address AS project_address, p.province, p.phone AS project_phone,
        p.lat AS project_lat, p.lng AS project_lng
      FROM houses h LEFT JOIN projects p ON p.id=h.project_id WHERE h.id=$1`, [houseId])),
    houseOwner: (houseId) => one(q(`SELECT u.id,u.name,u.email,u.phone FROM memberships m JOIN users u ON u.id=m.user_id
      WHERE m.house_id=$1 AND m.role='owner' AND m.status='active' ORDER BY m.created_at LIMIT 1`, [houseId])),
    housesOfUser: (userId) => many(q(
      `SELECT h.id, h.unit_no, h.house_no, h.security_mode, h.solar_kwp, p.name AS project, m.role, m.status,
         (SELECT count(*) FROM devices d WHERE d.house_id=h.id AND d.kind IN ('camera','doorbell'))::int AS cameras,
         (SELECT count(*) FROM memberships mm WHERE mm.house_id=h.id AND mm.status='active')::int AS members
       FROM memberships m JOIN houses h ON h.id=m.house_id LEFT JOIN projects p ON p.id=h.project_id
       WHERE m.user_id=$1 AND m.status<>'revoked' AND (m.expires_at IS NULL OR m.expires_at > now()) ORDER BY m.created_at`, [userId])),
    setMode: (houseId, mode) => q('UPDATE houses SET security_mode=$1 WHERE id=$2', [mode, houseId]),
    stats: async (projectId) => {
      const c = (sql) => count(q(sql, [projectId]));
      return {
        houses: await c('SELECT count(*) c FROM houses WHERE project_id=$1'),
        claimed: await c(`SELECT count(DISTINCT m.house_id) c FROM memberships m JOIN houses h ON h.id=m.house_id WHERE h.project_id=$1 AND m.role='owner' AND m.status='active'`),
        devicesOnline: await c(`SELECT count(*) c FROM devices d JOIN houses h ON h.id=d.house_id WHERE h.project_id=$1 AND d.status='online'`),
        devicesOffline: await c(`SELECT count(*) c FROM devices d JOIN houses h ON h.id=d.house_id WHERE h.project_id=$1 AND d.status='offline'`),
        subscribed: await c(`SELECT count(*) c FROM subscriptions s JOIN houses h ON h.id=s.house_id WHERE h.project_id=$1 AND s.status IN ('active','trial')`),
        byStatus: await many(q('SELECT status, count(*)::int AS n FROM houses WHERE project_id=$1 GROUP BY status', [projectId])),
      };
    },
    houseIdsOfProject: async (projectId) => (await many(q('SELECT id FROM houses WHERE project_id=$1', [projectId]))).map((r) => r.id),
  };

  // ---------------------------------------------------------------- สมาชิกบ้าน
  const memberships = {
    activeRole: async (userId, houseId) => (await one(q(
      `SELECT role FROM memberships WHERE user_id=$1 AND house_id=$2 AND status='active' AND (expires_at IS NULL OR expires_at > now())`,
      [userId, houseId])))?.role ?? null,
    upsert: ({ userId, houseId, role, status, expiresAt }) => q(
      `INSERT INTO memberships(user_id,house_id,role,status,expires_at) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (user_id,house_id) DO UPDATE SET role=$3, status=$4, expires_at=$5`, [userId, houseId, role, status, expiresAt]),
    listByHouse: (houseId) => many(q(
      `SELECT m.id, m.user_id, u.name, u.email, u.phone, m.role, m.status, m.expires_at, m.created_at,
         pr.state AS presence, pr.updated_at AS presence_at
       FROM memberships m JOIN users u ON u.id=m.user_id
       LEFT JOIN presence pr ON pr.user_id=m.user_id AND pr.house_id=m.house_id
       WHERE m.house_id=$1 AND m.status<>'revoked' ORDER BY m.role, m.created_at`, [houseId])),
    activeMembers: (houseId) => many(q(
      `SELECT m.user_id, u.name, u.email, m.role FROM memberships m JOIN users u ON u.id=m.user_id
       WHERE m.house_id=$1 AND m.status='active' AND u.status='active' AND (m.expires_at IS NULL OR m.expires_at > now())`, [houseId])),
    findById: (id) => one(q('SELECT * FROM memberships WHERE id=$1', [id])),
    setStatus: (id, status) => q('UPDATE memberships SET status=$1 WHERE id=$2', [status, id]),
    setRole: (id, role) => q('UPDATE memberships SET role=$1 WHERE id=$2', [role, id]),
    /** จำนวนที่นั่งที่ใช้ไป: สมาชิกที่ใช้งานได้ (ไม่หมดอายุ) + ถ้า withPending คือรวมคนที่รออนุมัติ */
    countSeats: (houseId, withPending = false) => count(q(
      `SELECT count(*) c FROM memberships WHERE house_id=$1 AND (expires_at IS NULL OR expires_at > now())
       AND status = ANY($2::text[])`, [houseId, withPending ? ['active', 'pending'] : ['active']])),
    countActive: (houseId) => count(q("SELECT count(*) c FROM memberships WHERE house_id=$1 AND status='active'", [houseId])),
    /** เจ้าของบ้านที่ใช้งานอยู่ (ใช้บังคับ: บ้านต้องมีเจ้าของก่อนจึงจะมีลูกบ้านได้) */
    countOwners: (houseId) => count(q("SELECT count(*) c FROM memberships WHERE house_id=$1 AND role='owner' AND status='active' AND (expires_at IS NULL OR expires_at > now())", [houseId])),
  };

  const invitations = {
    create: ({ houseId, tokenHash, role, expiresAt, maxUses, membershipExpiresAt, createdBy }) => q(
      `INSERT INTO invitations(house_id,token_hash,role,expires_at,max_uses,membership_expires_at,created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`, [houseId, tokenHash, role, expiresAt, maxUses, membershipExpiresAt, createdBy]),
    findValid: (tokenHash) => one(q('SELECT * FROM invitations WHERE token_hash=$1 AND expires_at>now() AND used_count<max_uses', [tokenHash])),
    markUsed: (id) => q('UPDATE invitations SET used_count=used_count+1 WHERE id=$1', [id]),
    listActive: (houseId) => many(q(`SELECT id, role, expires_at, max_uses, used_count, created_at FROM invitations
      WHERE house_id=$1 AND expires_at>now() AND used_count<max_uses ORDER BY created_at DESC`, [houseId])),
    revoke: (id, houseId) => q('UPDATE invitations SET expires_at=now() WHERE id=$1 AND house_id=$2', [id, houseId]),
  };

  // ---------------------------------------------------------------- อุปกรณ์
  const DEVICE_COLS = 'id,house_id,kind,name,model,serial,firmware,location,ip,status,state,last_seen,created_at,show_control';
  const DEVICE_FIELDS = ['kind', 'name', 'model', 'serial', 'firmware', 'location', 'ip', 'stream_url', 'status', 'show_control'];
  const devices = {
    list: (houseId) => many(q(`SELECT ${DEVICE_COLS} FROM devices WHERE house_id=$1 ORDER BY kind, created_at`, [houseId])),
    create: (f) => one(q(`INSERT INTO devices(house_id,kind,name,stream_url,model,serial,firmware,location,ip,status,last_seen,show_control)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING ${DEVICE_COLS}`,
    [f.houseId, f.kind, f.name, f.streamUrl ?? null, f.model ?? null, f.serial ?? null, f.firmware ?? null, f.location ?? null, f.ip ?? null, f.status ?? 'offline', f.lastSeen ?? null, f.showControl ?? true])),
    update: (id, f) => patch('devices', id, f, DEVICE_FIELDS, DEVICE_COLS),
    findById: (id) => one(q(`SELECT ${DEVICE_COLS} FROM devices WHERE id=$1`, [id])),
    remove: (id) => q('DELETE FROM devices WHERE id=$1', [id]),
    // อุปกรณ์ที่เปิด/ปิดได้ (ไฟ ปลั๊ก/สวิตช์ ไซเรน): สั่งปิดอยู่ = แสดงเป็นออฟไลน์ทั้งระบบ · เปิด = ออนไลน์
    heartbeat: (id) => q(`UPDATE devices SET last_seen=now(),
      status=CASE WHEN kind IN ('light','switch','siren','ac','fan','curtain','pump','heater','gate') AND (state->>'on') IS DISTINCT FROM 'true' THEN 'offline'
        WHEN kind='lock' AND (state->>'locked') IS DISTINCT FROM 'true' THEN 'offline' ELSE 'online' END WHERE id=$1`, [id]),
    touchOnline: async () => {
      await q("UPDATE devices SET status='offline' WHERE status='online' AND kind IN ('light','switch','siren','ac','fan','curtain','pump','heater','gate') AND (state->>'on') IS DISTINCT FROM 'true'");
      await q("UPDATE devices SET status='offline' WHERE status='online' AND kind='lock' AND (state->>'locked') IS DISTINCT FROM 'true'"); // ประตูไม่ได้ล็อก = ออฟไลน์
      await q("UPDATE devices SET last_seen=now() WHERE status='online'");
    },
    /** หลังสั่งเปิด/ปิดสำเร็จ: เปิด -> ออนไลน์ · ปิด -> ออฟไลน์ */
    setPower: (id, on) => q(`UPDATE devices SET status=$2, last_seen=CASE WHEN $2='online' THEN now() ELSE last_seen END WHERE id=$1`, [id, on ? 'online' : 'offline']),
    countCameras: (houseId) => count(q("SELECT count(*) c FROM devices WHERE house_id=$1 AND kind IN ('camera','doorbell')", [houseId])),
    /** กล้องที่ไม่ส่งสัญญาณเกินกำหนด -> ออฟไลน์ (คืนรายการที่เพิ่งเปลี่ยนสถานะ) */
    markStale: (minutes) => many(q(`UPDATE devices SET status='offline'
      WHERE status='online' AND last_seen < now() - ($1 || ' minutes')::interval RETURNING ${DEVICE_COLS}`, [String(minutes)])),
    search({ q: text, kind, status, projectId, houseId, page, size }) {
      const b = builder();
      if (text) { const v = like(text); b.add('(d.name ILIKE ? OR coalesce(d.serial,\'\') ILIKE ? OR coalesce(d.model,\'\') ILIKE ? OR h.unit_no ILIKE ?)', v, v, v, v); }
      if (kind) b.add('d.kind = ?', kind);
      if (status) b.add('d.status = ?', status);
      if (projectId) b.add('h.project_id = ?', projectId);
      if (houseId) b.add('d.house_id = ?', houseId);
      return paged(`SELECT d.id,d.house_id,d.kind,d.name,d.model,d.serial,d.firmware,d.location,d.ip,d.status,d.last_seen,d.created_at,
          h.unit_no, p.name AS project FROM devices d JOIN houses h ON h.id=d.house_id JOIN projects p ON p.id=h.project_id`, b,
      { page, size, order: 'd.status DESC, p.name, h.unit_no, d.kind' });
    },
  };

  const rules = {
    get: (houseId) => one(q('SELECT * FROM detection_rules WHERE house_id=$1', [houseId])),
    upsert: (houseId, r) => one(q(
      `INSERT INTO detection_rules(house_id,enabled,dwell_seconds,cooldown_minutes,active_from,active_to) VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (house_id) DO UPDATE SET enabled=$2,dwell_seconds=$3,cooldown_minutes=$4,active_from=$5,active_to=$6 RETURNING *`,
      [houseId, r.enabled, r.dwell_seconds, r.cooldown_minutes, r.active_from, r.active_to])),
  };

  // ---------------------------------------------------------------- แพ็กเกจ การสมัคร ใบแจ้งหนี้
  const billing = {
    listPackages: (all = false) => many(q(`SELECT p.*, (SELECT count(*) FROM subscriptions s WHERE s.package_id=p.id AND s.status IN ('active','trial'))::int AS subscribers
      FROM packages p ${all ? '' : 'WHERE active'} ORDER BY sort, price_month`)),
    findPackage: (id) => one(q('SELECT * FROM packages WHERE id=$1', [id])),
    upsertPackage: (p) => (p.id
      ? one(q(`UPDATE packages SET name=$2, price_month=$3, camera_limit=$4, video_days=$5, description=$6, features=$7, active=$8, sort=$9, member_limit=$10 WHERE id=$1 RETURNING *`,
        [p.id, p.name, p.price_month, p.camera_limit, p.video_days, p.description ?? null, JSON.stringify(p.features ?? []), p.active ?? true, p.sort ?? 0, p.member_limit ?? 4]))
      : one(q(`INSERT INTO packages(name,price_month,camera_limit,video_days,description,features,active,sort,member_limit) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (name) DO UPDATE SET price_month=$2, camera_limit=$3, video_days=$4, description=$5, features=$6, active=$7, sort=$8, member_limit=$9 RETURNING *`,
      [p.name, p.price_month, p.camera_limit, p.video_days, p.description ?? null, JSON.stringify(p.features ?? []), p.active ?? true, p.sort ?? 0, p.member_limit ?? 4]))),
    getSubscription: (houseId) => one(q(
      `SELECT s.*, p.name AS package, p.price_month, p.camera_limit, p.video_days, p.member_limit, p.features
       FROM subscriptions s JOIN packages p ON p.id=s.package_id WHERE s.house_id=$1`, [houseId])),
    // วันเริ่มใช้แพ็กเกจ (started_at) = วันตัดรอบบิลทุกเดือน: ระบุเองได้ · ไม่ระบุ → เปลี่ยนแพ็กเกจหรือเพิ่งเปิดใช้งาน = วันนี้ · อื่น ๆ คงวันเดิม
    setSubscription: ({ houseId, packageId, status, expiresAt, startedAt = null }) => one(q(
      `INSERT INTO subscriptions(house_id,package_id,status,expires_at,started_at) VALUES ($1,$2,$3,$4,coalesce($5::timestamptz, now()))
       ON CONFLICT (house_id) DO UPDATE SET package_id=$2, status=$3, expires_at=$4,
         started_at=CASE WHEN $5::timestamptz IS NOT NULL THEN $5::timestamptz
           WHEN subscriptions.package_id <> $2 OR (subscriptions.status <> 'active' AND $3 = 'active') THEN now()
           ELSE subscriptions.started_at END RETURNING *`, [houseId, packageId, status, expiresAt, startedAt])),
    /** บ้านที่ใช้แพ็กเกจแบบเสียเงินอยู่ — ใช้ออกบิลอัตโนมัติตามวันเริ่มใช้ */
    // บ้านที่เจ้าของเป็นบัญชีแอดมิน (ให้พนักงานใช้) ไม่ออกใบแจ้งหนี้
    cycleSubscriptions: () => many(q(`SELECT s.house_id, s.started_at, s.expires_at, p.name AS package_name, p.price_month FROM subscriptions s
      JOIN packages p ON p.id=s.package_id WHERE s.status='active' AND p.price_month > 0 AND NOT EXISTS (SELECT 1 FROM memberships m JOIN users u ON u.id=m.user_id
        WHERE m.house_id=s.house_id AND m.role='owner' AND m.status='active' AND u.platform_role='admin')`)),
    adminOwned: async (houseId) => !!(await one(q(`SELECT 1 FROM memberships m JOIN users u ON u.id=m.user_id
      WHERE m.house_id=$1 AND m.role='owner' AND m.status='active' AND u.platform_role='admin' LIMIT 1`, [houseId]))),
    extendSubscription: (houseId, until) => q('UPDATE subscriptions SET expires_at=greatest(coalesce(expires_at, $2::timestamptz), $2::timestamptz) WHERE house_id=$1', [houseId, until]),
    /** ใบแจ้งหนี้ของทุกบ้านที่ผู้ใช้เป็นเจ้าของบ้าน (เมนู "ใบแจ้งหนี้" ส่วนตัว) */
    ownerInvoices: (userId) => many(q(`SELECT i.*, h.unit_no, p.name AS project FROM invoices i
      JOIN houses h ON h.id=i.house_id JOIN projects p ON p.id=h.project_id
      WHERE i.status <> 'void' AND EXISTS (SELECT 1 FROM memberships m WHERE m.house_id=i.house_id AND m.user_id=$1 AND m.role='owner' AND m.status='active')
      ORDER BY i.period DESC, i.created_at DESC, i.no DESC LIMIT 200`, [userId])),
    activePlan: (houseId) => one(q(
      `SELECT p.camera_limit, p.video_days, p.member_limit, p.name FROM subscriptions s JOIN packages p ON p.id=s.package_id
       WHERE s.house_id=$1 AND s.status IN ('active','trial')`, [houseId])),
    billableSubscriptions: () => many(q(`SELECT s.house_id, p.name AS package_name, p.price_month FROM subscriptions s
      JOIN packages p ON p.id=s.package_id WHERE s.status='active' AND p.price_month > 0 AND NOT EXISTS (SELECT 1 FROM memberships m JOIN users u ON u.id=m.user_id
        WHERE m.house_id=s.house_id AND m.role='owner' AND m.status='active' AND u.platform_role='admin')`)),

    // เลขถัดไป = เลขท้ายสูงสุดของงวด + 1 (ไม่ชนเลขเดิม แม้จะมีใบที่ถูกลบหรือออกหลายแบบในงวดเดียวกัน)
    nextInvoiceSeq: async (period) => (await count(q("SELECT coalesce(max(substring(no from '([0-9]+)$')::int), 0) c FROM invoices WHERE period=$1", [period]))) + 1,
    createInvoice: (f) => one(q(`INSERT INTO invoices(no,house_id,package_name,period,amount,vat,total,status,due_date,paid_at,pay_method,pay_ref,note,kind,description)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) ON CONFLICT (house_id, period) WHERE kind='package' DO NOTHING RETURNING *`,
    [f.no, f.houseId, f.packageName, f.period, f.amount, f.vat, f.total, f.status ?? 'issued', f.dueDate, f.paidAt ?? null, f.payMethod ?? null,
      f.payRef ?? null, f.note ?? null, f.kind ?? 'package', f.description ?? null])),
    findPackageInvoice: (houseId, period) => one(q("SELECT id, no FROM invoices WHERE house_id=$1 AND period=$2 AND kind='package'", [houseId, period])),
    searchInvoices({ q: text, status, period, projectId, houseId, page, size }) {
      const b = builder();
      if (text) { const v = like(text); b.add('(i.no ILIKE ? OR h.unit_no ILIKE ? OR coalesce(ou.name,\'\') ILIKE ?)', v, v, v); }
      if (status) b.add('i.status = ?', status);
      if (period) b.add('i.period = ?', period);
      if (projectId) b.add('h.project_id = ?', projectId);
      if (houseId) b.add('i.house_id = ?', houseId);
      return paged(`SELECT i.*, h.unit_no, p.name AS project, ou.name AS owner_name FROM invoices i
        JOIN houses h ON h.id=i.house_id JOIN projects p ON p.id=h.project_id
        LEFT JOIN LATERAL (SELECT u.name FROM memberships m JOIN users u ON u.id=m.user_id
          WHERE m.house_id=h.id AND m.role='owner' AND m.status='active' ORDER BY m.created_at LIMIT 1) ou ON true`, b,
      { page, size, order: 'i.period DESC, i.no DESC' });
    },
    findInvoice: (id) => one(q(`SELECT i.*, h.unit_no, h.house_no, h.zone, p.name AS project, p.address AS project_address, p.province
      FROM invoices i JOIN houses h ON h.id=i.house_id JOIN projects p ON p.id=h.project_id WHERE i.id=$1`, [id])),
    setInvoiceStatus: (id, { status, payMethod, payRef, note }) => one(q(`UPDATE invoices SET status=$2,
        paid_at=CASE WHEN $2='paid' THEN now() ELSE NULL END, pay_method=$3, pay_ref=$4, note=coalesce($5, note) WHERE id=$1 RETURNING *`,
    [id, status, payMethod ?? null, payRef ?? null, note ?? null])),
    markOverdue: () => many(q("UPDATE invoices SET status='overdue' WHERE status='issued' AND due_date < CURRENT_DATE RETURNING id")),
    invoiceSummary: async (period) => {
      const rows = await many(q(`SELECT status, count(*)::int AS n, coalesce(sum(total),0)::float AS total FROM invoices
        ${period ? 'WHERE period=$1' : ''} GROUP BY status`, period ? [period] : []));
      return Object.fromEntries(rows.map((r) => [r.status, { n: r.n, total: r.total }]));
    },
    revenueByMonth: (months = 12) => many(q(`SELECT period, coalesce(sum(total) FILTER (WHERE status='paid'),0)::float AS paid,
        coalesce(sum(total) FILTER (WHERE status IN ('issued','overdue')),0)::float AS outstanding, count(*)::int AS invoices
      FROM invoices GROUP BY period ORDER BY period DESC LIMIT $1`, [months])),
  };

  // ---------------------------------------------------------------- ตั้งค่า / เทมเพลต / การแจ้งเตือน
  const settings = {
    get: async (key) => (await one(q('SELECT value FROM settings WHERE key=$1', [key])))?.value ?? null,
    set: (key, value) => q(`INSERT INTO settings(key,value,updated_at) VALUES ($1,$2,now())
      ON CONFLICT (key) DO UPDATE SET value=$2, updated_at=now()`, [key, JSON.stringify(value)]),
  };

  const templates = {
    list: () => many(q('SELECT * FROM notification_templates ORDER BY event_type')),
    get: (type) => one(q('SELECT * FROM notification_templates WHERE event_type=$1', [type])),
    upsert: (t) => one(q(`INSERT INTO notification_templates(event_type,title,body,severity,enabled,updated_at) VALUES ($1,$2,$3,$4,$5,now())
      ON CONFLICT (event_type) DO UPDATE SET title=$2, body=$3, severity=$4, enabled=$5, updated_at=now() RETURNING *`,
    [t.event_type, t.title, t.body, t.severity, t.enabled])),
    seedIfMissing: (t) => q(`INSERT INTO notification_templates(event_type,title,body,severity) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
      [t.event_type, t.title, t.body, t.severity]),
  };

  const notifPrefs = {
    get: (userId, houseId) => one(q('SELECT * FROM notification_prefs WHERE user_id=$1 AND house_id=$2', [userId, houseId])),
    forHouse: (houseId) => many(q('SELECT * FROM notification_prefs WHERE house_id=$1', [houseId])),
    upsert: (userId, houseId, p) => one(q(`INSERT INTO notification_prefs(user_id,house_id,event_types,channels,quiet_from,quiet_to,away_only)
      VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (user_id,house_id) DO UPDATE SET event_types=$3, channels=$4, quiet_from=$5, quiet_to=$6, away_only=$7 RETURNING *`,
    [userId, houseId, JSON.stringify(p.event_types), JSON.stringify(p.channels), p.quiet_from, p.quiet_to, p.away_only])),
  };

  const channels = {
    get: (userId) => one(q('SELECT * FROM notification_channels WHERE user_id=$1', [userId])),
    ensure: (userId) => q('INSERT INTO notification_channels(user_id) VALUES ($1) ON CONFLICT DO NOTHING', [userId]),
    setLinkCode: (userId, code, expires) => q(`INSERT INTO notification_channels(user_id,line_link_code,line_link_expires) VALUES ($1,$2,$3)
      ON CONFLICT (user_id) DO UPDATE SET line_link_code=$2, line_link_expires=$3`, [userId, code, expires]),
    findByLinkCode: (code) => one(q('SELECT * FROM notification_channels WHERE line_link_code=$1 AND line_link_expires > now()', [code])),
    linkLine: (userId, lineUserId, displayName) => q(`UPDATE notification_channels SET line_user_id=$2, line_display_name=$3, line_linked_at=now(),
      line_enabled=true, line_link_code=NULL, line_link_expires=NULL WHERE user_id=$1`, [userId, lineUserId, displayName ?? null]),
    unlinkLine: (userId) => q(`UPDATE notification_channels SET line_user_id=NULL, line_display_name=NULL, line_linked_at=NULL, line_enabled=false WHERE user_id=$1`, [userId]),
    byUsers: (ids) => many(q('SELECT * FROM notification_channels WHERE user_id = ANY($1::uuid[])', [ids])),
    stats: async () => ({
      lineLinked: await count(q('SELECT count(*) c FROM notification_channels WHERE line_user_id IS NOT NULL')),
      pushDevices: await count(q('SELECT count(*) c FROM push_subscriptions')),
    }),
  };

  const push = {
    add: (userId, s, ua) => q(`INSERT INTO push_subscriptions(user_id,endpoint,p256dh,auth,user_agent) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (endpoint) DO UPDATE SET user_id=$1, p256dh=$3, auth=$4, user_agent=$5`, [userId, s.endpoint, s.keys.p256dh, s.keys.auth, ua ?? null]),
    remove: (endpoint) => q('DELETE FROM push_subscriptions WHERE endpoint=$1', [endpoint]),
    removeOfUser: (userId, endpoint) => q('DELETE FROM push_subscriptions WHERE endpoint=$1 AND user_id=$2', [endpoint, userId]),
    byUsers: (ids) => many(q('SELECT * FROM push_subscriptions WHERE user_id = ANY($1::uuid[])', [ids])),
    byUser: (userId) => many(q('SELECT id, endpoint, user_agent, created_at, last_ok_at FROM push_subscriptions WHERE user_id=$1 ORDER BY created_at DESC', [userId])),
    touch: (endpoint) => q('UPDATE push_subscriptions SET last_ok_at=now() WHERE endpoint=$1', [endpoint]),
  };

  const geofences = {
    get: (houseId) => one(q('SELECT * FROM geofences WHERE house_id=$1', [houseId])),
    upsert: (houseId, g) => one(q(`INSERT INTO geofences(house_id,lat,lng,radius_m,auto_arm,updated_at) VALUES ($1,$2,$3,$4,$5,now())
      ON CONFLICT (house_id) DO UPDATE SET lat=$2,lng=$3,radius_m=$4,auto_arm=$5,updated_at=now() RETURNING *`, [houseId, g.lat, g.lng, g.radius_m, g.auto_arm])),
  };

  const presence = {
    get: (userId, houseId) => one(q('SELECT * FROM presence WHERE user_id=$1 AND house_id=$2', [userId, houseId])),
    set: (userId, houseId, state, distance) => q(`INSERT INTO presence(user_id,house_id,state,distance_m,updated_at) VALUES ($1,$2,$3,$4,now())
      ON CONFLICT (user_id,house_id) DO UPDATE SET state=$3, distance_m=$4, updated_at=now()`, [userId, houseId, state, distance]),
    countHome: (houseId) => count(q(`SELECT count(*) c FROM presence pr JOIN memberships m ON m.user_id=pr.user_id AND m.house_id=pr.house_id
      WHERE pr.house_id=$1 AND pr.state='home' AND m.status='active'`, [houseId])),
    listByHouse: (houseId) => many(q(`SELECT pr.user_id, u.name, pr.state, pr.distance_m, pr.updated_at FROM presence pr
      JOIN users u ON u.id=pr.user_id JOIN memberships m ON m.user_id=pr.user_id AND m.house_id=pr.house_id AND m.status='active'
      WHERE pr.house_id=$1 ORDER BY u.name`, [houseId])),
  };

  // ---------------------------------------------------------------- Audit / สถิติ
  const audit = {
    log: (actor, action, target) => q('INSERT INTO audit_logs(actor_id, action, target) VALUES ($1,$2,$3)', [actor, action, target]),
    recent: (limit = 200) => many(q(
      `SELECT a.id, a.at, a.action, a.target, u.email AS actor FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.id DESC LIMIT ${Number(limit)}`)),
    search({ q: text, action, from, to, page, size }) {
      const b = builder();
      if (text) { const v = like(text); b.add('(coalesce(u.email,\'\') ILIKE ? OR coalesce(a.target,\'\') ILIKE ?)', v, v); }
      if (action) b.add('a.action LIKE ?', `${action}%`);
      if (from) b.add('a.at >= ?', from);
      if (to) b.add('a.at < (?::date + 1)', to);
      return paged('SELECT a.id, a.at, a.action, a.target, u.email AS actor, u.name AS actor_name FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id', b,
        { page, size, order: 'a.id DESC' });
    },
    actions: async () => (await many(q("SELECT DISTINCT split_part(action,'.',1) AS a FROM audit_logs ORDER BY 1"))).map((r) => r.a),
  };

  const stats = {
    platform: async () => {
      const c = (sql) => count(q(sql));
      return {
        users: await c('SELECT count(*) c FROM users'),
        projects: await c('SELECT count(*) c FROM projects'),
        houses: await c('SELECT count(*) c FROM houses'),
        activeMembers: await c("SELECT count(*) c FROM memberships WHERE status='active'"),
        pendingRequests: await c("SELECT count(*) c FROM memberships WHERE status='pending'"),
        devicesOnline: await c("SELECT count(*) c FROM devices WHERE status='online'"),
        devicesOffline: await c("SELECT count(*) c FROM devices WHERE status='offline'"),
        activeSubscriptions: await c("SELECT count(*) c FROM subscriptions WHERE status IN ('active','trial')"),
        mrr: Number((await one(q("SELECT COALESCE(sum(p.price_month),0) c FROM subscriptions s JOIN packages p ON p.id=s.package_id WHERE s.status='active'"))).c),
      };
    },
    breakdown: async () => ({
      housesByStatus: await many(q('SELECT status AS k, count(*)::int AS n FROM houses GROUP BY status')),
      subsByPackage: await many(q(`SELECT p.name AS k, count(s.id)::int AS n, coalesce(sum(p.price_month),0)::float AS mrr FROM packages p
        LEFT JOIN subscriptions s ON s.package_id=p.id AND s.status IN ('active','trial') GROUP BY p.name, p.sort, p.price_month ORDER BY p.sort, p.price_month`)),
      devicesByKind: await many(q(`SELECT kind AS k, count(*)::int AS n, count(*) FILTER (WHERE status='online')::int AS online FROM devices GROUP BY kind`)),
      usersByRole: await many(q('SELECT platform_role AS k, count(*)::int AS n FROM users GROUP BY platform_role')),
      topProjects: await many(q(`SELECT p.id, p.name, count(h.id)::int AS houses,
          count(s.id) FILTER (WHERE s.status IN ('active','trial'))::int AS subscribed,
          coalesce(sum(pk.price_month) FILTER (WHERE s.status='active'),0)::float AS mrr
        FROM projects p LEFT JOIN houses h ON h.project_id=p.id LEFT JOIN subscriptions s ON s.house_id=h.id LEFT JOIN packages pk ON pk.id=s.package_id
        GROUP BY p.id, p.name ORDER BY mrr DESC LIMIT 8`)),
    }),
  };

  return { users, projects, memberships, invitations, devices, rules, billing, settings, templates, notifPrefs, channels, push, geofences, presence, audit, stats };
}
