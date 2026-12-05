<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useHouseStore } from '@/stores/house';
import { useAuthStore } from '@/stores/auth';
import { api } from '@/services/features.service';
import { timeAgo } from '@/utils/format';
import ModeSwitch from '@/components/common/ModeSwitch.vue';
import type { Geofence } from '@/types';

// แผนที่ + พื้นที่บ้าน (Geofence): ปักหมุดบ้าน กำหนดรัศมี เปลี่ยนโหมดอัตโนมัติเมื่อทุกคนออก/มีคนกลับ
// ตำแหน่งมือถือส่งเฉพาะเมื่อผู้ใช้กดเอง และต้องยินยอมเรื่องตำแหน่งที่ตั้งก่อน (PDPA)
const house = useHouseStore();
const auth = useAuthStore();
const el = ref<HTMLDivElement | null>(null);
const data = ref<Geofence | null>(null);
const lat = ref(0);
const lng = ref(0);
const radius = ref(150);
const auto = ref(true);
const dirty = ref(false);
const saving = ref(false);
const locating = ref(false);
const msg = ref('');
const error = ref('');
const isOwner = computed(() => house.current?.role === 'owner');
const locConsent = computed(() => !!auth.consent?.purposes?.location?.granted);
let map: L.Map | null = null;
let pin: L.Marker | null = null;
let circle: L.Circle | null = null;
let meDot: L.CircleMarker | null = null;

const homeIcon = L.divIcon({ className: 'home-pin', html: '<div class="hp"><span class="mdi mdi-home"></span></div>', iconSize: [40, 40], iconAnchor: [20, 38] });

function draw(fit = false) {
  if (!map) return;
  const c = L.latLng(lat.value, lng.value);
  if (!pin) {
    pin = L.marker(c, { icon: homeIcon, draggable: isOwner.value }).addTo(map);
    pin.on('dragend', () => { const p = pin!.getLatLng(); lat.value = p.lat; lng.value = p.lng; dirty.value = true; draw(); });
  } else pin.setLatLng(c);
  if (!circle) circle = L.circle(c, { radius: radius.value, color: '#ffb36b', weight: 2, fillColor: '#ffb36b', fillOpacity: 0.15 }).addTo(map);
  else { circle.setLatLng(c); circle.setRadius(radius.value); }
  if (fit) map.fitBounds(circle.getBounds(), { padding: [30, 30], maxZoom: 17 });
}

async function load() {
  if (!house.currentId) return;
  error.value = '';
  try {
    const g = await api.geofence(house.currentId);
    data.value = g;
    const base = g.geofence || g.suggested || { lat: 13.7563, lng: 100.5018 };
    lat.value = base.lat; lng.value = base.lng;
    radius.value = g.geofence?.radius_m || 150;
    auto.value = g.geofence?.auto_arm ?? true;
    dirty.value = false;
    if (house.current) house.current.security_mode = g.mode;
    await nextTick();
    if (!map && el.value) {
      map = L.map(el.value, { zoomControl: true, attributionControl: true }).setView([lat.value, lng.value], 16);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
      map.on('click', (e: L.LeafletMouseEvent) => { if (!isOwner.value) return; lat.value = e.latlng.lat; lng.value = e.latlng.lng; dirty.value = true; draw(); });
    }
    draw(true);
  } catch (e) { error.value = (e as Error).message; }
}
watch(radius, () => draw());

function locate(): Promise<GeolocationPosition> {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) { rej(new Error('อุปกรณ์นี้ไม่รองรับการหาตำแหน่ง')); return; }
    navigator.geolocation.getCurrentPosition(res, () => rej(new Error('เข้าถึงตำแหน่งไม่ได้ — อนุญาตตำแหน่งในเบราว์เซอร์ก่อน')), { enableHighAccuracy: true, timeout: 15000 });
  });
}
async function useHere() {
  locating.value = true; error.value = '';
  try {
    const p = await locate();
    lat.value = p.coords.latitude; lng.value = p.coords.longitude; dirty.value = true; draw(true);
  } catch (e) { error.value = (e as Error).message; } finally { locating.value = false; }
}
async function save() {
  saving.value = true; msg.value = ''; error.value = '';
  try {
    await api.saveGeofence(house.currentId, { lat: lat.value, lng: lng.value, radius_m: radius.value, auto_arm: auto.value });
    dirty.value = false; msg.value = 'บันทึกพื้นที่บ้านแล้ว';
    await load();
  } catch (e) { error.value = (e as Error).message; } finally { saving.value = false; }
}
async function sendMine() {
  locating.value = true; msg.value = ''; error.value = '';
  try {
    const p = await locate();
    const r = await api.reportPresence(house.currentId, p.coords.latitude, p.coords.longitude);
    if (map) {
      const c = L.latLng(p.coords.latitude, p.coords.longitude);
      if (!meDot) meDot = L.circleMarker(c, { radius: 8, color: '#fff', weight: 2, fillColor: '#8dd8e8', fillOpacity: 1 }).addTo(map).bindTooltip('ตำแหน่งของฉัน');
      else meDot.setLatLng(c);
    }
    msg.value = `คุณ${r.state === 'home' ? 'อยู่ในพื้นที่บ้าน' : 'อยู่นอกพื้นที่บ้าน'} (ห่าง ${Math.round(r.distance)} ม.)${r.modeChanged ? ' · เปลี่ยนโหมดบ้านแล้ว' : ''}`;
    await load();
  } catch (e) { error.value = (e as Error).message; } finally { locating.value = false; }
}
watch(() => house.currentId, () => { pin?.remove(); circle?.remove(); pin = null; circle = null; load(); });
onMounted(async () => { if (!auth.consent) await auth.loadConsent().catch(() => {}); load(); });
onBeforeUnmount(() => { map?.remove(); map = null; });
</script>

<template>
  <div class="wrap">
    <h1 class="h">แผนที่และพื้นที่บ้าน</h1>
    <div class="layout">
      <div class="glass mapcard">
        <div class="mh"><span><v-icon color="warning">mdi-map-marker-radius</v-icon> พื้นที่บ้าน</span>
          <span class="muted text-caption">{{ isOwner ? 'แตะแผนที่หรือลากหมุดเพื่อย้ายบ้าน' : 'เจ้าของบ้านเป็นผู้ตั้งพื้นที่' }}</span></div>
        <div ref="el" class="map" role="application" aria-label="แผนที่บ้าน" />
        <div v-if="data && !data.geofence" class="hint"><v-icon size="18">mdi-information</v-icon> ยังไม่ได้บันทึกพื้นที่ — แสดงตำแหน่งโครงการเป็นค่าเริ่มต้น</div>
      </div>

      <div class="side">
        <div class="glass pa-4">
          <div class="st"><v-icon>mdi-tune-variant</v-icon> ตั้งค่า</div>
          <div class="lbl">รัศมี <b>{{ radius }} เมตร</b></div>
          <v-slider v-model="radius" :min="50" :max="1000" :step="10" color="warning" hide-details :disabled="!isOwner" @update:model-value="dirty = true" />
          <div class="row"><span>เปลี่ยนโหมดอัตโนมัติ</span><v-switch v-model="auto" color="warning" inset hide-details density="compact" :disabled="!isOwner" @update:model-value="dirty = true" /></div>
          <div class="muted text-caption mb-3">ทุกคนออกจากพื้นที่ → โหมด "ไม่อยู่บ้าน" · มีคนกลับมา → "อยู่บ้าน"</div>
          <template v-if="isOwner">
            <v-btn block variant="tonal" prepend-icon="mdi-crosshairs-gps" :loading="locating" class="mb-2" @click="useHere">ใช้ตำแหน่งปัจจุบันเป็นบ้าน</v-btn>
            <v-btn block color="warning" :loading="saving" :disabled="!dirty && !!data?.geofence" @click="save">บันทึกพื้นที่</v-btn>
          </template>
        </div>

        <div class="glass pa-4">
          <div class="st"><v-icon>mdi-account-group</v-icon> สถานะสมาชิก</div>
          <div v-if="!data?.presence.length" class="muted text-body-2 mb-2">ยังไม่มีสมาชิกส่งตำแหน่ง</div>
          <div v-for="p in data?.presence || []" :key="p.user_id" class="prow">
            <span class="dot" :class="p.state" />
            <span class="grow">{{ p.name }}</span>
            <span class="muted text-body-2">{{ p.state === 'home' ? 'อยู่บ้าน' : 'ไม่อยู่บ้าน' }} · {{ timeAgo(p.updated_at) }}</span>
          </div>
          <v-btn block variant="tonal" prepend-icon="mdi-map-marker-account" class="mt-2" :loading="locating" :disabled="!data?.geofence || !locConsent" @click="sendMine">ส่งตำแหน่งของฉันตอนนี้</v-btn>
          <div v-if="!locConsent" class="muted text-caption mt-1">ต้องเปิด "ใช้ตำแหน่งที่ตั้งของมือถือ" ที่หน้าโปรไฟล์ › ความเป็นส่วนตัว ก่อน</div>
        </div>

        <div class="glass pa-4">
          <div class="st"><v-icon>mdi-shield-home</v-icon> โหมดตอนนี้</div>
          <ModeSwitch />
        </div>
        <div v-if="msg" class="ok">{{ msg }}</div>
        <div v-if="error" class="err">{{ error }}</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.wrap { max-width: 1280px; margin: 0 auto; }
.h { font-size: 24px; margin: 0 0 10px; }
.layout { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 14px; align-items: start; }
@media (max-width: 960px) { .layout { grid-template-columns: 1fr; } }
.mapcard { padding: 12px; }
.mh { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 2px 4px 10px; font-weight: 700; flex-wrap: wrap; }
.map { height: min(62vh, 560px); min-height: 340px; border-radius: 16px; overflow: hidden; z-index: 0; }
.hint { display: flex; gap: 6px; align-items: center; margin-top: 10px; padding: 10px 12px; border-radius: 12px; background: rgba(141, 216, 232, 0.12); color: var(--info-text); font-size: 14px; }
.side { display: flex; flex-direction: column; gap: 12px; }
.st { font-weight: 700; display: flex; gap: 8px; align-items: center; margin-bottom: 8px; }
.lbl { font-size: 14px; }
.row { display: flex; align-items: center; justify-content: space-between; min-height: 48px; }
.prow { display: flex; align-items: center; gap: 8px; padding: 6px 0; }
.grow { flex: 1; }
.dot { width: 10px; height: 10px; border-radius: 50%; background: #ffb36b; }
.dot.home { background: #7fe0b0; }
.ok { color: var(--ok-text); }
.err { color: var(--bad-text); }
:deep(.home-pin .hp) { width: 40px; height: 40px; border-radius: 50% 50% 50% 0; transform: rotate(-45deg); background: #ff6b3d; display: grid; place-items: center; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4); }
:deep(.home-pin .hp .mdi) { transform: rotate(45deg); color: var(--text); font-size: 20px; }
</style>
