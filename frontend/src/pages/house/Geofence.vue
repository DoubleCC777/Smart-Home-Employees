<script setup>
import { ref, inject, computed, onMounted } from 'vue';
import { get, put, post } from '../../api.js';
import { ago, num, MODE } from '../../lib/format.js';
import { toast } from '../../lib/toast.js';
import MapPicker from '../../components/MapPicker.vue';

const { id, role, house, setMode } = inject('house');
const d = ref(null); const g = ref({ lat: null, lng: null, radius_m: 150, auto_arm: true }); const saving = ref(false); const locating = ref('');
const isOwner = computed(() => role.value === 'owner');
async function load() {
  d.value = await get(`/houses/${id}/geofence`);
  const base = d.value.geofence || d.value.suggested;
  if (base) g.value = { ...g.value, ...base, radius_m: d.value.geofence?.radius_m ?? 150, auto_arm: d.value.geofence?.auto_arm ?? true };
}
async function save() { saving.value = true; try { await put(`/houses/${id}/geofence`, g.value); toast.ok('บันทึกพื้นที่บ้านแล้ว'); await load(); } catch (e) { toast.err(e); } finally { saving.value = false; } }
function here(cb) {
  if (!navigator.geolocation) return toast.err('เบราว์เซอร์ไม่รองรับการระบุตำแหน่ง');
  navigator.geolocation.getCurrentPosition((p) => cb({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) }), (e) => { locating.value = ''; toast.err(e.message || 'ระบุตำแหน่งไม่ได้'); }, { enableHighAccuracy: true, timeout: 10000 });
}
function useMyLocation() { locating.value = 'set'; here((p) => { g.value.lat = p.lat; g.value.lng = p.lng; locating.value = ''; }); }
function report() {
  locating.value = 'report';
  here(async (p) => {
    try { const r = await post(`/houses/${id}/presence`, p); toast.ok(`สถานะ: ${r.state === 'home' ? 'อยู่บ้าน' : 'ไม่อยู่บ้าน'} (ห่าง ${num(r.distance)} ม.)${r.modeChanged ? ' · เปลี่ยนโหมดอัตโนมัติ' : ''}`); await load(); house.value.security_mode = d.value.mode; }
    catch (e) { toast.err(e); } finally { locating.value = ''; }
  });
}
onMounted(load);
</script>

<template>
  <v-row v-if="d">
    <v-col cols="12" lg="8">
      <v-card class="pa-4">
        <div class="section-title px-1"><v-icon icon="mdi-map-marker-radius" color="primary" />พื้นที่บ้าน<v-spacer />
          <span v-if="isOwner" class="text-caption" style="opacity:.65">คลิกบนแผนที่เพื่อปักหมุดบ้าน</span></div>
        <MapPicker :lat="g.lat" :lng="g.lng" :radius="g.radius_m" :editable="isOwner" gmaps :zoom="17" :height="440" @pick="(p) => { g.lat = p.lat; g.lng = p.lng; }" />
        <v-alert v-if="!d.geofence" type="info" variant="tonal" density="compact" class="mt-3">ยังไม่ได้บันทึกพื้นที่ — {{ d.suggested ? 'แสดงตำแหน่งโครงการเป็นค่าเริ่มต้น' : 'ปักหมุดบ้านของคุณ' }}</v-alert>
      </v-card>
    </v-col>
    <v-col cols="12" lg="4">
      <v-card class="pa-5 mb-4">
        <div class="section-title"><v-icon icon="mdi-tune" color="primary" />ตั้งค่า</div>
        <div class="text-body-2">รัศมี <b>{{ g.radius_m }} เมตร</b></div>
        <v-slider v-model="g.radius_m" :min="50" :max="1000" :step="10" color="primary" hide-details :disabled="!isOwner" />
        <v-switch v-model="g.auto_arm" color="primary" hide-details :disabled="!isOwner" label="เปลี่ยนโหมดอัตโนมัติ" />
        <div class="text-caption mb-3" style="opacity:.65">ทุกคนออกจากพื้นที่ → โหมด "ไม่อยู่บ้าน" (แจ้งคน/รถ/สัตว์ทุกครั้ง) · มีคนกลับมา → "อยู่บ้าน"</div>
        <div v-if="isOwner" class="d-flex flex-column ga-2">
          <v-btn variant="tonal" prepend-icon="mdi-crosshairs-gps" :loading="locating === 'set'" @click="useMyLocation">ใช้ตำแหน่งปัจจุบันเป็นบ้าน</v-btn>
          <v-btn color="primary" variant="elevated" :loading="saving" :disabled="g.lat == null" @click="save">บันทึกพื้นที่</v-btn>
        </div>
      </v-card>
      <v-card class="pa-5 mb-4">
        <div class="section-title"><v-icon icon="mdi-account-group" color="info" />สถานะสมาชิก</div>
        <div v-for="p in d.presence" :key="p.user_id" class="d-flex align-center ga-3 py-2">
          <v-avatar size="34" :color="p.state === 'home' ? 'success' : 'grey'" variant="tonal"><v-icon :icon="p.state === 'home' ? 'mdi-home' : 'mdi-walk'" size="18" /></v-avatar>
          <div class="mr-auto"><div class="text-body-2 font-weight-bold">{{ p.name }}</div><div class="text-caption" style="opacity:.6">{{ p.state === 'home' ? 'อยู่บ้าน' : 'ไม่อยู่บ้าน' }} · {{ ago(p.updated_at) }}</div></div>
        </div>
        <div v-if="!d.presence.length" class="text-caption" style="opacity:.6">ยังไม่มีสมาชิกส่งตำแหน่ง</div>
        <v-btn class="mt-3" block variant="tonal" prepend-icon="mdi-map-marker-check" :loading="locating === 'report'" :disabled="!d.geofence" @click="report">ส่งตำแหน่งของฉันตอนนี้</v-btn>
        <div class="text-caption mt-2" style="opacity:.55">แอปมือถือจะส่งตำแหน่งให้อัตโนมัติเมื่อเข้า-ออกพื้นที่ (ปุ่มนี้ใช้ทดสอบบนเว็บ)</div>
      </v-card>
      <v-card class="pa-5">
        <div class="section-title"><v-icon icon="mdi-shield-home" color="secondary" />โหมดตอนนี้</div>
        <div class="d-flex ga-2">
          <v-btn v-for="(m, k) in MODE" :key="k" class="mode-btn" :color="house.security_mode === k ? m[2] : undefined" :variant="house.security_mode === k ? 'tonal' : 'outlined'" :disabled="role === 'guest'" @click="setMode(k)">
            <div class="text-center"><v-icon :icon="m[1]" /><div class="text-caption mt-1">{{ m[0] }}</div></div>
          </v-btn>
        </div>
      </v-card>
    </v-col>
  </v-row>
</template>
