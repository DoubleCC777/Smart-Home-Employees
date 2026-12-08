import { invalid, notFound } from '../domain/errors.js';
import { FOOTPRINT, cameraSpots, estimateWatts, isOn, templateDevices, templateRooms } from '../domain/homeLayout.js';

// ข้อมูลสำหรับเว็บลูกบ้าน — ทุกฟังก์ชันตรวจว่าผู้ใช้เป็นสมาชิกบ้านนั้นจริง (ไม่มี house_id ตายตัว)
// ไม่ส่ง stream_url / IP / รหัสกล้อง ออกไปเด็ดขาด
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createResidentService({ rooms, smartDevices, projects, devices, access, houses, events, notifications, config }) {
  const setupRunning = new Map();

  const houseIdOf = (q) => {
    const id = String(q?.house_id || q?.houseId || '');
    if (!UUID.test(id)) throw invalid('ต้องระบุ house_id');
    return id;
  };

  const presentDevice = (d, camById) => {
    const cam = d.camera_device_id ? camById?.get(d.camera_device_id) : null;
    return {
      id: d.id, room_id: d.room_id, kind: d.kind, name: cam ? (cam.location || cam.name) : d.name,
      position: { x: d.pos_x, y: d.pos_y, z: d.pos_z },
      state: d.state || {},
      online: cam ? cam.status === 'online' : d.online,
      reported_at: cam ? cam.last_seen : d.reported_at,
      integration: d.integration,
      simulated: d.integration === 'simulated',
      camera_id: d.camera_device_id || null,
      watts: estimateWatts(d),
      active: isOn(d),
    };
  };

  const presentCamera = (c) => ({
    id: c.id, name: c.name, location: c.location, kind: c.kind, model: c.model,
    status: c.status, last_seen: c.last_seen,
    snapshot: c.lastSnapshot ? { url: c.lastSnapshot.url, at: c.lastSnapshot.at, type: c.lastSnapshot.type } : null,
  });

  /** ครั้งแรกที่ลูกบ้านเปิดบ้าน: สร้างผังห้องเริ่มต้น + จุดกล้อง (+ อุปกรณ์ทดลองถ้าเปิดโหมดเดโม) */
  async function ensureHouse(houseId) {
    if (setupRunning.has(houseId)) return setupRunning.get(houseId);
    const job = (async () => {
      const info = await projects.houseInfo(houseId);
      const fp = FOOTPRINT[info?.house_type] || FOOTPRINT.default;
      if ((await rooms.count(houseId)) === 0) {
        for (const r of templateRooms(info?.house_type)) await rooms.create(houseId, { ...r, source: 'template' });
      }
      const roomList = await rooms.list(houseId);
      const existing = await smartDevices.list(houseId);
      if (config.residentDemoDevices && !existing.some((d) => d.kind !== 'camera')) {
        let bedroom = 0;
        for (const room of roomList) {
          const idx = room.kind === 'bedroom' ? bedroom++ : 0;
          for (const d of templateDevices(room, { bedroomIndex: idx })) await smartDevices.create(houseId, { ...d, integration: 'simulated' });
        }
      }
      // กล้องจริงจากหลังบ้าน → วางจุดรอบบ้าน (ไม่ใช่ข้อมูลจำลอง)
      const linked = new Set(await smartDevices.cameraIds(houseId));
      const cams = (await devices.list(houseId)).filter((d) => ['camera', 'doorbell'].includes(d.kind));
      const spots = cameraSpots(fp);
      let i = linked.size;
      for (const c of cams) {
        if (linked.has(c.id)) continue;
        const s = spots[i % spots.length]; i += 1;
        await smartDevices.create(houseId, { kind: 'camera', name: c.location || c.name, ...s, integration: 'camera', cameraDeviceId: c.id, state: {} });
      }
    })().finally(() => setupRunning.delete(houseId));
    setupRunning.set(houseId, job);
    return job;
  }

  async function roomsWithMetrics(houseId, devs) {
    const list = await rooms.list(houseId);
    return list.map((r) => {
      const inRoom = devs.filter((d) => d.room_id === r.id);
      const temp = inRoom.find((d) => d.kind === 'temperature')?.state;
      return {
        ...r,
        devices: inRoom.length,
        active: inRoom.filter((d) => d.active).length,
        offline: inRoom.filter((d) => !d.online).length,
        watts: inRoom.reduce((s, d) => s + d.watts, 0),
        temperature: temp ? Number(temp.celsius) : null,
        humidity: temp ? Number(temp.humidity) : null,
        lights_on: inRoom.filter((d) => d.kind === 'light' && d.active).length,
      };
    });
  }

  async function devicesOf(houseId, roomId, cams) {
    const camById = new Map((cams || (await devices.list(houseId))).map((c) => [c.id, c]));
    return (await smartDevices.list(houseId, roomId)).map((d) => presentDevice(d, camById));
  }

  const footprintOf = (roomList) => ({
    w: Math.max(0, ...roomList.map((r) => r.x + r.w)),
    d: Math.max(0, ...roomList.map((r) => r.z + r.d)),
    floors: Math.max(1, ...roomList.map((r) => r.floor)),
  });

  let layoutSvc = null;
  return {
    attachLayout(svc) { layoutSvc = svc; },
    presentDevice: (d) => presentDevice(d),
    ensureHouse,

    async houses(user) {
      const list = await projects.housesOfUser(user.id);
      return list.filter((h) => h.status === 'active').map((h) => ({
        id: h.id, unit_no: h.unit_no, house_no: h.house_no, project: h.project, role: h.role,
        security_mode: h.security_mode, cameras: h.cameras, members: h.members,
      }));
    },

    async dashboard(user, q) {
      const houseId = houseIdOf(q);
      const role = await access.requireMember(user, houseId);
      await ensureHouse(houseId);
      const dash = await houses.dashboard(user, houseId); // ตรวจสิทธิ์ซ้ำในตัว
      const [devs, inbox] = await Promise.all([devicesOf(houseId, null, [...dash.devices.cameras, ...dash.devices.others]), notifications.unreadCount(user)]);
      const roomList = await roomsWithMetrics(houseId, devs);
      const h = dash.house || {};
      const smart = devs.filter((d) => d.kind !== 'camera');
      return {
        house: {
          id: h.id, unit_no: h.unit_no, house_no: h.house_no, project: h.project, province: h.province,
          house_type: h.house_type, area_sqm: h.area_sqm, security_mode: h.security_mode,
          lat: h.project_lat ?? null, lng: h.project_lng ?? null, role,
        },
        footprint: footprintOf(roomList),
        layout: layoutSvc ? await layoutSvc.forDashboard(houseId) : null,
        stats: {
          rooms: roomList.length,
          devices: smart.length,
          devicesActive: smart.filter((d) => d.active).length,
          devicesOffline: smart.filter((d) => !d.online).length,
          simulated: smart.some((d) => d.simulated),
          cameras: dash.devices.cameras.length,
          camerasOnline: dash.devices.cameras.filter((c) => c.status === 'online').length,
          eventsToday: Object.values(dash.events.today || {}).reduce((s, n) => s + Number(n || 0), 0),
          unacked: dash.events.unacked,
          unread: inbox.unread,
          watts: smart.reduce((s, d) => s + d.watts, 0),
        },
        members: (dash.presence.list || []).map((p) => ({ id: p.user_id, name: p.name, presence: p.state, at: p.updated_at })),
        rooms: roomList,
        devices: devs,
        cameras: dash.devices.cameras.map(presentCamera),
        recentEvents: (dash.events.recent || []).slice(0, 6),
        subscription: dash.subscription ? { package: dash.subscription.package_name || dash.subscription.package, status: dash.subscription.status, expires_at: dash.subscription.expires_at } : null,
      };
    },

    async rooms(user, q) {
      const houseId = houseIdOf(q);
      await access.requireMember(user, houseId);
      await ensureHouse(houseId);
      return roomsWithMetrics(houseId, await devicesOf(houseId));
    },

    async devices(user, q) {
      const houseId = houseIdOf(q);
      await access.requireMember(user, houseId);
      await ensureHouse(houseId);
      const roomId = q.room_id ? String(q.room_id) : null;
      if (roomId) {
        const r = await rooms.findById(roomId);
        if (!r || r.house_id !== houseId) throw notFound('ไม่พบห้องนี้');
      }
      return devicesOf(houseId, roomId);
    },

    async cameras(user, q) {
      const houseId = houseIdOf(q);
      const dash = await houses.dashboard(user, houseId);
      return dash.devices.cameras.map(presentCamera);
    },

    async securityEvents(user, q) {
      const houseId = houseIdOf(q);
      return events.list(user, houseId, q);
    },

    async notifications(user, q) {
      const r = await notifications.inbox(user, q);
      const houseId = q?.house_id ? String(q.house_id) : null;
      return houseId ? { ...r, items: r.items.filter((n) => !n.houseId || n.houseId === houseId) } : r;
    },
  };
}
