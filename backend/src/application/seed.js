import fs from 'node:fs';
import path from 'node:path';
import { EVENT_TYPES } from '../domain/eventTypes.js';
import { invoiceNo, priceWithVat, dueDateOf, periodOf } from '../domain/billingRules.js';
import { buildDemoDays } from './energyService.js';

/**
 * ข้อมูลเริ่มต้นเมื่อฐานข้อมูลยังว่าง
 *  - เสมอ: บัญชีแอดมิน, เทมเพลตแจ้งเตือน, คีย์ VAPID
 *  - SEED_DEMO (ค่าเริ่มต้นเปิด): ข้อมูลเดโมเต็มรูปแบบ 3 โครงการ 120 หลัง สำหรับทดสอบ/นำเสนอลูกค้า
 */
export async function seedInitialData({ repos, docs, hasher, config, settings, notifications, media, demoDir }) {
  await notifications.seedTemplates();
  await settings.ensureVapid();
  if ((await repos.users.count()) > 0) return;

  const adminPw = config.adminPassword || 'admin1234';
  const admin = await repos.users.create({ email: config.adminEmail, passwordHash: await hasher.hash(adminPw), name: 'ผู้ดูแลระบบ', role: 'admin', phone: '02-000-0000' });
  console.log(`[seed] สร้างแอดมิน ${config.adminEmail}${config.adminPassword ? '' : ' / admin1234 (เปลี่ยนรหัสผ่านก่อนใช้งานจริง)'}`);
  if (!config.seedDemo) return;

  const t0 = Date.now();
  console.log('[seed] กำลังสร้างข้อมูลเดโม (ครั้งแรกใช้เวลาประมาณ 10–60 วินาที)...');
  await seedDemo({ repos, docs, hasher, admin, settings, media, demoDir });
  console.log(`[seed] ข้อมูลเดโมพร้อม (${Math.round((Date.now() - t0) / 1000)} วินาที) — เจ้าของบ้าน owner@demo.local / นิติบุคคล juristic@demo.local · รหัส demo1234`);
}

// ---------------------------------------------------------------------------------------------- เดโม
const FIRST = ['สมชาย', 'สมหญิง', 'วิชัย', 'มาลี', 'ประเสริฐ', 'สุดา', 'อนันต์', 'กมลา', 'ธนพล', 'ปิยะนุช', 'ณัฐวุฒิ', 'อรอุมา', 'กิตติ', 'จันทร์เพ็ญ', 'ศักดิ์ชัย', 'วรรณา', 'ชัยวัฒน์', 'พรทิพย์', 'ธีรวัฒน์', 'นภัสสร', 'สุรเชษฐ์', 'รัชนี', 'อภิชาติ', 'ศิริพร', 'ภานุวัฒน์', 'กัญญารัตน์', 'วีระพงษ์', 'ดวงใจ', 'ปกรณ์', 'เบญจวรรณ'];
const LAST = ['ใจดี', 'รักไทย', 'ศรีสุข', 'วงศ์ทอง', 'บุญมา', 'แสงทอง', 'พึ่งบุญ', 'มั่นคง', 'เจริญผล', 'ทองดี', 'สุขสวัสดิ์', 'ประเสริฐศรี', 'กิจเจริญ', 'นาคสวัสดิ์', 'อินทร์แก้ว', 'ชัยมงคล', 'ศรีวงศ์', 'บุญเรือง', 'พรหมมา', 'สมบูรณ์'];

function rng(seed = 42) { let s = seed; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }

async function seedDemo({ repos, docs, hasher, admin, settings, media, demoDir }) {
  const R = rng(20261125);
  const pick = (arr) => arr[Math.floor(R() * arr.length)];
  const { users, projects, memberships, devices, billing, geofences, presence, rules, audit, channels } = repos;
  const pw = await hasher.hash('demo1234');
  const mkUser = (email, name, role = 'user', phone = null) => users.create({ email, passwordHash: pw, name, role, phone });

  await settings.update({ id: admin.id, role: 'admin' }, 'company', {
    name: 'บริษัท สมาร์ทโฮม ทรีอินวัน จำกัด', taxId: '0105569000000', address: '99/9 ถนนบางนา-ตราด แขวงบางนา เขตบางนา กรุงเทพฯ 10260',
    phone: '02-000-0000', email: 'billing@smarthome.local', bank: 'กสิกรไทย 000-0-00000-0 บจก. สมาร์ทโฮม ทรีอินวัน',
  });
  await settings.update({ id: admin.id, role: 'admin' }, 'app', { demoMode: true });

  // ---------------- แพ็กเกจ
  const pkgDefs = [
    { name: 'Basic', price_month: 199, camera_limit: 2, video_days: 7, member_limit: 4, sort: 1, description: 'เริ่มต้นสำหรับบ้านทั่วไป', features: ['กล้อง 2 ตัว', 'สมาชิกในบ้าน 4 คน', 'เก็บคลิป 7 วัน', 'แจ้งเตือน LINE/Push', 'วิเคราะห์ค่าไฟพื้นฐาน'] },
    { name: 'Standard', price_month: 299, camera_limit: 4, video_days: 14, member_limit: 8, sort: 2, description: 'ยอดนิยมสำหรับบ้านเดี่ยว', features: ['กล้อง 4 ตัว', 'สมาชิกในบ้าน 8 คน', 'เก็บคลิป 14 วัน', 'ตรวจจับคนยืนนาน/พัสดุ', 'Geofence เปิด-ปิดอัตโนมัติ', 'พยากรณ์ค่าไฟ + TOU'] },
    { name: 'Premium', price_month: 499, camera_limit: 8, video_days: 30, member_limit: 15, sort: 3, description: 'ครบทุกฟีเจอร์ บ้านหลังใหญ่', features: ['กล้อง 8 ตัว', 'สมาชิกในบ้าน 15 คน', 'เก็บคลิป 30 วัน', 'ทุกฟีเจอร์ของ Standard', 'รายงานโซลาร์ขั้นสูง', 'บริการหลังการขายด่วน'] },
  ];
  const pk = {};
  for (const d of pkgDefs) pk[d.name] = await billing.upsertPackage({ ...d, active: true });

  // ---------------- ผู้ใช้ฝั่งโครงการ
  const juristic = await mkUser('juristic@demo.local', 'นิติบุคคล กรีนเนอรี่', 'developer', '02-111-2222');
  const dev2 = await mkUser('riverside@demo.local', 'ฝ่ายขาย ริมน้ำ', 'developer', '02-333-4444');
  const dev3 = await mkUser('sunrise@demo.local', 'นิติบุคคล ซันไรส์', 'developer', '053-555-666');

  const projectDefs = [
    { name: 'เดอะ กรีนเนอรี่ บางนา', code: 'GRN', company: 'บริษัท กรีนโฮม ดีเวลลอปเม้นท์ จำกัด', address: '88 ถนนบางนา-ตราด กม.12 ต.บางพลีใหญ่ อ.บางพลี', province: 'สมุทรปราการ', phone: '02-111-2222', planned_units: 60, status: 'handover', lat: 13.6402, lng: 100.6863, owner: juristic, zones: [['A', 24], ['B', 24]], type: 'detached', area: 210 },
    { name: 'บ้านสวนริมน้ำ ราชพฤกษ์', code: 'RMN', company: 'บริษัท ริมน้ำ เรียลเอสเตท จำกัด', address: '199 ถนนราชพฤกษ์ ต.บางรักน้อย อ.เมือง', province: 'นนทบุรี', phone: '02-333-4444', planned_units: 48, status: 'selling', lat: 13.8621, lng: 100.4593, owner: dev2, zones: [['R', 40]], type: 'twin', area: 160 },
    { name: 'เดอะ ซันไรส์ วิลล์ เชียงใหม่', code: 'SRV', company: 'บริษัท ซันไรส์ พร็อพเพอร์ตี้ จำกัด', address: '55 ถนนเชียงใหม่-ฮอด ต.หนองควาย อ.หางดง', province: 'เชียงใหม่', phone: '053-555-666', planned_units: 40, status: 'completed', lat: 18.7351, lng: 98.9412, owner: dev3, zones: [['S', 32]], type: 'townhome', area: 120 },
  ];

  let ownerSeq = 0;
  const houses = []; // { id, project, unit, status, pkg, solar, owner }
  for (const pd of projectDefs) {
    const { owner, zones, type, area, ...f } = pd;
    const p = await projects.create(f, owner.id);
    if (owner === juristic) await projects.addStaff(p.id, juristic.id, 'ผู้จัดการนิติบุคคล');
    for (const [zone, n] of zones) {
      for (let i = 1; i <= n; i++) {
        const r = R();
        const status = r < 0.62 ? 'occupied' : r < 0.74 ? 'transferred' : r < 0.84 ? 'reserved' : 'vacant';
        const solar = status === 'occupied' && R() < 0.55 ? pick([3, 5, 5, 7.5, 10]) : 0;
        const unit = `${zone}-${String(i).padStart(2, '0')}`;
        const h = await projects.createHouse(p.id, {
          unit_no: unit, house_no: `${88 + houses.length}/${i}`, zone: `โซน ${zone}`, house_type: type, area_sqm: area + Math.round(R() * 60),
          status, meter_no: `PEA${String(10000000 + Math.floor(R() * 89999999))}`, tariff: R() < 0.15 ? 'tou' : 'normal', solar_kwp: solar,
        });
        houses.push({ id: h.id, project: p, unit, status, solar, lat: p.lat + (R() - 0.5) * 0.004, lng: p.lng + (R() - 0.5) * 0.004 });
      }
    }
  }

  // ---------------- เจ้าของบ้านเดโมหลัก (2 หลัง) + สมาชิกในบ้าน
  const demoOwner = await mkUser('owner@demo.local', 'คุณสมชาย ใจดี', 'user', '081-234-5678');
  const demoMember = await mkUser('member@demo.local', 'คุณมาลี ใจดี', 'user', '089-876-5432');
  const demoGuest = await mkUser('guest@demo.local', 'แม่บ้าน สมศรี', 'user', '086-111-2233');
  const mainHouse = houses.find((h) => h.unit === 'A-07');
  Object.assign(mainHouse, { status: 'occupied', solar: 7.5, main: true });
  await projects.updateHouse(mainHouse.id, { status: 'occupied', solar_kwp: 7.5, tariff: 'normal', note: 'บ้านตัวอย่างสำหรับสาธิต' });
  const secondHouse = houses.find((h) => h.unit === 'S-03');
  Object.assign(secondHouse, { status: 'occupied', solar: 5, main: true });
  await projects.updateHouse(secondHouse.id, { status: 'occupied', solar_kwp: 5 });

  for (const h of houses) {
    if (!['occupied', 'transferred'].includes(h.status)) continue;
    let owner;
    if (h === mainHouse || h === secondHouse) owner = demoOwner;
    else {
      ownerSeq++;
      owner = await mkUser(`owner${String(ownerSeq).padStart(3, '0')}@demo.local`, `คุณ${pick(FIRST)} ${pick(LAST)}`, 'user', `08${Math.floor(R() * 10)}-${String(Math.floor(R() * 900) + 100)}-${String(Math.floor(R() * 9000) + 1000)}`);
    }
    h.owner = owner;
    await memberships.upsert({ userId: owner.id, houseId: h.id, role: 'owner', status: 'active', expiresAt: null });
  }
  await memberships.upsert({ userId: demoMember.id, houseId: mainHouse.id, role: 'member', status: 'active', expiresAt: null });
  await memberships.upsert({ userId: demoGuest.id, houseId: mainHouse.id, role: 'guest', status: 'active', expiresAt: new Date(Date.now() + 60 * 864e5) });
  const pendingUser = await mkUser('pending@demo.local', 'คุณกิตติ ใจดี', 'user', '082-222-3333');
  await memberships.upsert({ userId: pendingUser.id, houseId: mainHouse.id, role: 'member', status: 'pending', expiresAt: null });

  // ---------------- แพ็กเกจ อุปกรณ์ กฎ
  const nowIso = new Date();
  const camLoc = ['ประตูหน้าบ้าน', 'โรงจอดรถ', 'สวนหลังบ้าน', 'ข้างบ้าน', 'ระเบียงชั้น 2', 'ทางเดินข้าง', 'ห้องนั่งเล่น', 'ประตูหลัง'];
  let serial = 1000;
  for (const h of houses) {
    if (!h.owner) continue;
    const r = R();
    const pkgName = h.main ? (h === mainHouse ? 'Premium' : 'Standard') : r < 0.35 ? 'Basic' : r < 0.8 ? 'Standard' : 'Premium';
    const st = h.main ? 'active' : R() < 0.86 ? 'active' : R() < 0.5 ? 'trial' : 'expired';
    h.pkg = pk[pkgName]; h.sub = st;
    await billing.setSubscription({ houseId: h.id, packageId: h.pkg.id, status: st, expiresAt: new Date(Date.now() + (st === 'expired' ? -5 : 25) * 864e5) });
    if (st === 'expired') continue;
    const nCam = h === mainHouse ? 4 : Math.max(1, Math.min(h.pkg.camera_limit, 1 + Math.floor(R() * 3)));
    h.cams = [];
    const offlineHouse = R() < 0.06;
    for (let c = 0; c < nCam; c++) {
      const online = !(offlineHouse && c === 0);
      const d = await devices.create({ houseId: h.id, kind: c === 0 && R() < 0.4 ? 'doorbell' : 'camera', name: `กล้อง ${c + 1}`, location: camLoc[c], model: pick(['Hikvision DS-2CD1043', 'Dahua IPC-HFW1430', 'TP-Link Tapo C320WS', 'Ezviz C3TN']), serial: `CAM${serial++}`, firmware: `v5.${Math.floor(R() * 8)}.${Math.floor(R() * 20)}`, ip: `192.168.1.${20 + c}`, status: online ? 'online' : 'offline', lastSeen: online ? nowIso : new Date(Date.now() - (2 + R() * 30) * 3600e3) });
      h.cams.push(d);
    }
    await devices.create({ houseId: h.id, kind: 'hub', name: 'Smart Hub', location: 'ห้องนั่งเล่น', model: 'SH-Edge 1', serial: `HUB${serial++}`, firmware: 'v1.4.2', status: 'online', lastSeen: nowIso });
    await devices.create({ houseId: h.id, kind: 'meter', name: 'มิเตอร์ไฟอัจฉริยะ', location: 'ตู้ไฟหน้าบ้าน', model: 'Eastron SDM120', serial: `MTR${serial++}`, firmware: 'v2.1', status: 'online', lastSeen: nowIso });
    if (h.solar) await devices.create({ houseId: h.id, kind: 'inverter', name: `อินเวอร์เตอร์ ${h.solar} kW`, location: 'โรงจอดรถ', model: pick(['Huawei SUN2000-5KTL', 'Growatt MIN 5000TL-X', 'SMA Sunny Boy 5.0']), serial: `INV${serial++}`, firmware: 'v3.0.8', status: 'online', lastSeen: nowIso });
    if (h === mainHouse) await devices.create({ houseId: h.id, kind: 'sensor', name: 'เซนเซอร์ประตู', location: 'ประตูหน้าบ้าน', model: 'Aqara MCCGQ11LM', serial: `SNS${serial++}`, status: 'online', lastSeen: nowIso });
    if (h === mainHouse) {
      for (const [kind, name, location, model] of [['light', 'ไฟหน้าบ้าน', 'หน้าบ้าน', 'Shelly 1PM'], ['light', 'ไฟห้องนั่งเล่น', 'ห้องนั่งเล่น', 'Sonoff Basic'], ['lock', 'ล็อกประตูหน้า', 'ประตูหน้าบ้าน', 'Yale Linus'], ['siren', 'ไซเรนกันขโมย', 'โถงทางเข้า', 'Aqara Siren']]) {
        await devices.create({ houseId: h.id, kind, name, location, model, serial: `CTL${serial++}`, status: 'online', lastSeen: nowIso });
      }
    }
    if (R() < 0.3) await rules.upsert(h.id, { enabled: true, dwell_seconds: pick([120, 180, 300]), cooldown_minutes: 15, active_from: '00:00', active_to: '23:59' });
  }

  // ---------------- ใบแจ้งหนี้ย้อนหลัง 6 เดือน
  const cur = periodOf();
  const periods = []; for (let i = 5, [y, m] = cur.split('-').map(Number); i >= 0; i--) { const d = new Date(Date.UTC(y, m - 1 - i, 1)); periods.push(d.toISOString().slice(0, 7)); }
  const seqs = {};
  for (const p of periods) seqs[p] = 1;
  for (const h of houses) {
    if (!h.pkg || h.sub !== 'active') continue;
    const startIdx = h.main ? 0 : Math.floor(R() * 4);
    for (let i = startIdx; i < periods.length; i++) {
      const p = periods[i]; const isCur = p === cur; const isPrev = i === periods.length - 2;
      const late = !isCur && isPrev && R() < 0.08;
      const price = priceWithVat(h.pkg.price_month, 7);
      const status = isCur ? (R() < 0.82 ? 'paid' : 'issued') : late ? 'overdue' : 'paid';
      await billing.createInvoice({ no: invoiceNo(p, seqs[p]++), houseId: h.id, packageName: h.pkg.name, period: p, ...price, dueDate: dueDateOf(p, 15),
        status, paidAt: status === 'paid' ? new Date(Date.parse(`${p}-0${1 + Math.floor(R() * 9)}T10:00:00Z`)) : null, payMethod: status === 'paid' ? pick(['transfer', 'promptpay', 'promptpay', 'card']) : null });
    }
  }

  // ---------------- พลังงานย้อนหลัง 120 วัน (รายชั่วโมง)
  for (const h of houses) {
    if (!h.owner) continue;
    const profile = { baseLoad: 0.22 + R() * 0.22, ac: 0.55 + R() * 0.9 };
    await docs.energy.putDays(buildDemoDays(h.id, { solarKwp: h.solar || 0, days: h.main ? 120 : 75, rnd: R, profile }));
  }

  // ---------------- เหตุการณ์ 30 วัน (+ ภาพตัวอย่างสำหรับบ้านเดโมหลัก)
  const imgOf = {};
  const now = Date.now();
  for (const h of houses) {
    if (!h.cams?.length) continue;
    if (h.main && media && demoDir) {
      imgOf[h.id] = {};
      for (const [type, file] of Object.entries({ person_dwell: 'person_night.jpg', person: 'person_day.jpg', vehicle: 'vehicle.jpg', pet: 'pet.jpg', parcel: 'parcel.jpg' })) {
        const fp = path.join(demoDir, file);
        if (fs.existsSync(fp)) imgOf[h.id][type] = (await media.saveRaw({ houseId: h.id, kind: 'snapshot', contentType: 'image/jpeg', filename: file, stream: fs.createReadStream(fp) })).id;
      }
      const clip = path.join(demoDir, 'dwell_clip.mp4');
      if (fs.existsSync(clip)) imgOf[h.id].clip = (await media.saveRaw({ houseId: h.id, kind: 'clip', contentType: 'video/mp4', filename: 'dwell_clip.mp4', stream: fs.createReadStream(clip) })).id;
    }
    const evs = [];
    const days = h.main ? 30 : 21;
    for (let dd = 0; dd < days; dd++) {
      const dayBase = now - dd * 864e5;
      const plan = [['person', 2 + Math.floor(R() * 5)], ['vehicle', 1 + Math.floor(R() * 3)], ['pet', Math.floor(R() * 2)], ['parcel', R() < 0.55 ? 1 : 0], ['person_dwell', R() < (h.main ? 0.35 : 0.12) ? 1 : 0]];
      for (const [type, n] of plan) {
        for (let k = 0; k < n; k++) {
          const hour = type === 'person_dwell' ? pick([1, 2, 3, 22, 23, 19, 20]) : type === 'parcel' ? 9 + Math.floor(R() * 8) : 6 + Math.floor(R() * 16);
          const at = new Date(dayBase - ((new Date(dayBase + 7 * 3600e3).getUTCHours() - hour) * 3600e3) - Math.floor(R() * 3600e3));
          if (at.getTime() > now) continue;
          const cam = type === 'parcel' ? h.cams[0] : pick(h.cams);
          const recent = now - at.getTime() < 10 * 864e5;
          evs.push({
            houseId: h.id, type, severity: EVENT_TYPES[type].severity, deviceId: cam.id, camera: cam.location, at,
            data: type === 'person_dwell' ? { seconds: 185 + Math.floor(R() * 300) } : {},
            ...(imgOf[h.id] && recent && imgOf[h.id][type] ? { snapshotMediaId: imgOf[h.id][type] } : {}),
            ...(imgOf[h.id] && recent && type === 'person_dwell' && imgOf[h.id].clip ? { clipMediaId: imgOf[h.id].clip } : {}),
            ...(dd > 1 || R() < 0.3 ? { ackAt: new Date(at.getTime() + 600e3), ackBy: h.owner.id } : {}),
          });
        }
      }
    }
    for (let i = 0; i < evs.length; i += 500) await docs.events.addMany(evs.slice(i, i + 500));
    if (h.main) {
      // กล่องแจ้งเตือนของเจ้าของบ้านเดโม
      const notes = evs.filter((e) => ['person_dwell', 'parcel', 'vehicle'].includes(e.type)).sort((a, b) => b.at - a.at).slice(0, 25).map((e) => ({
        userId: demoOwner.id, houseId: h.id, type: e.type, severity: e.severity,
        title: EVENT_TYPES[e.type].title.replace('{house}', `${h.project.name} ${h.unit}`),
        body: EVENT_TYPES[e.type].body.replace('{camera}', e.camera).replace('{minutes}', String(Math.round((e.data.seconds || 0) / 60))).replace('{time}', e.at.toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' })),
        deliveries: [{ channel: 'push', ok: true }, ...(e.type === 'person_dwell' ? [{ channel: 'line', ok: true }] : [])],
        at: e.at, readAt: now - e.at.getTime() > 864e5 ? new Date() : null,
      }));
      await docs.notifications.addMany(notes);
    }
  }

  // ---------------- Geofence + การอยู่บ้าน
  for (const h of [mainHouse, secondHouse]) {
    await geofences.upsert(h.id, { lat: h.lat, lng: h.lng, radius_m: 150, auto_arm: true });
  }
  await presence.set(demoOwner.id, mainHouse.id, 'home', 12);
  await presence.set(demoMember.id, mainHouse.id, 'away', 8400);
  await channels.ensure(demoOwner.id);

  for (const a of ['project.create', 'house.bulk_create', 'invoice.generate', 'package.upsert', 'user.create']) await audit.log(admin.id, a, 'demo');
}
