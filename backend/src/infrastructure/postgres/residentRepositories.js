// SQL ของส่วนลูกบ้าน (Resident Web) — แยกไฟล์จาก repositories.js เพื่อไม่ชนกับระบบหลังบ้านเดิม
const one = async (p) => (await p).rows[0] ?? null;
const many = async (p) => (await p).rows;

/** เบอร์ในฐานข้อมูลเก็บหลายรูปแบบ (081-234-5678, +66 81...) — เทียบเฉพาะตัวเลข */
const PHONE_DIGITS = "regexp_replace(coalesce(u.phone,''), '[^0-9]', '', 'g')";

export function createResidentRepositories(db) {
  const q = (sql, params) => db.query(sql, params);

  const residentUsers = {
    /** ผู้ใช้ที่ใช้เบอร์นี้ พร้อมจำนวนบ้านที่เป็นสมาชิกอยู่ (active / pending) */
    findByPhone: (variants) => many(q(
      `SELECT u.id, u.name, u.phone, u.status, u.pin_hash, u.pin_failed, u.pin_locked_until, u.platform_role,
         (SELECT count(*) FROM memberships m WHERE m.user_id=u.id AND m.status='active' AND (m.expires_at IS NULL OR m.expires_at > now()))::int AS active_houses,
         (SELECT count(*) FROM memberships m WHERE m.user_id=u.id AND m.status='pending')::int AS pending_houses
       FROM users u WHERE ${PHONE_DIGITS} = ANY($1::text[])
       ORDER BY active_houses DESC, u.created_at`, [variants])),
    findAuth: (id) => one(q('SELECT id, name, email, phone, status, platform_role, pin_hash, pin_failed, pin_locked_until, pin_set_at FROM users WHERE id=$1', [id])),
    setPin: (id, hash) => q('UPDATE users SET pin_hash=$2, pin_set_at=now(), pin_failed=0, pin_fails=0, pin_locked_until=NULL WHERE id=$1', [id, hash]),
    pinFailed: (id, lockMinutes, maxTries) => one(q(
      `UPDATE users SET pin_failed = pin_failed + 1,
         pin_locked_until = CASE WHEN pin_failed + 1 >= $3 THEN now() + make_interval(mins => $2::int) ELSE pin_locked_until END
       WHERE id=$1 RETURNING pin_failed, pin_locked_until`, [id, lockMinutes, maxTries])),
    pinOk: (id) => q('UPDATE users SET pin_failed=0, pin_locked_until=NULL, last_login_at=now() WHERE id=$1', [id]),
    pinUnlock: (id) => q('UPDATE users SET pin_failed=0, pin_fails=0, pin_locked_until=NULL WHERE id=$1', [id]),
  };

  const otps = {
    create: ({ phone, codeHash, purpose, expiresAt, ip }) => one(q(
      'INSERT INTO resident_otps(phone, code_hash, purpose, expires_at, ip) VALUES ($1,$2,$3,$4,$5) RETURNING id, created_at',
      [phone, codeHash, purpose, expiresAt, ip])),
    latest: (phone) => one(q('SELECT * FROM resident_otps WHERE phone=$1 ORDER BY created_at DESC LIMIT 1', [phone])),
    countSince: async (phone, since) => Number((await one(q('SELECT count(*) c FROM resident_otps WHERE phone=$1 AND created_at > $2', [phone, since]))).c),
    attempt: (id) => one(q('UPDATE resident_otps SET attempts = attempts + 1 WHERE id=$1 RETURNING attempts', [id])),
    consume: (id) => q('UPDATE resident_otps SET consumed_at=now() WHERE id=$1', [id]),
    purge: () => q("DELETE FROM resident_otps WHERE created_at < now() - interval '2 days'"),
  };

  const ROOM_COLS = 'id, house_id, name, kind, floor, x, z, w, d, sort, source';
  const rooms = {
    list: (houseId) => many(q(`SELECT ${ROOM_COLS} FROM rooms WHERE house_id=$1 ORDER BY floor, sort, name`, [houseId])),
    count: async (houseId) => Number((await one(q('SELECT count(*) c FROM rooms WHERE house_id=$1', [houseId]))).c),
    create: (houseId, r) => one(q(
      `INSERT INTO rooms(house_id, name, kind, floor, x, z, w, d, sort, source) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${ROOM_COLS}`,
      [houseId, r.name, r.kind, r.floor, r.x, r.z, r.w, r.d, r.sort ?? 0, r.source ?? 'template'])),
    findById: (id) => one(q(`SELECT ${ROOM_COLS} FROM rooms WHERE id=$1`, [id])),
  };

  const SD_COLS = `id, house_id, room_id, kind, name, pos_x, pos_y, pos_z, state, online, reported_at, integration, camera_device_id`;
  const smartDevices = {
    list: (houseId, roomId) => many(roomId
      ? q(`SELECT ${SD_COLS} FROM smart_devices WHERE house_id=$1 AND room_id=$2 ORDER BY kind, name`, [houseId, roomId])
      : q(`SELECT ${SD_COLS} FROM smart_devices WHERE house_id=$1 ORDER BY kind, name`, [houseId])),
    count: async (houseId) => Number((await one(q('SELECT count(*) c FROM smart_devices WHERE house_id=$1', [houseId]))).c),
    cameraIds: async (houseId) => (await many(q('SELECT camera_device_id FROM smart_devices WHERE house_id=$1 AND camera_device_id IS NOT NULL', [houseId]))).map((r) => r.camera_device_id),
    create: (houseId, d) => one(q(
      `INSERT INTO smart_devices(house_id, room_id, kind, name, pos_x, pos_y, pos_z, state, online, integration, camera_device_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11) RETURNING ${SD_COLS}`,
      [houseId, d.roomId ?? null, d.kind, d.name, d.x, d.y, d.z, JSON.stringify(d.state || {}), d.online ?? true, d.integration || 'simulated', d.cameraDeviceId ?? null])),
    findById: (id) => one(q(`SELECT ${SD_COLS} FROM smart_devices WHERE id=$1`, [id])),
  };

  // ความยินยอม PDPA: เพิ่มอย่างเดียว สถานะปัจจุบัน = แถวล่าสุดของแต่ละ purpose
  const consents = {
    current: (userId) => many(q(
      `SELECT DISTINCT ON (purpose) purpose, version, granted, created_at FROM user_consents
       WHERE user_id=$1 ORDER BY purpose, created_at DESC`, [userId])),
    record: async (userId, rows, meta = {}) => {
      for (const r of rows) {
        await q('INSERT INTO user_consents(user_id, purpose, version, granted, source, ip, user_agent) VALUES ($1,$2,$3,$4,$5,$6,$7)',
          [userId, r.purpose, r.version, r.granted, meta.source || 'resident-web', meta.ip || null, (meta.userAgent || '').slice(0, 300) || null]);
      }
    },
    history: (userId) => many(q('SELECT purpose, version, granted, source, created_at FROM user_consents WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50', [userId])),
  };

  // ---- คำขอเปิดใช้งาน/ตั้ง PIN ใหม่ ที่รอหลังบ้านอนุมัติ
  /** นิติบุคคลเห็นเฉพาะคำขอของลูกบ้านในโครงการที่ตัวเองดูแล (scope = user id) · แอดมินเห็นทั้งหมด (scope = null) */
  const scopeSql = (idx) => `($${idx}::uuid IS NULL OR EXISTS (
      SELECT 1 FROM memberships m JOIN houses h ON h.id=m.house_id JOIN projects p ON p.id=h.project_id
      WHERE m.user_id=a.user_id AND m.status='active'
        AND (p.created_by=$${idx}::uuid OR EXISTS (SELECT 1 FROM project_staff s WHERE s.project_id=p.id AND s.user_id=$${idx}::uuid))))`;
  const ACT_COLS = 'a.id, a.user_id, a.phone, a.purpose, a.status, a.ip, a.user_agent, a.reviewed_at, a.reason, a.expires_at, a.completed_at, a.created_at';
  const activations = {
    create: (r) => one(q(
      `INSERT INTO resident_activations(user_id, phone, purpose, secret_hash, verify_code, consents, ip, user_agent, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9) RETURNING id, status, expires_at, created_at`,
      [r.userId, r.phone, r.purpose, r.secretHash, r.code, r.consents ? JSON.stringify(r.consents) : null, r.ip, r.userAgent, r.expiresAt])),
    findById: (id) => one(q('SELECT * FROM resident_activations WHERE id=$1', [id])),
    countSince: async (userId, since) => Number((await one(q('SELECT count(*) c FROM resident_activations WHERE user_id=$1 AND created_at > $2', [userId, since]))).c),
    cancelOpen: (userId) => q("UPDATE resident_activations SET status='cancelled' WHERE user_id=$1 AND status IN ('pending','approved')", [userId]),
    cancel: (id) => one(q("UPDATE resident_activations SET status='cancelled' WHERE id=$1 AND status IN ('pending','approved') RETURNING id", [id])),
    codeFailed: (id, max) => one(q(
      `UPDATE resident_activations SET code_attempts = code_attempts + 1,
         status = CASE WHEN code_attempts + 1 >= $2 THEN 'rejected' ELSE status END,
         reason = CASE WHEN code_attempts + 1 >= $2 THEN 'กรอกรหัสยืนยันผิดหลายครั้ง' ELSE reason END,
         reviewed_at = CASE WHEN code_attempts + 1 >= $2 THEN now() ELSE reviewed_at END
       WHERE id=$1 RETURNING code_attempts, status`, [id, max])),
    approve: (id, reviewerId, expiresAt) => one(q(
      `UPDATE resident_activations SET status='approved', reviewed_by=$2, reviewed_at=now(), expires_at=$3
       WHERE id=$1 AND status='pending' AND expires_at > now() RETURNING id, user_id, purpose`, [id, reviewerId, expiresAt])),
    reject: (id, reviewerId, reason) => one(q(
      `UPDATE resident_activations SET status='rejected', reviewed_by=$2, reviewed_at=now(), reason=$3
       WHERE id=$1 AND status='pending' RETURNING id, user_id`, [id, reviewerId, reason])),
    complete: (id) => one(q(
      "UPDATE resident_activations SET status='completed', completed_at=now() WHERE id=$1 AND status='approved' AND expires_at > now() RETURNING id", [id])),
    expire: () => q("UPDATE resident_activations SET status='expired' WHERE status IN ('pending','approved') AND expires_at < now()"),
    purge: () => q("DELETE FROM resident_activations WHERE created_at < now() - interval '180 days'"),
    /** รายการสำหรับหลังบ้าน (ไม่ส่งรหัสยืนยัน/รหัสลับออกไป) */
    list: async ({ scope = null, status = 'pending', search = '', limit = 50, offset = 0 }) => {
      const where = `${scopeSql(1)} AND ($2::text = 'all' OR a.status = $2) AND ($3::text = '' OR u.name ILIKE '%'||$3||'%' OR a.phone LIKE '%'||regexp_replace($3,'[^0-9]','','g')||'%')`;
      const params = [scope, status, search];
      const items = await many(q(
        `SELECT ${ACT_COLS}, u.name, u.email, r.name AS reviewed_by_name,
           (SELECT coalesce(json_agg(json_build_object('house_id', h.id, 'unit_no', h.unit_no, 'project', p.name, 'role', m.role) ORDER BY p.name, h.unit_no), '[]'::json)
              FROM memberships m JOIN houses h ON h.id=m.house_id JOIN projects p ON p.id=h.project_id
              WHERE m.user_id=a.user_id AND m.status='active') AS houses
         FROM resident_activations a JOIN users u ON u.id=a.user_id LEFT JOIN users r ON r.id=a.reviewed_by
         WHERE ${where} ORDER BY (a.status='pending') DESC, a.created_at DESC LIMIT $4 OFFSET $5`, [...params, limit, offset]));
      const total = Number((await one(q(`SELECT count(*) c FROM resident_activations a JOIN users u ON u.id=a.user_id WHERE ${where}`, params))).c);
      return { items, total };
    },
    countPending: async (scope) => Number((await one(q(
      `SELECT count(*) c FROM resident_activations a WHERE a.status='pending' AND a.expires_at > now() AND ${scopeSql(1)}`, [scope]))).c),
    inScope: async (id, scope) => !!(await one(q(`SELECT 1 FROM resident_activations a WHERE a.id=$2 AND ${scopeSql(1)}`, [scope, id]))),
  };

  return { residentUsers, otps, rooms, smartDevices, consents, activations };
}
