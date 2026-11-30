import { invalid, forbidden } from '../domain/errors.js';
import { distanceM, validLatLng } from '../domain/geo.js';

const MODES = ['home', 'away', 'off'];

/**
 * Geofence: สมาชิกส่งตำแหน่งจากมือถือ -> ระบบรู้ว่าอยู่/ไม่อยู่บ้าน
 * auto_arm: ทุกคนออกจากบ้าน = โหมด "ไม่อยู่บ้าน" (แจ้งเตือนคน/รถ/สัตว์) · มีคนกลับมา = "อยู่บ้าน"
 */
export function createGeofenceService({ geofences, presence, projects, users, access, events, audit, hasLocationConsent }) {
  async function changeMode(houseId, mode, reason, actorId) {
    const h = await projects.houseInfo(houseId);
    if (h.security_mode === mode) return false;
    await projects.setMode(houseId, mode);
    await events.record(houseId, { type: 'mode_changed', data: { mode, reason } }, { excludeUserId: actorId });
    return true;
  }

  return {
    async get(user, houseId) {
      await access.requireMember(user, houseId);
      const [g, h, list] = await Promise.all([geofences.get(houseId), projects.houseInfo(houseId), presence.listByHouse(houseId)]);
      return {
        geofence: g,
        suggested: g ? null : (h.project_lat ? { lat: h.project_lat, lng: h.project_lng } : null),
        mode: h.security_mode, presence: list, me: list.find((p) => p.user_id === user.id) || null,
      };
    },
    async set(user, houseId, { lat, lng, radius_m = 150, auto_arm = true } = {}) {
      await access.requireOwner(user, houseId);
      const la = Number(lat); const ln = Number(lng); const r = Number(radius_m);
      if (!validLatLng(la, ln)) throw invalid('พิกัดไม่ถูกต้อง');
      if (!(r >= 50 && r <= 2000)) throw invalid('รัศมีต้องอยู่ระหว่าง 50–2000 เมตร');
      const g = await geofences.upsert(houseId, { lat: la, lng: ln, radius_m: Math.round(r), auto_arm: !!auto_arm });
      await audit.log(user.id, 'geofence.set', houseId);
      return g;
    },
    /** มือถือส่งตำแหน่งเป็นระยะ (หรือเมื่อเข้า/ออกพื้นที่) */
    async report(user, houseId, { lat, lng } = {}) {
      await access.requireMember(user, houseId);
      if (hasLocationConsent && !(await hasLocationConsent(user.id))) throw forbidden('ต้องยินยอมให้ใช้ตำแหน่งก่อน (ตั้งได้ที่หน้าบัญชี > ความเป็นส่วนตัว)');
      const g = await geofences.get(houseId);
      if (!g) throw invalid('บ้านนี้ยังไม่ได้ตั้งพื้นที่ Geofence');
      const la = Number(lat); const ln = Number(lng);
      if (!validLatLng(la, ln)) throw invalid('พิกัดไม่ถูกต้อง');
      const dist = distanceM(g, { lat: la, lng: ln });
      const before = await presence.get(user.id, houseId);
      // กันสถานะกระพริบตอนอยู่ขอบพื้นที่: ออกเมื่อเกินรัศมี 120% กลับเมื่อเข้าภายในรัศมี
      const state = before?.state === 'home' ? (dist > g.radius_m * 1.2 ? 'away' : 'home') : (dist <= g.radius_m ? 'home' : 'away');
      await presence.set(user.id, houseId, state, dist);
      let modeChanged = false;
      if (before?.state !== state) {
        const me = await users.findById(user.id);
        if (before) await events.record(houseId, { type: state === 'home' ? 'geofence_enter' : 'geofence_leave', data: { member: me.name, distance: dist } }, { excludeUserId: user.id });
        if (g.auto_arm) {
          const home = await presence.countHome(houseId);
          const h = await projects.houseInfo(houseId);
          if (home === 0 && h.security_mode === 'home') modeChanged = await changeMode(houseId, 'away', 'ทุกคนออกจากบ้าน', null);
          if (home > 0 && h.security_mode === 'away') modeChanged = await changeMode(houseId, 'home', `${me.name} กลับถึงบ้าน`, null);
        }
      }
      return { state, distance: dist, changed: before?.state !== state, modeChanged };
    },
    async setMode(user, houseId, mode) {
      await access.requireResident(user, houseId);
      if (!MODES.includes(mode)) throw invalid('bad mode');
      const me = await users.findById(user.id);
      await changeMode(houseId, mode, `ตั้งค่าโดย ${me.name}`, user.id);
      await audit.log(user.id, `house.mode.${mode}`, houseId);
      return { mode };
    },
  };
}
