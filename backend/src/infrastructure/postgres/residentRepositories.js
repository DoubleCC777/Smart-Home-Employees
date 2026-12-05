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

  const SD_COLS = `id, house_id, room_id, kind, name, pos_x, pos_y, pos_z, state, online, reported_at, integration, camera_device_id, integration_id, external_id`;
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
    /** สถานะจริงที่อุปกรณ์/ฮับยืนยันแล้ว (merge กับของเดิม) */
    applyState: (id, patch) => one(q(
      `UPDATE smart_devices SET state = state || $2::jsonb, reported_at = now(), online = true WHERE id=$1 RETURNING ${SD_COLS}`, [id, JSON.stringify(patch)])),
    setOnline: (id, online) => one(q(`UPDATE smart_devices SET online=$2, reported_at=now() WHERE id=$1 RETURNING ${SD_COLS}`, [id, online])),
    byExternal: (integrationId, ext) => one(q(`SELECT ${SD_COLS} FROM smart_devices WHERE integration_id=$1 AND external_id=$2`, [integrationId, ext])),
    listByIntegration: (integrationId) => many(q(`SELECT ${SD_COLS} FROM smart_devices WHERE integration_id=$1`, [integrationId])),
    createLinked: (houseId, d) => one(q(
      `INSERT INTO smart_devices(house_id, room_id, kind, name, pos_x, pos_y, pos_z, state, online, integration, integration_id, external_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12) RETURNING ${SD_COLS}`,
      [houseId, d.roomId ?? null, d.kind, d.name, d.x, d.y, d.z, JSON.stringify(d.state || {}), d.online ?? true, d.integration, d.integrationId, d.externalId])),
    rename: (id, name, roomId, pos) => one(q(
      `UPDATE smart_devices SET name=$2, room_id=$3, pos_x=coalesce($4, pos_x), pos_z=coalesce($5, pos_z) WHERE id=$1 RETURNING ${SD_COLS}`, [id, name, roomId, pos?.x ?? null, pos?.z ?? null])),
    remove: (id) => q('DELETE FROM smart_devices WHERE id=$1', [id]),
  };

  // ---- คำสั่งไปยังอุปกรณ์ (pending → confirmed / failed / unconfirmed)
  const CMD_COLS = 'c.id, c.house_id, c.device_id, c.patch, c.source, c.status, c.message, c.requested_by, c.created_at, c.finished_at';
  const smartCommands = {
    create: (r) => one(q(
      `INSERT INTO smart_commands(house_id, device_id, patch, source, requested_by) VALUES ($1,$2,$3::jsonb,$4,$5)
       RETURNING id, house_id, device_id, patch, source, status, message, requested_by, created_at, finished_at`,
      [r.houseId, r.deviceId, JSON.stringify(r.patch), r.source || 'app', r.requestedBy || null])),
    findById: (id) => one(q(`SELECT ${CMD_COLS} FROM smart_commands c WHERE c.id=$1`, [id])),
    finish: (id, status, message) => one(q(
      `UPDATE smart_commands SET status=$2, message=$3, finished_at=now() WHERE id=$1 AND status='pending'
       RETURNING id, house_id, device_id, patch, source, status, message, requested_by, created_at, finished_at`, [id, status, message ?? null])),
    /** คำสั่งที่ไม่มีการตอบเกินเวลา → unconfirmed */
    expire: (seconds) => many(q(
      `UPDATE smart_commands SET status='unconfirmed', message='อุปกรณ์ไม่ตอบกลับภายในเวลา', finished_at=now()
       WHERE status='pending' AND created_at < now() - make_interval(secs => $1::int)
       RETURNING id, house_id, device_id, patch, source, status, message, requested_by, created_at, finished_at`, [seconds])),
    pending: (houseId) => many(q(`SELECT ${CMD_COLS} FROM smart_commands c WHERE c.house_id=$1 AND c.status='pending' ORDER BY c.created_at`, [houseId])),
    pendingForDevice: (deviceId) => many(q(`SELECT ${CMD_COLS} FROM smart_commands c WHERE c.device_id=$1 AND c.status='pending' ORDER BY c.created_at`, [deviceId])),
    pendingForIntegration: (integrationId) => many(q(
      `SELECT c.id, c.patch, c.created_at, d.external_id FROM smart_commands c JOIN smart_devices d ON d.id=c.device_id
       WHERE d.integration_id=$1 AND c.status='pending' ORDER BY c.created_at LIMIT 50`, [integrationId])),
    recent: (houseId, limit = 30) => many(q(
      `SELECT ${CMD_COLS}, d.name AS device_name, d.kind AS device_kind, u.name AS requested_by_name
       FROM smart_commands c JOIN smart_devices d ON d.id=c.device_id LEFT JOIN users u ON u.id=c.requested_by
       WHERE c.house_id=$1 ORDER BY c.created_at DESC LIMIT $2`, [houseId, limit])),
    purge: () => q("DELETE FROM smart_commands WHERE created_at < now() - interval '90 days'"),
  };

  // ---- ฉากสำเร็จรูปของบ้าน
  const scenes = {
    list: (houseId) => many(q('SELECT * FROM resident_scenes WHERE house_id=$1', [houseId])),
    get: (houseId, key) => one(q('SELECT * FROM resident_scenes WHERE house_id=$1 AND key=$2', [houseId, key])),
    upsert: (houseId, key, f, userId) => one(q(
      `INSERT INTO resident_scenes(house_id, key, actions, mode, schedule_time, schedule_days, schedule_on, updated_by, updated_at)
       VALUES ($1,$2,$3::jsonb,$4,$5,$6::int[],$7,$8,now())
       ON CONFLICT (house_id, key) DO UPDATE SET actions=$3::jsonb, mode=$4, schedule_time=$5, schedule_days=$6::int[], schedule_on=$7, updated_by=$8, updated_at=now()
       RETURNING *`, [houseId, key, JSON.stringify(f.actions), f.mode, f.schedule_time, f.schedule_days, f.schedule_on, userId])),
    markRun: (houseId, key) => q(
      `INSERT INTO resident_scenes(house_id, key, last_run_at) VALUES ($1,$2,now())
       ON CONFLICT (house_id, key) DO UPDATE SET last_run_at=now()`, [houseId, key]),
    /** ฉากที่ตั้งเวลาไว้ตรงกับนาทีนี้ (และยังไม่ได้รันในนาทีนี้) */
    due: (hhmm, dow) => many(q(
      `SELECT * FROM resident_scenes WHERE schedule_on AND schedule_time=$1
         AND (cardinality(schedule_days)=0 OR $2 = ANY(schedule_days))
         AND (last_run_at IS NULL OR last_run_at < now() - interval '90 seconds')`, [hhmm, dow])),
  };

  // ---- สมาชิกบ้าน: เจ้าของบ้านเพิ่มคนในครอบครัวด้วยเบอร์โทร
  const household = {
    findUserByPhone: (variants) => one(q(`SELECT id, name, phone, status FROM users u WHERE ${PHONE_DIGITS} = ANY($1::text[]) ORDER BY created_at LIMIT 1`, [variants])),
    /** บัญชีสำหรับลูกบ้านที่ใช้แค่เบอร์โทร (ไม่มีอีเมล/รหัสผ่าน — เข้าเว็บลูกบ้านด้วยเบอร์ + PIN) */
    createPhoneUser: (name, phone, passwordHash) => one(q(
      `INSERT INTO users(email, password_hash, name, platform_role, phone) VALUES ($1,$2,$3,'user',$4) RETURNING id, name, phone, status`,
      [`resident-${phone}-${Date.now().toString(36)}@phone.local`, passwordHash, name, phone])),
    membership: (userId, houseId) => one(q('SELECT id, role, status FROM memberships WHERE user_id=$1 AND house_id=$2', [userId, houseId])),
    houseOfUnit: (projectId, unit) => one(q(
      `SELECT h.id, h.unit_no FROM houses h WHERE h.project_id=$1 AND (lower(h.unit_no)=lower($2) OR lower(coalesce(h.house_no,''))=lower($2)) LIMIT 1`, [projectId, unit])),
    publicProjects: () => many(q('SELECT id, name FROM projects ORDER BY name')),
    houseById: (id) => one(q('SELECT id, unit_no, project_id FROM houses WHERE id=$1', [id])),
    upsertMembership: (userId, houseId, role, expiresAt = null) => q(
      `INSERT INTO memberships(user_id, house_id, role, status, expires_at) VALUES ($1,$2,$3,'active',$4)
       ON CONFLICT (user_id, house_id) DO UPDATE SET role=$3, status='active', expires_at=$4`, [userId, houseId, role, expiresAt]),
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
  const manages = (idx) => `(p.created_by=$${idx}::uuid OR EXISTS (SELECT 1 FROM project_staff s WHERE s.project_id=p.id AND s.user_id=$${idx}::uuid))`;
  const scopeSql = (idx) => `($${idx}::uuid IS NULL OR EXISTS (
      SELECT 1 FROM memberships m JOIN houses h ON h.id=m.house_id JOIN projects p ON p.id=h.project_id
      WHERE m.user_id=a.user_id AND m.status='active' AND ${manages(idx)})
    OR EXISTS (SELECT 1 FROM projects p WHERE p.id=a.reg_project_id AND ${manages(idx)}))`;
  const ACT_COLS = 'a.id, a.user_id, a.phone, a.purpose, a.status, a.ip, a.user_agent, a.reviewed_at, a.reason, a.expires_at, a.completed_at, a.created_at, a.reg_name, a.reg_unit_no, a.reg_relation, a.reg_project_id, a.reg_house_id';
  const activations = {
    create: (r) => one(q(
      `INSERT INTO resident_activations(user_id, phone, purpose, secret_hash, verify_code, consents, ip, user_agent, expires_at,
         reg_name, reg_project_id, reg_unit_no, reg_house_id, reg_relation)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id, status, expires_at, created_at`,
      [r.userId ?? null, r.phone, r.purpose, r.secretHash, r.code, r.consents ? JSON.stringify(r.consents) : null, r.ip, r.userAgent, r.expiresAt,
        r.reg?.name ?? null, r.reg?.projectId ?? null, r.reg?.unitNo ?? null, r.reg?.houseId ?? null, r.reg?.relation ?? null])),
    countSinceByPhone: async (phone, since) => Number((await one(q('SELECT count(*) c FROM resident_activations WHERE phone=$1 AND created_at > $2', [phone, since]))).c),
    cancelOpenByPhone: (phone) => q("UPDATE resident_activations SET status='cancelled' WHERE phone=$1 AND purpose='register' AND status IN ('pending','approved')", [phone]),
    setUser: (id, userId, houseId) => q('UPDATE resident_activations SET user_id=$2, reg_house_id=coalesce($3, reg_house_id) WHERE id=$1', [id, userId, houseId ?? null]),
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
      const where = `${scopeSql(1)} AND ($2::text = 'all' OR a.status = $2) AND ($3::text = '' OR coalesce(u.name, a.reg_name) ILIKE '%'||$3||'%' OR a.phone LIKE '%'||regexp_replace($3,'[^0-9]','','g')||'%')`;
      const params = [scope, status, search];
      const items = await many(q(
        `SELECT ${ACT_COLS}, coalesce(u.name, a.reg_name) AS name, u.email, r.name AS reviewed_by_name,
           rp.name AS reg_project, rh.unit_no AS reg_house_unit,
           (SELECT coalesce(json_agg(json_build_object('house_id', h.id, 'unit_no', h.unit_no, 'project', p.name, 'role', m.role) ORDER BY p.name, h.unit_no), '[]'::json)
              FROM memberships m JOIN houses h ON h.id=m.house_id JOIN projects p ON p.id=h.project_id
              WHERE m.user_id=a.user_id AND m.status='active') AS houses
         FROM resident_activations a LEFT JOIN users u ON u.id=a.user_id LEFT JOIN users r ON r.id=a.reviewed_by
           LEFT JOIN projects rp ON rp.id=a.reg_project_id LEFT JOIN houses rh ON rh.id=a.reg_house_id
         WHERE ${where} ORDER BY (a.status='pending') DESC, a.created_at DESC LIMIT $4 OFFSET $5`, [...params, limit, offset]));
      const total = Number((await one(q(`SELECT count(*) c FROM resident_activations a LEFT JOIN users u ON u.id=a.user_id WHERE ${where}`, params))).c);
      return { items, total };
    },
    countPending: async (scope) => Number((await one(q(
      `SELECT count(*) c FROM resident_activations a WHERE a.status='pending' AND a.expires_at > now() AND ${scopeSql(1)}`, [scope]))).c),
    inScope: async (id, scope) => !!(await one(q(`SELECT 1 FROM resident_activations a WHERE a.id=$2 AND ${scopeSql(1)}`, [scope, id]))),
  };

  // ---- จัดบ้านของฉัน: ขนาดบ้าน ห้อง เฟอร์นิเจอร์ ตำแหน่งอุปกรณ์ — บันทึกทั้งผังในธุรกรรมเดียว
  const layout = {
    get: (houseId) => one(q('SELECT width, depth, floors, furnished, updated_at FROM house_layouts WHERE house_id=$1', [houseId])),
    furniture: (houseId) => many(q('SELECT id, floor, kind, x, z, rot, color FROM house_furniture WHERE house_id=$1 ORDER BY floor, sort', [houseId])),
    /** rooms: [{id|null, name, kind, floor, x, z, w, d}] · devices: [{id, x, z, room_id}] (room_id อ้าง id เดิม หรือ tmp ของห้องใหม่) */
    save: (houseId, d, userId) => db.tx(async (t) => {
      const tq = (sql, params) => t.query(sql, params);
      await tq(`INSERT INTO house_layouts(house_id, width, depth, floors, furnished, updated_by, updated_at) VALUES ($1,$2,$3,$4,true,$5,now())
        ON CONFLICT (house_id) DO UPDATE SET width=$2, depth=$3, floors=$4, furnished=true, updated_by=$5, updated_at=now()`,
      [houseId, d.footprint.w, d.footprint.d, d.floors, userId]);
      const existing = (await tq('SELECT id FROM rooms WHERE house_id=$1', [houseId])).rows.map((r) => r.id);
      const keep = new Set(d.rooms.filter((r) => r.existing).map((r) => r.id));
      const idMap = new Map();
      for (const id of existing) if (!keep.has(id)) {
        await tq('UPDATE smart_devices SET room_id=NULL WHERE room_id=$1', [id]);
        await tq('DELETE FROM rooms WHERE id=$1 AND house_id=$2', [id, houseId]);
      }
      let sort = 0;
      for (const r of d.rooms) {
        if (r.existing) {
          await tq(`UPDATE rooms SET name=$3, kind=$4, floor=$5, x=$6, z=$7, w=$8, d=$9, sort=$10, source='manual' WHERE id=$1 AND house_id=$2`,
            [r.id, houseId, r.name, r.kind, r.floor, r.x, r.z, r.w, r.d, sort++]);
          idMap.set(r.id, r.id);
        } else {
          const row = (await tq(`INSERT INTO rooms(house_id, name, kind, floor, x, z, w, d, sort, source) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'manual') RETURNING id`,
            [houseId, r.name, r.kind, r.floor, r.x, r.z, r.w, r.d, sort++])).rows[0];
          idMap.set(r.id, row.id);
        }
      }
      await tq('DELETE FROM house_furniture WHERE house_id=$1', [houseId]);
      let fi = 0;
      for (const f of d.furniture) {
        await tq('INSERT INTO house_furniture(house_id, floor, kind, x, z, rot, color, sort) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
          [houseId, f.floor, f.kind, f.x, f.z, f.rot, f.color ?? null, fi++]);
      }
      for (const dv of d.devices) {
        await tq('UPDATE smart_devices SET pos_x=$3, pos_z=$4, room_id=$5 WHERE id=$1 AND house_id=$2',
          [dv.id, houseId, dv.x, dv.z, dv.room_id ? idMap.get(dv.room_id) ?? null : null]);
      }
      return { rooms: idMap.size, furniture: fi };
    }),
  };

  // ---- ตัวเชื่อมอุปกรณ์ (ค่าลับเข้ารหัสไว้ในคอลัมน์ secret)
  const IG_COLS = 'id, house_id, kind, name, config, secret, status, last_error, last_sync_at, created_at';
  const integrations = {
    list: (houseId) => many(q(`SELECT ${IG_COLS}, (SELECT count(*) FROM smart_devices d WHERE d.integration_id=i.id)::int AS devices FROM integrations i WHERE house_id=$1 ORDER BY created_at`, [houseId])),
    get: (id) => one(q(`SELECT ${IG_COLS} FROM integrations WHERE id=$1`, [id])),
    managedTuya: () => many(q(`SELECT i.id, i.house_id, i.config->>'uid' AS uid, h.unit_no, p.name AS project FROM integrations i
      JOIN houses h ON h.id=i.house_id LEFT JOIN projects p ON p.id=h.project_id WHERE i.kind='tuya' AND i.config->>'managed'='1' ORDER BY p.name, h.unit_no`)),
    allOfKinds: (kinds) => many(q(`SELECT ${IG_COLS} FROM integrations WHERE kind = ANY($1::text[]) AND status <> 'disabled'`, [kinds])),
    create: (r) => one(q(`INSERT INTO integrations(house_id, kind, name, config, secret, created_by) VALUES ($1,$2,$3,$4::jsonb,$5,$6) RETURNING ${IG_COLS}`,
      [r.houseId, r.kind, r.name, JSON.stringify(r.config || {}), r.secret || null, r.userId || null])),
    update: (id, r) => one(q(`UPDATE integrations SET name=$2, config=$3::jsonb, secret=$4 WHERE id=$1 RETURNING ${IG_COLS}`, [id, r.name, JSON.stringify(r.config || {}), r.secret || null])),
    setStatus: (id, status, err) => q(`UPDATE integrations SET status=$2, last_error=$3, last_sync_at=CASE WHEN $2='ok' THEN now() ELSE last_sync_at END WHERE id=$1`, [id, status, err ? String(err).slice(0, 300) : null]),
    remove: (id) => q('DELETE FROM integrations WHERE id=$1', [id]),
  };

  return { residentUsers, otps, rooms, smartDevices, smartCommands, scenes, household, consents, activations, layout, integrations };
}
