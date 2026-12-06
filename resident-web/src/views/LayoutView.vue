<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';
import { useDisplay } from 'vuetify';
import { useHouseStore } from '@/stores/house';
import { useDevicesStore } from '@/stores/devices';
import { layoutApi, type HouseLayout, type LayoutDevice, type LayoutRoom } from '@/services/features.service';
import DollhouseScene from '@/components/dollhouse/DollhouseScene.vue';
import { FURNITURE, FURNITURE_KINDS, furnishRoom, isOpening, sizeOf, type FurnitureItem, type FurnitureKind } from '@/components/dollhouse/furniture';
import { deviceIcon, roomIcon } from '@/utils/format';
import { kindInfo } from '@/utils/deviceTypes';
import type { Device, Room, RoomKind } from '@/types';

/**
 * จัดบ้านของฉัน — ผัง 2D (ลาก ย้าย ยืด-หด) คู่กับภาพบ้าน 3D
 * เจ้าของบ้านแก้ได้ · สมาชิกดูได้อย่างเดียว · หลังบ้านตรวจซ้ำ (ไม่เกินขอบบ้าน ห้องไม่ซ้อนกัน)
 */
const house = useHouseStore();
const devStore = useDevicesStore();
const { mdAndUp } = useDisplay();

interface Draft { footprint: { w: number; d: number }; floors: number; rooms: LayoutRoom[]; furniture: FurnitureItem[]; devices: LayoutDevice[] }
const draft = reactive<Draft>({ footprint: { w: 10, d: 8 }, floors: 1, rooms: [], furniture: [], devices: [] });
const info = ref<HouseLayout | null>(null);
const loading = ref(false);
const saving = ref(false);
const error = ref('');
const floor = ref(1);
const view = ref<'plan' | '3d'>('plan');
const editable = computed(() => !!info.value?.editable);

const ROOM_KINDS: [RoomKind, string][] = [['living', 'ห้องนั่งเล่น'], ['dining', 'ห้องรับประทานอาหาร'], ['kitchen', 'ห้องครัว'], ['bedroom', 'ห้องนอน'],
  ['bathroom', 'ห้องน้ำ'], ['hall', 'โถง/บันได'], ['work', 'ห้องทำงาน'], ['garage', 'ที่จอดรถ'], ['other', 'อื่นๆ']];
const KIND_FILL: Record<string, string> = { living: '#ffa45c', dining: '#ffd2a6', kitchen: '#ffb36b', bedroom: '#c9b6a6', bathroom: '#8dd8e8', hall: '#d6d0ca', work: '#9be8b0', garage: '#9aa0b8', other: '#e4ded8' };
const COLORS = ['#ffa45c', '#ff6b35', '#8dd8e8', '#ffb36b', '#ff8fa3', '#9be8b0', '#eceaf5', '#8b6a52', '#2a2a2e'];

// ---------- ย้อนกลับ / ทำซ้ำ
const past: string[] = [];
const future: string[] = [];
const dirty = ref(false);
const snap = () => JSON.stringify(draft);
function commit(before: string) {
  if (before === snap()) return;
  past.push(before); if (past.length > 60) past.shift();
  future.length = 0;
  dirty.value = true;
  bump();
}
function restore(s: string) { Object.assign(draft, JSON.parse(s)); bump(); }
function undo() { const s = past.pop(); if (!s) return; future.push(snap()); restore(s); dirty.value = true; }
function redo() { const s = future.pop(); if (!s) return; past.push(snap()); restore(s); dirty.value = true; }
const canUndo = ref(false); const canRedo = ref(false);
// ภาพ 3D อัปเดตเมื่อปล่อยนิ้ว (ไม่วาดใหม่ระหว่างลาก)
const preview = ref<Draft>(JSON.parse(snap()));
function bump() { preview.value = JSON.parse(snap()); canUndo.value = past.length > 0; canRedo.value = future.length > 0; }

async function load() {
  if (!house.currentId) return;
  loading.value = true; error.value = '';
  try {
    const l = await layoutApi.get(house.currentId);
    info.value = l;
    Object.assign(draft, {
      footprint: { ...l.footprint }, floors: l.floors, rooms: l.rooms.map((r) => ({ ...r })),
      furniture: l.furniture ? l.furniture.map((f) => ({ ...f })) : l.rooms.flatMap((r) => furnishRoom(r)),
      devices: l.devices.map((d) => ({ ...d })),
    });
    past.length = 0; future.length = 0; dirty.value = false; sel.value = null;
    if (floor.value > draft.floors) floor.value = 1;
    bump();
  } catch (e) { error.value = (e as Error).message; } finally { loading.value = false; }
}
watch(() => house.currentId, load);
onMounted(load);
onBeforeRouteLeave(() => (dirty.value ? window.confirm('ยังไม่ได้บันทึกผังบ้าน ออกจากหน้านี้เลยไหม?') : true));

// ---------- การเลือก
type Sel = { t: 'room'; id: string } | { t: 'furn'; i: number } | { t: 'dev'; id: string } | null;
const sel = ref<Sel>(null);
const selRoom = computed(() => (sel.value?.t === 'room' ? draft.rooms.find((r) => r.id === (sel.value as { id: string }).id) || null : null));
const selFurn = computed(() => (sel.value?.t === 'furn' ? draft.furniture[sel.value.i] || null : null));
const selDev = computed(() => (sel.value?.t === 'dev' ? draft.devices.find((d) => d.id === (sel.value as { id: string }).id) || null : null));
const floorRooms = computed(() => draft.rooms.filter((r) => r.floor === floor.value));
const otherRooms = computed(() => draft.rooms.filter((r) => r.floor !== floor.value));
const floorFurn = computed(() => draft.furniture.map((f, i) => ({ f, i })).filter(({ f }) => f.floor === floor.value));
const devFloor = (d: LayoutDevice) => draft.rooms.find((r) => r.id === d.room_id)?.floor || 1;
const floorDevs = computed(() => draft.devices.filter((d) => devFloor(d) === floor.value));

// ---------- เรขาคณิต
const r2 = (n: number) => Math.round(n * 100) / 100;
const snapTo = (v: number, s: number) => Math.round(v / s) * s;
const overlaps = (a: LayoutRoom, b: LayoutRoom) => a.id !== b.id && a.floor === b.floor
  && Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.05 && Math.min(a.z + a.d, b.z + b.d) - Math.max(a.z, b.z) > 0.05;
const roomBad = (r: LayoutRoom) => r.x < -0.01 || r.z < -0.01 || r.x + r.w > draft.footprint.w + 0.01 || r.z + r.d > draft.footprint.d + 0.01
  || draft.rooms.some((o) => overlaps(r, o));
const roomAt = (fl: number, x: number, z: number) => draft.rooms.find((r) => r.floor === fl && x >= r.x && x <= r.x + r.w && z >= r.z && z <= r.z + r.d);

// ---------- ลากบนผัง (เมตร)
const svg = ref<SVGSVGElement | null>(null);
const M = 1.2; // ขอบรอบบ้านบนผัง
const viewBox = computed(() => `${-M} ${-M} ${draft.footprint.w + M * 2} ${draft.footprint.d + M * 2}`);
function toMeters(ev: PointerEvent) {
  const s = svg.value!; const pt = s.createSVGPoint();
  pt.x = ev.clientX; pt.y = ev.clientY;
  const p = pt.matrixTransform(s.getScreenCTM()!.inverse());
  return { x: p.x, z: p.y };
}
type Drag = { kind: 'move-room' | 'resize' | 'furn' | 'dev'; id?: string; i?: number; corner?: string; sx: number; sz: number; orig: Record<string, number>; before: string; moved: boolean };
let drag: Drag | null = null;
const invalid = ref('');
function start(ev: PointerEvent, d: Omit<Drag, 'sx' | 'sz' | 'before' | 'moved'>) {
  ev.stopPropagation();
  if (!editable.value) { // ดูอย่างเดียว: แตะเพื่อดูรายละเอียด
    sel.value = d.kind === 'furn' ? { t: 'furn', i: d.i! } : d.kind === 'dev' ? { t: 'dev', id: d.id! } : d.kind === 'move-room' ? { t: 'room', id: d.id! } : sel.value;
    return;
  }
  (ev.target as Element).setPointerCapture?.(ev.pointerId);
  const p = toMeters(ev);
  drag = { ...d, sx: p.x, sz: p.z, before: snap(), moved: false };
}
function onMove(ev: PointerEvent) {
  if (!drag) return;
  const p = toMeters(ev);
  const dx = p.x - drag.sx; const dz = p.z - drag.sz;
  if (Math.abs(dx) + Math.abs(dz) > 0.05) drag.moved = true;
  const o = drag.orig;
  if (drag.kind === 'move-room' || drag.kind === 'resize') {
    const r = draft.rooms.find((x) => x.id === drag!.id); if (!r) return;
    if (drag.kind === 'move-room') {
      r.x = r2(Math.min(Math.max(snapTo(o.x + dx, 0.25), 0), draft.footprint.w - r.w));
      r.z = r2(Math.min(Math.max(snapTo(o.z + dz, 0.25), 0), draft.footprint.d - r.d));
    } else {
      const c = drag.corner || 'se';
      let x1 = o.x; let z1 = o.z; let x2 = o.x + o.w; let z2 = o.z + o.d;
      if (c.includes('w')) x1 = Math.min(Math.max(snapTo(o.x + dx, 0.25), 0), x2 - 1.2);
      if (c.includes('e')) x2 = Math.max(Math.min(snapTo(o.x + o.w + dx, 0.25), draft.footprint.w), x1 + 1.2);
      if (c.includes('n')) z1 = Math.min(Math.max(snapTo(o.z + dz, 0.25), 0), z2 - 1.2);
      if (c.includes('s')) z2 = Math.max(Math.min(snapTo(o.z + o.d + dz, 0.25), draft.footprint.d), z1 + 1.2);
      Object.assign(r, { x: r2(x1), z: r2(z1), w: r2(x2 - x1), d: r2(z2 - z1) });
    }
    invalid.value = roomBad(r) ? r.id : '';
  } else if (drag.kind === 'furn') {
    const f = draft.furniture[drag.i!]; const s = sizeOf(f.kind, f.rot);
    if (isOpening(f.kind)) { snapToWall(f, o.x + dx, o.z + dz); return; }
    const out = f.kind === 'car' || f.kind === 'plant' ? 6 : 0;
    f.x = r2(Math.min(Math.max(snapTo(o.x + dx, 0.05), s.w / 2 - out), draft.footprint.w - s.w / 2 + out));
    f.z = r2(Math.min(Math.max(snapTo(o.z + dz, 0.05), s.d / 2 - out), draft.footprint.d - s.d / 2 + out));
  } else if (drag.kind === 'dev') {
    const d = draft.devices.find((x) => x.id === drag!.id); if (!d) return;
    d.x = r2(Math.min(Math.max(snapTo(o.x + dx, 0.05), -1), draft.footprint.w + 1));
    d.z = r2(Math.min(Math.max(snapTo(o.z + dz, 0.05), -1), draft.footprint.d + 1));
  }
}
function onUp() {
  if (!drag) return;
  const d = drag; drag = null;
  if (!d.moved) { // แตะเฉยๆ = เลือก
    sel.value = d.kind === 'furn' ? { t: 'furn', i: d.i! } : d.kind === 'dev' ? { t: 'dev', id: d.id! } : { t: 'room', id: d.id! };
    restore(d.before);
    return;
  }
  if (invalid.value) { restore(d.before); toast('ห้องซ้อนกันหรือเกินขอบบ้าน — ย้อนกลับตำแหน่งเดิม', 'warning'); invalid.value = ''; return; }
  if (d.kind === 'dev') { // อุปกรณ์อยู่ห้องไหน (ชั้นเดียวกัน) — นอกห้อง = รอบบ้าน
    const dv = draft.devices.find((x) => x.id === d.id)!;
    dv.room_id = roomAt(floor.value, dv.x, dv.z)?.id || null;
  }
  commit(d.before);
}
function toast(text: string, color = 'success') { devStore.toast = { text, color, at: Date.now() }; }

// ---------- ห้อง
function addRoom(kind: RoomKind = 'bedroom') {
  const before = snap();
  const label = ROOM_KINDS.find(([k]) => k === kind)?.[1] || 'ห้องใหม่';
  for (const [w, d] of [[3.5, 3.5], [3, 3], [2.5, 2.5], [2, 2], [1.5, 1.5]]) {
    for (let z = 0; z + d <= draft.footprint.d; z += 0.5) for (let x = 0; x + w <= draft.footprint.w; x += 0.5) {
      const r: LayoutRoom = { id: `new-${Date.now()}`, name: label, kind, floor: floor.value, x, z, w, d };
      if (!roomBad(r)) {
        draft.rooms.push(r);
        draft.furniture.push(...furnishRoom(r));
        sel.value = { t: 'room', id: r.id };
        commit(before);
        return;
      }
    }
  }
  toast('ไม่มีที่ว่างพอในชั้นนี้ — ย่อห้องอื่นหรือขยายขนาดบ้านก่อน', 'warning');
}
function removeRoom(r: LayoutRoom) {
  const before = snap();
  const inside = (x: number, z: number) => x >= r.x && x <= r.x + r.w && z >= r.z && z <= r.z + r.d;
  draft.furniture = draft.furniture.filter((f) => !(f.floor === r.floor && inside(f.x, f.z)));
  draft.devices.forEach((d) => { if (d.room_id === r.id) d.room_id = null; });
  draft.rooms = draft.rooms.filter((x) => x.id !== r.id);
  sel.value = null; commit(before);
}
function furnish(r: LayoutRoom) {
  const before = snap();
  const inside = (x: number, z: number) => x >= r.x && x <= r.x + r.w && z >= r.z && z <= r.z + r.d;
  draft.furniture = [...draft.furniture.filter((f) => !(f.floor === r.floor && inside(f.x, f.z))), ...furnishRoom(r)];
  commit(before);
}
// แก้ค่าในแผงด้านข้าง (บันทึกเป็นขั้นย้อนกลับได้)
let editBefore = '';
const beginEdit = () => { editBefore = snap(); };
function endEdit() {
  const r = selRoom.value;
  if (r && roomBad(r)) { restore(editBefore); toast('ขนาดนี้ซ้อนห้องอื่นหรือเกินขอบบ้าน', 'warning'); return; }
  commit(editBefore);
}

// ---------- เฟอร์นิเจอร์
const palette = ref(false);
const catalog = computed(() => {
  const m = new Map<string, FurnitureKind[]>();
  for (const k of FURNITURE_KINDS) m.set(FURNITURE[k].cat, [...(m.get(FURNITURE[k].cat) || []), k]);
  return [...m.entries()];
});
/** ประตู/หน้าต่าง: ดูดเข้าแนวผนังที่ใกล้ที่สุด (ขอบห้องในชั้นนั้น) แล้วหมุนตามแนวผนังให้เอง */
function snapToWall(f: FurnitureItem, x: number, z: number) {
  const half = FURNITURE[f.kind].w / 2;
  let best: { d: number; x: number; z: number; rot: number } | null = null;
  for (const r of draft.rooms.filter((q) => q.floor === f.floor)) {
    const lines = [
      { h: true, at: r.z, a: r.x, b: r.x + r.w }, { h: true, at: r.z + r.d, a: r.x, b: r.x + r.w },
      { h: false, at: r.x, a: r.z, b: r.z + r.d }, { h: false, at: r.x + r.w, a: r.z, b: r.z + r.d },
    ];
    for (const l of lines) {
      if (l.b - l.a < half * 2 + 0.1) continue; // ผนังสั้นกว่าบาน
      const along = Math.min(Math.max(l.h ? x : z, l.a + half + 0.05), l.b - half - 0.05);
      const dist = Math.hypot((l.h ? along : l.at) - x, (l.h ? l.at : along) - z);
      if (!best || dist < best.d) best = { d: dist, x: l.h ? along : l.at, z: l.h ? l.at : along, rot: l.h ? 0 : 90 };
    }
  }
  if (!best) return;
  f.x = r2(snapTo(best.x, 0.05)); f.z = r2(snapTo(best.z, 0.05)); f.rot = best.rot;
}
function addFurniture(kind: FurnitureKind) {
  const before = snap();
  const room = selRoom.value?.floor === floor.value ? selRoom.value : floorRooms.value[0];
  const s = sizeOf(kind, 0);
  const cx = room ? room.x + room.w / 2 : draft.footprint.w / 2;
  const cz = room ? room.z + room.d / 2 : draft.footprint.d / 2;
  draft.furniture.push({ kind, floor: floor.value, x: r2(Math.min(Math.max(cx, s.w / 2), draft.footprint.w - s.w / 2)), z: r2(Math.min(Math.max(cz, s.d / 2), draft.footprint.d - s.d / 2)), rot: 0 });
  if (isOpening(kind)) snapToWall(draft.furniture[draft.furniture.length - 1], cx, room ? room.z : 0);
  sel.value = { t: 'furn', i: draft.furniture.length - 1 };
  palette.value = false;
  commit(before);
}
function rotate(f: FurnitureItem) {
  if (isOpening(f.kind)) return; // หมุนตามผนังให้เอง
  const before = snap();
  f.rot = (f.rot + 90) % 360;
  const s = sizeOf(f.kind, f.rot);
  f.x = r2(Math.min(Math.max(f.x, s.w / 2), draft.footprint.w - s.w / 2));
  f.z = r2(Math.min(Math.max(f.z, s.d / 2), draft.footprint.d - s.d / 2));
  commit(before);
}
function recolor(f: FurnitureItem, c: string) { const before = snap(); f.color = c; commit(before); }
function duplicate(f: FurnitureItem) {
  const before = snap();
  draft.furniture.push({ ...f, id: undefined, x: r2(Math.min(f.x + 0.4, draft.footprint.w - 0.3)), z: r2(Math.min(f.z + 0.4, draft.footprint.d - 0.3)) });
  sel.value = { t: 'furn', i: draft.furniture.length - 1 };
  commit(before);
}
function removeFurn(i: number) { const before = snap(); draft.furniture.splice(i, 1); sel.value = null; commit(before); }

// ---------- อุปกรณ์: ย้ายชั้น
function moveDeviceFloor(d: LayoutDevice, f: number) {
  const before = snap();
  const room = roomAt(f, d.x, d.z) || draft.rooms.find((r) => r.floor === f);
  if (room && !roomAt(f, d.x, d.z)) { d.x = r2(room.x + room.w / 2); d.z = r2(room.z + room.d / 2); }
  d.room_id = room?.id || null;
  floor.value = f;
  commit(before);
}

// ---------- ขนาดบ้าน / ชั้น
const sizeDlg = ref(false);
const sizeForm = reactive({ w: 10, d: 8, floors: 1 });
function openSize() { Object.assign(sizeForm, { w: draft.footprint.w, d: draft.footprint.d, floors: draft.floors }); sizeDlg.value = true; }
function applySize() {
  const w = r2(Number(sizeForm.w)); const d = r2(Number(sizeForm.d)); const fl = Number(sizeForm.floors);
  if (!(w >= 4 && w <= 40 && d >= 4 && d <= 40)) { toast('ขนาดบ้าน 4–40 เมตร', 'warning'); return; }
  const tooBig = draft.rooms.some((r) => r.x + r.w > w + 0.01 || r.z + r.d > d + 0.01);
  if (tooBig) { toast('มีห้องเกินขนาดใหม่ — ย่อ/ย้ายห้องก่อน', 'warning'); return; }
  const lost = draft.rooms.filter((r) => r.floor > fl);
  if (lost.length && !window.confirm(`ห้องบนชั้นที่ลบ ${lost.length} ห้องจะหายไป ยืนยันไหม?`)) return;
  const before = snap();
  draft.footprint = { w, d }; draft.floors = fl;
  for (const r of lost) removeRoomSilent(r);
  draft.furniture = draft.furniture.filter((f) => f.floor <= fl);
  if (floor.value > fl) floor.value = fl;
  sizeDlg.value = false; commit(before);
}
function removeRoomSilent(r: LayoutRoom) {
  draft.devices.forEach((x) => { if (x.room_id === r.id) x.room_id = null; });
  draft.rooms = draft.rooms.filter((x) => x.id !== r.id);
}

// ---------- แบบบ้านสำเร็จรูป
const tplDlg = ref(false);
async function useTemplate(key: string) {
  try {
    const t = await layoutApi.template(house.currentId, key);
    const before = snap();
    Object.assign(draft, { footprint: t.footprint, floors: t.floors, rooms: t.rooms, furniture: t.furniture });
    // อุปกรณ์: ไปอยู่ห้องประเภทเดียวกันในแบบใหม่ (ถ้ามี) ไม่งั้นห้องแรกของชั้น 1 · กล้องอยู่รอบบ้านเหมือนเดิม
    const oldRooms = new Map((info.value?.rooms || []).map((r) => [r.id, r]));
    for (const dv of draft.devices) {
      if (dv.camera) { dv.room_id = null; dv.x = r2(Math.min(Math.max(dv.x, -0.2), t.footprint.w + 0.2)); dv.z = r2(Math.min(Math.max(dv.z, -0.2), t.footprint.d + 0.2)); continue; }
      const old = oldRooms.get(dv.room_id || '');
      const target = t.rooms.find((r) => r.kind === old?.kind) || t.rooms[0];
      dv.room_id = target.id;
      dv.x = r2(target.x + target.w * (0.3 + Math.random() * 0.4)); dv.z = r2(target.z + target.d * (0.3 + Math.random() * 0.4));
    }
    floor.value = 1; sel.value = null; tplDlg.value = false;
    commit(before);
    toast('ใช้แบบบ้านแล้ว — ปรับต่อได้ แล้วกดบันทึก');
  } catch (e) { toast((e as Error).message, 'error'); }
}

// ---------- บันทึก
async function save() {
  saving.value = true; error.value = '';
  try {
    for (const dv of draft.devices) if (!dv.camera) dv.room_id = roomAt(devFloor(dv), dv.x, dv.z)?.id || dv.room_id;
    await layoutApi.save(house.currentId, {
      footprint: draft.footprint, floors: draft.floors, rooms: draft.rooms, furniture: draft.furniture,
      devices: draft.devices.map((d) => ({ id: d.id, x: d.x, z: d.z, room_id: d.room_id })),
    });
    dirty.value = false;
    toast('บันทึกผังบ้านแล้ว');
    await load();
    await house.loadDashboard();
  } catch (e) { error.value = (e as Error).message; toast(error.value, 'error'); } finally { saving.value = false; }
}

// ---------- ข้อมูลสำหรับภาพ 3D
const preRooms = computed<Room[]>(() => preview.value.rooms.map((r, i) => ({
  ...r, house_id: house.currentId, sort: i, source: 'manual', devices: 0, active: 0, offline: 0, watts: 0, temperature: null, humidity: null, lights_on: 0,
} as unknown as Room)));
const preDevices = computed<Device[]>(() => preview.value.devices.map((d) => {
  const real = house.devices.find((x) => x.id === d.id);
  return { ...(real || { state: {}, online: true, active: false, simulated: true, watts: 0, integration: 'simulated', camera_id: null, reported_at: '' }), id: d.id, kind: d.kind, name: d.name, room_id: d.room_id, position: { x: d.x, y: d.y, z: d.z } } as Device;
}));
const preFootprint = computed(() => ({ ...preview.value.footprint, floors: preview.value.floors }));
const devColor = new Proxy({} as Record<string, string>, { get: (_t, k: string) => kindInfo(k).color });
const legendKinds = computed(() => [...new Set(draft.devices.map((d) => d.kind))]);
</script>

<template>
  <div class="wrap">
    <div class="top">
      <div>
        <h1 class="h">จัดบ้านของฉัน</h1>
        <div class="muted text-body-2">{{ editable ? 'ลากห้องเพื่อย้าย · ลากมุมเพื่อยืด-หด · แตะเพื่อแก้ไข' : 'ดูผังบ้าน (เจ้าของบ้านเป็นผู้จัด)' }}</div>
      </div>
      <div v-if="editable" class="actions">
        <v-btn icon="mdi-undo" variant="text" :disabled="!canUndo" aria-label="ย้อนกลับ" @click="undo" />
        <v-btn icon="mdi-redo" variant="text" :disabled="!canRedo" aria-label="ทำซ้ำ" @click="redo" />
        <v-btn color="primary" :loading="saving" :disabled="!dirty" prepend-icon="mdi-content-save-outline" @click="save">บันทึก</v-btn>
      </div>
    </div>

    <div v-if="editable" class="tools">
      <v-btn variant="tonal" prepend-icon="mdi-home-city-outline" @click="tplDlg = true">แบบบ้าน</v-btn>
      <v-menu>
        <template #activator="{ props: p }"><v-btn v-bind="p" variant="tonal" prepend-icon="mdi-plus-box-outline">เพิ่มห้อง</v-btn></template>
        <v-list density="compact" class="glass-menu">
          <v-list-item v-for="[k, l] in ROOM_KINDS" :key="k" :prepend-icon="roomIcon[k]" :title="l" @click="addRoom(k)" />
        </v-list>
      </v-menu>
      <v-btn variant="tonal" prepend-icon="mdi-sofa-outline" @click="palette = true">เฟอร์นิเจอร์</v-btn>
      <v-btn variant="tonal" prepend-icon="mdi-ruler-square" @click="openSize">ขนาดบ้าน {{ draft.footprint.w }}×{{ draft.footprint.d }} ม.</v-btn>
    </div>

    <div class="floors">
      <button v-for="f in draft.floors" :key="f" class="fl" :class="{ on: floor === f }" @click="floor = f; sel = null">ชั้น {{ f }}</button>
      <v-spacer />
      <v-btn-toggle v-if="!mdAndUp" v-model="view" mandatory density="compact" divided color="secondary">
        <v-btn value="plan" prepend-icon="mdi-floor-plan">ผัง</v-btn><v-btn value="3d" prepend-icon="mdi-cube-outline">3D</v-btn>
      </v-btn-toggle>
    </div>

    <div v-if="loading" class="glass text-center py-10"><v-progress-circular indeterminate color="secondary" /></div>
    <div v-else class="stage" :class="{ split: mdAndUp }">
      <!-- ผัง 2D -->
      <div v-show="mdAndUp || view === 'plan'" class="glass plan-card">
        <svg ref="svg" class="plan" :viewBox="viewBox" preserveAspectRatio="xMidYMid meet" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" @pointerdown="sel = null">
          <defs>
            <pattern id="grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" fill="none" stroke="rgba(var(--brand2-rgb),.18)" stroke-width="0.02" /></pattern>
          </defs>
          <rect :x="-M" :y="-M" :width="draft.footprint.w + M * 2" :height="draft.footprint.d + M * 2" fill="url(#grid)" />
          <rect x="0" y="0" :width="draft.footprint.w" :height="draft.footprint.d" class="house" />
          <text :x="draft.footprint.w / 2" :y="draft.footprint.d + 0.75" class="front">หน้าบ้าน ↓</text>
          <!-- ห้องชั้นอื่น (จางๆ ไว้เทียบตำแหน่ง) -->
          <rect v-for="r in otherRooms" :key="'o' + r.id" :x="r.x" :y="r.z" :width="r.w" :height="r.d" class="ghost" />
          <!-- ห้อง -->
          <g v-for="r in floorRooms" :key="r.id" :class="{ sel: sel?.t === 'room' && sel.id === r.id, bad: invalid === r.id }">
            <rect :x="r.x" :y="r.z" :width="r.w" :height="r.d" class="room" :style="{ fill: KIND_FILL[r.kind] }"
              @pointerdown="start($event, { kind: 'move-room', id: r.id, orig: { x: r.x, z: r.z } })" />
          </g>
          <!-- เฟอร์นิเจอร์ -->
          <g v-for="{ f, i } in floorFurn" :key="'f' + i" :transform="`translate(${f.x} ${f.z}) rotate(${f.rot})`" class="furn" :class="{ sel: sel?.t === 'furn' && sel.i === i }"
            @pointerdown="start($event, { kind: 'furn', i, orig: { x: f.x, z: f.z } })">
            <rect :x="-FURNITURE[f.kind].w / 2" :y="-FURNITURE[f.kind].d / 2" :width="FURNITURE[f.kind].w" :height="FURNITURE[f.kind].d" rx="0.06"
              :style="{ fill: f.color || '#' + FURNITURE[f.kind].color.toString(16).padStart(6, '0') }" />
            <line v-if="f.kind !== 'rug' && f.kind !== 'plant'" :x1="-FURNITURE[f.kind].w / 2 + 0.05" :x2="FURNITURE[f.kind].w / 2 - 0.05" :y1="FURNITURE[f.kind].d / 2 - 0.06" :y2="FURNITURE[f.kind].d / 2 - 0.06" class="front-line" />
          </g>
          <!-- อุปกรณ์ -->
          <g v-for="d in floorDevs" :key="'d' + d.id" class="dev" :class="{ sel: sel?.t === 'dev' && sel.id === d.id }"
            @pointerdown="start($event, { kind: 'dev', id: d.id, orig: { x: d.x, z: d.z } })">
            <circle :cx="d.x" :cy="d.z" r="0.16" :style="{ fill: devColor[d.kind] || '#fff' }" />
          </g>
          <!-- ชื่อห้องอยู่บนสุด (ไม่ถูกเฟอร์นิเจอร์บัง) -->
          <g v-for="r in floorRooms" :key="'t' + r.id" class="labels">
            <text :x="r.x + r.w / 2" :y="r.z + r.d / 2 - 0.08" class="rname">{{ r.name }}</text>
            <text :x="r.x + r.w / 2" :y="r.z + r.d / 2 + 0.34" class="rsize">{{ r.w }}×{{ r.d }} ม.</text>
          </g>
          <!-- จุดยืด-หดของห้องที่เลือก -->
          <template v-if="editable && selRoom && selRoom.floor === floor">
            <circle v-for="c in ['nw', 'ne', 'sw', 'se']" :key="c" class="handle" r="0.2"
              :cx="c.includes('w') ? selRoom.x : selRoom.x + selRoom.w" :cy="c.includes('n') ? selRoom.z : selRoom.z + selRoom.d"
              @pointerdown="start($event, { kind: 'resize', id: selRoom.id, corner: c, orig: { x: selRoom.x, z: selRoom.z, w: selRoom.w, d: selRoom.d } })" />
          </template>
        </svg>
        <div class="legend muted">
          <span v-for="k in legendKinds" :key="k" :title="kindInfo(k).label"><i :style="{ background: devColor[k] }" /><v-icon size="14">{{ deviceIcon[k as keyof typeof deviceIcon] }}</v-icon></span>
          <span>ตาราง 1 ช่อง = 1 เมตร</span>
        </div>
      </div>

      <!-- ภาพ 3D -->
      <div v-show="mdAndUp || view === '3d'" class="glass three">
        <DollhouseScene :rooms="preRooms" :devices="preDevices" :footprint="preFootprint" :furniture="preview.furniture" :floor="floor" :roof="false"
          :selected-room-id="selRoom?.id || ''" selected-device-id="" :show-markers="false" @select-room="(id) => { if (id) sel = { t: 'room', id } }" />
      </div>
    </div>

    <!-- แผงแก้ไขสิ่งที่เลือก -->
    <div v-if="sel" class="glass panel">
      <template v-if="selRoom">
        <div class="ph"><v-icon>{{ roomIcon[selRoom.kind] }}</v-icon> ห้อง</div>
        <div class="grid2">
          <v-text-field v-model="selRoom.name" label="ชื่อห้อง" :disabled="!editable" hide-details density="compact" maxlength="40" @focus="beginEdit" @blur="endEdit" />
          <v-select v-model="selRoom.kind" :items="ROOM_KINDS.map(([v, t]) => ({ value: v, title: t }))" label="ประเภท" :disabled="!editable" hide-details density="compact" @update:menu="(o: boolean) => (o ? beginEdit() : endEdit())" />
          <v-text-field v-model.number="selRoom.w" type="number" step="0.25" min="1.2" label="กว้าง (ม.)" :disabled="!editable" hide-details density="compact" @focus="beginEdit" @blur="endEdit" />
          <v-text-field v-model.number="selRoom.d" type="number" step="0.25" min="1.2" label="ลึก (ม.)" :disabled="!editable" hide-details density="compact" @focus="beginEdit" @blur="endEdit" />
        </div>
        <div v-if="editable" class="pa">
          <v-btn variant="tonal" size="small" prepend-icon="mdi-sofa-single-outline" @click="furnish(selRoom)">จัดเฟอร์นิเจอร์ให้อัตโนมัติ</v-btn>
          <v-btn variant="text" size="small" color="error" prepend-icon="mdi-delete-outline" @click="removeRoom(selRoom)">ลบห้อง</v-btn>
        </div>
      </template>
      <template v-else-if="selFurn && sel?.t === 'furn'">
        <div class="ph">{{ FURNITURE[selFurn.kind].name }} <span class="muted text-caption">{{ sizeOf(selFurn.kind, selFurn.rot).w }}×{{ sizeOf(selFurn.kind, selFurn.rot).d }} ม.</span></div>
        <div v-if="editable" class="pa">
          <v-btn variant="tonal" size="small" prepend-icon="mdi-rotate-right" :disabled="isOpening(selFurn.kind)" @click="rotate(selFurn)">หมุน 90°</v-btn>
          <v-btn variant="tonal" size="small" prepend-icon="mdi-content-copy" @click="duplicate(selFurn)">ทำซ้ำ</v-btn>
          <v-btn variant="text" size="small" color="error" prepend-icon="mdi-delete-outline" @click="removeFurn(sel.i)">ลบ</v-btn>
        </div>
        <div v-if="editable" class="swatches">
          <button v-for="c in COLORS" :key="c" class="sw" :class="{ on: selFurn.color === c }" :style="{ background: c }" :aria-label="`สี ${c}`" @click="recolor(selFurn, c)" />
        </div>
      </template>
      <template v-else-if="selDev">
        <div class="ph"><v-icon>{{ deviceIcon[selDev.kind as keyof typeof deviceIcon] }}</v-icon> {{ selDev.name }}</div>
        <div class="muted text-body-2 mb-2">อยู่ใน: {{ draft.rooms.find((r) => r.id === selDev!.room_id)?.name || 'รอบบ้าน' }} · ลากจุดบนผังเพื่อย้าย</div>
        <div v-if="editable && !selDev.camera" class="pa">
          <span class="muted text-body-2">ย้ายไปชั้น</span>
          <v-btn v-for="f in draft.floors" :key="f" size="small" :variant="devFloor(selDev) === f ? 'flat' : 'tonal'" :color="devFloor(selDev) === f ? 'secondary' : undefined" @click="moveDeviceFloor(selDev, f)">{{ f }}</v-btn>
        </div>
      </template>
      <v-btn class="close" icon="mdi-close" size="small" variant="text" aria-label="ปิด" @click="sel = null" />
    </div>
    <div v-if="error" class="err">{{ error }}</div>

    <!-- เลือกเฟอร์นิเจอร์ -->
    <v-dialog v-model="palette" max-width="640" scrollable>
      <div class="glass glass-strong dlg">
        <div class="dh">เพิ่มเฟอร์นิเจอร์ <span class="muted text-body-2">ลงชั้น {{ floor }}{{ selRoom ? ` · ${selRoom.name}` : '' }}</span></div>
        <div class="body">
          <div v-for="[cat, kinds] in catalog" :key="cat">
            <div class="lbl">{{ cat }}</div>
            <div class="pal">
              <button v-for="k in kinds" :key="k" class="pi" @click="addFurniture(k)">
                <v-icon size="26">{{ FURNITURE[k].icon }}</v-icon><span>{{ FURNITURE[k].name }}</span><small class="muted">{{ FURNITURE[k].w }}×{{ FURNITURE[k].d }}</small>
              </button>
            </div>
          </div>
        </div>
      </div>
    </v-dialog>

    <!-- แบบบ้าน -->
    <v-dialog v-model="tplDlg" max-width="560">
      <div class="glass glass-strong pa-5">
        <div class="dh pa-0 mb-1">เลือกแบบบ้านเริ่มต้น</div>
        <p class="muted text-body-2">แทนที่ผังที่กำลังแก้ (ยังไม่บันทึกจนกว่าจะกดบันทึก · กดย้อนกลับได้)</p>
        <div class="tpls">
          <button v-for="t in info?.templates || []" :key="t.key" class="tpl" @click="useTemplate(t.key)">
            <v-icon size="30">{{ t.key === 'townhome' ? 'mdi-home-city-outline' : t.key === 'single_storey' ? 'mdi-home-outline' : t.key === 'blank' ? 'mdi-vector-square' : 'mdi-home-modern' }}</v-icon>
            <b>{{ t.name }}</b><span class="muted">{{ t.desc }}</span><small class="muted">{{ t.w }}×{{ t.d }} ม. · {{ t.floors }} ชั้น</small>
          </button>
        </div>
      </div>
    </v-dialog>

    <!-- ขนาดบ้าน -->
    <v-dialog v-model="sizeDlg" max-width="400">
      <div class="glass glass-strong pa-5">
        <div class="dh pa-0 mb-3">ขนาดบ้านและจำนวนชั้น</div>
        <v-text-field v-model.number="sizeForm.w" type="number" step="0.5" min="4" max="40" label="กว้าง (เมตร)" />
        <v-text-field v-model.number="sizeForm.d" type="number" step="0.5" min="4" max="40" label="ลึก (เมตร)" />
        <div class="lbl">จำนวนชั้น</div>
        <v-btn-toggle v-model="sizeForm.floors" mandatory divided color="secondary" class="mb-4">
          <v-btn v-for="n in 4" :key="n" :value="n">{{ n }}</v-btn>
        </v-btn-toggle>
        <div class="d-flex justify-end ga-2"><v-btn variant="text" @click="sizeDlg = false">ยกเลิก</v-btn><v-btn color="primary" @click="applySize">ตกลง</v-btn></div>
      </div>
    </v-dialog>
  </div>
</template>

<style scoped>
.wrap { max-width: 1500px; margin: 0 auto; }
.top { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; flex-wrap: wrap; }
.h { font-size: 24px; margin: 0; }
.actions { display: flex; align-items: center; gap: 2px; }
.tools { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0; }
.floors { display: flex; align-items: center; gap: 6px; margin-bottom: 10px; }
.fl { min-height: 40px; padding: 0 16px; border-radius: 999px; border: 1px solid rgba(var(--brand2-rgb), 0.35); background: transparent; color: inherit; font: inherit; cursor: pointer; }
.fl.on { background: var(--grad); color: #fff; font-weight: 700; border-color: transparent; }
.stage { display: grid; gap: 12px; }
.stage.split { grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); }
.plan-card { padding: 10px; }
.plan { width: 100%; height: min(64vh, 620px); min-height: 300px; touch-action: none; user-select: none; display: block; }
.three { padding: 0; overflow: hidden; height: min(64vh, 620px); min-height: 360px; position: relative; }
.house { fill: rgba(var(--panel-rgb), 0.35); stroke: var(--brand-2); stroke-width: 0.08; }
.front { font-size: 0.35px; fill: rgba(var(--text-rgb), 0.6); text-anchor: middle; }
.ghost { fill: none; stroke: rgba(var(--text-rgb), 0.25); stroke-width: 0.03; stroke-dasharray: 0.15 0.12; pointer-events: none; }
.room { fill-opacity: 0.32; stroke: rgba(var(--text-rgb), 0.55); stroke-width: 0.05; cursor: move; }
.sel .room { fill-opacity: 0.5; stroke: #8dd8e8; stroke-width: 0.09; }
.bad .room { stroke: #ff7a8a; fill: #ff7a8a !important; fill-opacity: 0.35; }
.labels { pointer-events: none; }
.rname, .rsize { text-anchor: middle; paint-order: stroke; stroke: rgba(var(--panel-rgb), 0.85); stroke-width: 0.09px; stroke-linejoin: round; }
.rname { font-size: 0.36px; fill: var(--text); font-weight: 700; }
.rsize { font-size: 0.26px; fill: rgba(var(--text-rgb), 0.8); }
.furn { cursor: grab; }
.furn rect { stroke: rgba(var(--panel-rgb), 0.7); stroke-width: 0.03; fill-opacity: 0.92; }
.furn.sel rect { stroke: #8dd8e8; stroke-width: 0.08; }
.front-line { stroke: rgba(var(--panel-rgb), 0.6); stroke-width: 0.04; pointer-events: none; }
.dev circle { stroke: #141416; stroke-width: 0.06; cursor: grab; }
.dev.sel circle { stroke: #fff; stroke-width: 0.09; }
.handle { fill: #8dd8e8; stroke: #141416; stroke-width: 0.05; cursor: nwse-resize; }
.legend { display: flex; flex-wrap: wrap; gap: 10px; font-size: 12px; padding: 6px 4px 0; align-items: center; }
.legend span { display: inline-flex; align-items: center; gap: 3px; }
.legend i { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
.panel { position: relative; margin-top: 12px; padding: 14px 16px; }
.ph { font-weight: 700; font-size: 16px; display: flex; gap: 8px; align-items: center; margin-bottom: 10px; padding-right: 36px; }
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.pa { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 10px; }
.close { position: absolute; top: 8px; right: 8px; }
.swatches { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
.sw { width: 30px; height: 30px; border-radius: 50%; border: 2px solid rgba(var(--text-rgb), 0.25); cursor: pointer; }
.sw.on { border-color: #fff; box-shadow: 0 0 0 3px rgba(141, 216, 232, 0.6); }
.dlg { display: flex; flex-direction: column; max-height: 86dvh; }
.dh { padding: 16px 18px 6px; font-size: 18px; font-weight: 700; }
.body { overflow-y: auto; padding: 0 18px 16px; }
.lbl { font-size: 13px; color: var(--secondary); font-weight: 600; margin: 12px 0 6px; }
.pal { display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 8px; }
.pi, .tpl { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 10px 6px; border-radius: 14px; border: 1px solid rgba(var(--brand2-rgb), 0.3); background: rgba(var(--panel-rgb), 0.35); color: inherit; font: inherit; font-size: 13px; cursor: pointer; text-align: center; }
.pi:hover, .tpl:hover { background: rgba(var(--brand-rgb), 0.3); }
.tpls { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.tpl { padding: 14px 10px; gap: 4px; }
.err { color: var(--bad-text); margin-top: 8px; }
@media (max-width: 600px) { .grid2 { grid-template-columns: 1fr 1fr; } .tpls { grid-template-columns: 1fr; } }
</style>
