import { conflict, invalid, notFound } from '../domain/errors.js';
import { PLATFORM } from '../domain/roles.js';
import { nextBillDate } from '../domain/billingRules.js';

const P_STATUS = ['planning', 'selling', 'handover', 'completed'];
const H_STATUS = ['vacant', 'reserved', 'transferred', 'occupied'];
const H_TYPE = ['detached', 'twin', 'townhome', 'commercial', 'condo', 'office_floor', 'zone', 'production_line', 'warehouse', 'hotel_room', 'common_area'];
const P_KIND = ['village', 'office', 'factory', 'hotel', 'condo']; // ประเภทสถานที่
const str = (v, n = 200) => (v === undefined ? undefined : v === null || String(v).trim() === '' ? null : String(v).trim().slice(0, n));
const numOrNull = (v) => (v === undefined ? undefined : v === null || v === '' ? null : Number(v));

function projectFields(b) {
  const f = {
    name: str(b.name), code: str(b.code, 20)?.toUpperCase?.() ?? str(b.code, 20), company: str(b.company), address: str(b.address, 500),
    province: str(b.province, 80), phone: str(b.phone, 40), planned_units: numOrNull(b.planned_units), status: b.status,
    lat: numOrNull(b.lat), lng: numOrNull(b.lng),
    kind: b.kind, tax_id: str(b.tax_id, 20), contact_name: str(b.contact_name, 120), contact_email: str(b.contact_email, 160), open_hours: str(b.open_hours, 120),
  };
  if (f.kind !== undefined && !P_KIND.includes(f.kind)) throw invalid('ประเภทสถานที่ไม่ถูกต้อง');
  if (f.tax_id && !/^\d{13}$/.test(f.tax_id.replace(/\D/g, ''))) throw invalid('เลขผู้เสียภาษีต้องเป็นตัวเลข 13 หลัก');
  if (f.status !== undefined && !P_STATUS.includes(f.status)) throw invalid('สถานะโครงการไม่ถูกต้อง');
  if (f.planned_units != null && !(f.planned_units >= 0 && f.planned_units < 100000)) throw invalid('จำนวนยูนิตไม่ถูกต้อง');
  if ((f.lat != null && Math.abs(f.lat) > 90) || (f.lng != null && Math.abs(f.lng) > 180)) throw invalid('พิกัดไม่ถูกต้อง');
  return Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined));
}
function houseFields(b) {
  const f = {
    unit_no: str(b.unit_no, 40), house_no: str(b.house_no, 40), zone: str(b.zone, 40), house_type: b.house_type, area_sqm: numOrNull(b.area_sqm),
    status: b.status, meter_no: str(b.meter_no, 40), tariff: b.tariff, solar_kwp: b.solar_kwp === undefined ? undefined : Number(b.solar_kwp) || 0, note: str(b.note, 500),
  };
  if (f.status !== undefined && !H_STATUS.includes(f.status)) throw invalid('สถานะบ้านไม่ถูกต้อง');
  if (f.house_type !== undefined && !H_TYPE.includes(f.house_type)) throw invalid('ประเภทบ้านไม่ถูกต้อง');
  if (f.tariff !== undefined && !['normal', 'tou'].includes(f.tariff)) throw invalid('ประเภทอัตราค่าไฟไม่ถูกต้อง');
  if (f.solar_kwp !== undefined && !(f.solar_kwp >= 0 && f.solar_kwp <= 100)) throw invalid('ขนาดโซลาร์ 0–100 kWp');
  return Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined));
}

export function createHouseService({ repos, docs, access, audit, events, energy, billing }) {
  const { projects, users, memberships, devices, invitations, geofences, presence } = repos;
  const scope = (user) => access.managerScope(user);

  return {
    // ---------------------------------------------------------------- โครงการ
    async createProject(user, b = {}) {
      access.requireManagerRole(user);
      const f = projectFields(b);
      if (!f.name) throw invalid('ต้องมีชื่อโครงการ');
      const p = await projects.create(f, user.id);
      await audit.log(user.id, 'project.create', p.id);
      return p;
    },
    async updateProject(user, id, b = {}) {
      await access.requireProjectAccess(user, id);
      const f = projectFields(b);
      if (f.name === null) throw invalid('ต้องมีชื่อโครงการ');
      const p = await projects.update(id, f);
      await audit.log(user.id, 'project.update', id);
      return p;
    },
    async removeProject(user, id) {
      access.requireAdmin(user);
      if (await projects.countHouses(id)) throw conflict('ลบไม่ได้: โครงการยังมีบ้านอยู่');
      await projects.remove(id);
      await audit.log(user.id, 'project.delete', id);
      return { ok: true };
    },
    async listProjects(user) { access.requireManagerRole(user); return projects.list(scope(user)); },
    async searchProjects(user, q = {}) { access.requireManagerRole(user); return projects.search({ ...q, managerId: scope(user) }); },
    async projectDetail(user, id) {
      const p = await access.requireProjectAccess(user, id);
      return { ...p, stats: await projects.stats(id), staff: await projects.staff(id) };
    },
    async projectStats(user, projectId) { await access.requireProjectAccess(user, projectId); return projects.stats(projectId); },
    async addStaff(user, projectId, { user_id, title } = {}) {
      access.requireAdmin(user);
      await access.requireProjectAccess(user, projectId);
      const u = await users.findById(user_id);
      if (!u) throw notFound('user not found');
      if (!['developer', 'admin'].includes(u.platform_role)) throw invalid('ผู้ใช้ต้องมีบทบาทนิติบุคคล/ผู้พัฒนา');
      await projects.addStaff(projectId, user_id, str(title, 80));
      await audit.log(user.id, 'project.staff.add', `${projectId}:${user_id}`);
      return projects.staff(projectId);
    },
    async removeStaff(user, projectId, userId) {
      access.requireAdmin(user);
      await projects.removeStaff(projectId, userId);
      await audit.log(user.id, 'project.staff.remove', `${projectId}:${userId}`);
      return projects.staff(projectId);
    },

    // ---------------------------------------------------------------- บ้าน (ฝั่งผู้ดูแล)
    async createHouse(user, projectId, b = {}) {
      await access.requireProjectAccess(user, projectId);
      const f = houseFields(b);
      if (!f.unit_no) throw invalid('ต้องมีเลขยูนิต');
      const h = await projects.createHouse(projectId, f);
      await audit.log(user.id, 'house.create', h.id);
      return h;
    },
    /** สร้างหลายหลังพร้อมกัน เช่น โซน A เลข 1–40 -> A-01 ... A-40 */
    async bulkCreateHouses(user, projectId, { prefix = '', from = 1, to = 10, pad = 2, zone, house_type = 'detached', area_sqm } = {}) {
      await access.requireProjectAccess(user, projectId);
      // รับเฉพาะตัวเลข 0-9 (กัน 1e2, 1.5, -3, ตัวอักษร)
      const digits = (v) => /^\d+$/.test(String(v ?? '').trim());
      if (![from, to, pad].every(digits)) throw invalid('ตั้งแต่เลข / ถึงเลข / จำนวนหลัก ต้องเป็นตัวเลขเท่านั้น');
      const a = Number(from); const z = Number(to); pad = Number(pad);
      if (!(z >= a && z - a < 500)) throw invalid('ช่วงเลขไม่ถูกต้อง (สูงสุด 500 หลัง)');
      if (pad > 10) throw invalid('จำนวนหลักต้องไม่เกิน 10');
      const existing = new Set((await projects.listHouses(projectId)).map((h) => h.unit_no));
      let created = 0; let skipped = 0;
      for (let i = a; i <= z; i++) {
        const unit = `${str(prefix, 20) || ''}${String(i).padStart(Number(pad) || 0, '0')}`;
        if (existing.has(unit)) { skipped++; continue; }
        await projects.createHouse(projectId, houseFields({ unit_no: unit, zone, house_type, area_sqm }));
        created++;
      }
      await audit.log(user.id, 'house.bulk_create', `${projectId}:${created}`);
      return { created, skipped };
    },
    async updateHouse(user, houseId, b = {}) {
      await access.requireManagerOfHouse(user, houseId);
      const f = houseFields(b);
      if (f.unit_no === null) throw invalid('ต้องมีเลขยูนิต');
      const h = await projects.updateHouse(houseId, f);
      await audit.log(user.id, 'house.update', houseId);
      return h;
    },
    /** ลบบ้าน: ต้องระบุเหตุผล (อย่างน้อย 5 ตัวอักษร) และเก็บไว้ในประวัติการใช้งาน (Audit log) */
    async removeHouse(user, houseId, reason) {
      await access.requireManagerOfHouse(user, houseId);
      const why = String(reason || '').trim().replace(/\s+/g, ' ').slice(0, 300);
      if (why.length < 5) throw invalid('ระบุเหตุผลการลบบ้าน (อย่างน้อย 5 ตัวอักษร)');
      const info = await projects.houseInfo(houseId);
      if (await memberships.countActive(houseId)) throw conflict('ลบไม่ได้: บ้านนี้มีผู้อยู่อาศัย');
      await projects.removeHouse(houseId);
      await audit.log(user.id, 'house.delete', `${houseId} · บ้าน ${info?.unit_no || '-'}${info?.project ? ` (${info.project})` : ''} · เหตุผล: ${why}`);
      return { ok: true };
    },
    /**
     * ส่งออกทั้งรายการ (Excel/PDF) — เรียกหลังยืนยัน PIN แล้วเท่านั้น
     * ดึงทุกหน้าตามตัวกรอง (สูงสุด 20,000 แถว) ตามสิทธิ์ของผู้ใช้ แล้วจดประวัติว่าใครส่งออกอะไร กี่รายการ
     */
    async exportList(user, what, q = {}, format = 'excel') {
      const { page, size, ...filters } = q;
      const fetchPage = what === 'projects' ? (p) => this.searchProjects(user, { ...filters, page: p, size: 200 })
        : what === 'houses' ? (p) => this.searchHouses(user, { ...filters, page: p, size: 200 }) : null;
      if (!fetchPage) throw invalid('ไม่รู้จักรายการที่จะส่งออก');
      const items = [];
      for (let p = 1; items.length < 20000; p++) {
        const r = await fetchPage(p);
        items.push(...r.items);
        if (!r.items.length || items.length >= r.total) break;
      }
      const fmt = format === 'pdf' ? 'pdf' : 'excel';
      await audit.log(user.id, `export.${what}`, `${fmt}:${items.length}:${filters.kind || ''}`);
      return { items, total: items.length };
    },
    async listHouses(user, projectId) { await access.requireProjectAccess(user, projectId); return projects.listHouses(projectId); },
    async searchHouses(user, q = {}) {
      access.requireManagerRole(user);
      if (user.role !== PLATFORM.ADMIN && q.projectId) await access.requireProjectAccess(user, q.projectId);
      return projects.searchHouses({ ...q, managerId: scope(user) });
    },
    /** รายละเอียดบ้านสำหรับผู้ดูแล — ไม่มีเหตุการณ์/รูป/ตำแหน่ง (ความเป็นส่วนตัวของลูกบ้าน) */
    async houseAdminDetail(user, houseId) {
      await access.requireManagerOfHouse(user, houseId);
      const h = await projects.houseInfo(houseId);
      if (!h) throw notFound('house not found');
      return {
        ...h,
        owner: await projects.houseOwner(houseId),
        members: await memberships.countActive(houseId),
        subscription: await (async () => { const s = await billing.getSubscription(houseId); return s && { ...s, next_bill: s.status === 'active' && Number(s.price_month) > 0 ? nextBillDate(s.started_at) : null }; })(),
        devices: await devices.list(houseId),
        invoices: (await billing.searchInvoices({ houseId, size: 12 })).items,
        invitations: await invitations.listActive(houseId),
      };
    },

    // ---------------------------------------------------------------- บ้านของฉัน (ลูกบ้าน)
    myHouses: (user) => projects.housesOfUser(user.id),
    async houseInfo(user, houseId) {
      await access.requireAccess(user, houseId);
      const h = await projects.houseInfo(houseId);
      if (!h) throw notFound('house not found');
      return h;
    },
    async houseAccess(user, houseId) { return { role: await access.requireAccess(user, houseId) }; },

    /** แดชบอร์ดบ้าน: รวมทุกอย่างที่หน้าแรกของบ้านต้องใช้ในคำขอเดียว */
    async dashboard(user, houseId) {
      const role = await access.requireMember(user, houseId);
      const now = Date.now();
      const since = new Date(now - (now + 7 * 3600e3) % 864e5); // เที่ยงคืนวันนี้ (เวลาไทย)
      const [info, sub, devs, recent, today, unacked, snaps, geo, pres, energyView] = await Promise.all([
        projects.houseInfo(houseId), billing.getSubscription(houseId), devices.list(houseId),
        docs.events.list(houseId, { limit: 8 }), docs.events.countByType(houseId, since), docs.events.unackedCount(houseId),
        docs.events.latestSnapshots(houseId, 30), geofences.get(houseId), presence.listByHouse(houseId),
        energy.overview(user, houseId, { range: 14 }).catch(() => null),
      ]);
      const cams = devs.filter((d) => ['camera', 'doorbell'].includes(d.kind)).map((d) => {
        const s = snaps.find((e) => e.deviceId === d.id);
        return { ...d, lastSnapshot: s ? { url: events.mediaUrl(s.snapshotMediaId), at: s.at, type: s.type } : null };
      });
      return {
        role, house: info, subscription: sub,
        devices: { total: devs.length, online: devs.filter((d) => d.status === 'online').length, cameras: cams, others: devs.filter((d) => !['camera', 'doorbell'].includes(d.kind)) },
        events: { recent: recent.map(events.present), today, unacked },
        presence: { geofence: !!geo, list: pres },
        energy: energyView && energyView.hasData ? { today: energyView.today, month: energyView.month, daily: energyView.daily } : null,
      };
    },
  };
}
