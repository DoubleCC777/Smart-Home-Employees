<script setup>
import { ref, inject, computed, onMounted } from 'vue';
import { get, post } from '../../api.js';
import { num, baht0, ago, time, eventStyle, DEVICE, MODE } from '../../lib/format.js';
import { toast } from '../../lib/toast.js';
import StatCard from '../../components/StatCard.vue';
import Chart from '../../components/Chart.vue';
import MediaViewer from '../../components/MediaViewer.vue';

import { useLiveDevices } from '../../lib/realtime.js';
const { id, role } = inject('house');
const d = ref(null); const viewer = ref(null); const sim = ref(false);
async function load() { d.value = await get(`/houses/${id}/dashboard`); }
onMounted(load);
useLiveDevices(() => load(), id); // อุปกรณ์เปลี่ยน → อัปเดตทันที
const todayTotal = computed(() => Object.values(d.value?.events.today || {}).reduce((a, b) => a + b, 0));
const SIM = [['person_dwell', 'คนยืนหน้าบ้านนาน'], ['parcel', 'พัสดุมาส่ง'], ['vehicle', 'รถจอดหน้าบ้าน'], ['person', 'พบบุคคล'], ['pet', 'พบสัตว์']];
async function simulate(type) {
  sim.value = true;
  try { await post(`/houses/${id}/events/simulate`, { type }); toast.ok('สร้างเหตุการณ์จำลองแล้ว — ตรวจกระดิ่ง/LINE/Push'); await load(); }
  catch (e) { toast.err(e); } finally { sim.value = false; }
}
const view = (e) => (e.clipUrl ? { type: 'video', url: e.clipUrl, title: e.label, sub: `${e.camera || ''} · ${time(e.at)}` } : { type: 'image', url: e.snapshotUrl, title: e.label, sub: `${e.camera || ''} · ${time(e.at)}` });
</script>

<template>
  <div v-if="!d" class="text-center pa-10"><v-progress-circular indeterminate color="primary" /></div>
  <template v-else>
    <v-row>
      <v-col cols="6" md="3"><StatCard icon="mdi-shield-home" label="เหตุการณ์วันนี้" :value="num(todayTotal)" :sub="`ต้องตรวจสอบ ${d.events.unacked} รายการ`" :to="`/house/${id}/events`" /></v-col>
      <v-col cols="6" md="3"><StatCard icon="mdi-cctv" label="อุปกรณ์ออนไลน์" :value="`${d.devices.online}/${d.devices.total}`" :sub="d.devices.online < d.devices.total ? 'มีอุปกรณ์ออฟไลน์' : 'ทำงานปกติ'" color="#3ddc97" :to="`/house/${id}/cameras`" /></v-col>
      <v-col cols="6" md="3"><StatCard icon="mdi-lightning-bolt" label="ใช้ไฟวันนี้" :value="d.energy ? `${num(d.energy.today.load)} kWh` : '-'" :sub="d.energy ? `โซลาร์ ${num(d.energy.today.solar)} kWh` : 'ยังไม่มีข้อมูลมิเตอร์'" color="#ffb347" :to="`/house/${id}/energy`" /></v-col>
      <v-col cols="6" md="3"><StatCard icon="mdi-cash-clock" label="ค่าไฟคาดการณ์เดือนนี้" :value="d.energy ? baht0(d.energy.month.actual.total) : '-'" :sub="d.energy && d.energy.month.solarSaving > 0 ? `โซลาร์ช่วยประหยัด ${baht0(d.energy.month.solarSaving)}` : ''" color="#6cb6ff" :to="`/house/${id}/energy`" /></v-col>
    </v-row>

    <v-row>
      <v-col cols="12" lg="8">
        <v-card class="pa-5 mb-4">
          <div class="section-title"><v-icon icon="mdi-cctv" color="primary" />กล้อง<v-spacer />
            <v-menu v-if="role !== 'guest'">
              <template #activator="{ props }"><v-btn v-bind="props" size="small" variant="tonal" prepend-icon="mdi-flask" :loading="sim">จำลองเหตุการณ์</v-btn></template>
              <v-list density="compact"><v-list-item v-for="[t, l] in SIM" :key="t" :title="l" :prepend-icon="eventStyle(t).icon" @click="simulate(t)" /></v-list>
            </v-menu>
          </div>
          <v-row dense>
            <v-col v-for="c in d.devices.cameras" :key="c.id" cols="12" sm="6">
              <div class="cam-tile" @click="c.lastSnapshot && (viewer = { type: 'image', url: c.lastSnapshot.url, title: c.location || c.name, sub: ago(c.lastSnapshot.at) })">
                <img v-if="c.lastSnapshot" :src="c.lastSnapshot.url" alt="ภาพล่าสุดจากกล้อง" />
                <div v-else class="empty"><div class="text-center"><v-icon :icon="DEVICE[c.kind][1]" size="36" /><div class="text-caption">ยังไม่มีภาพ</div></div></div>
                <div class="cap"><span class="dot" :style="`background:${c.status === 'online' ? '#3ddc97' : '#ff5a5f'}`" /><b>{{ c.location || c.name }}</b><v-spacer /><span style="opacity:.75">{{ c.lastSnapshot ? ago(c.lastSnapshot.at) : c.status === 'online' ? 'ออนไลน์' : 'ออฟไลน์' }}</span></div>
              </div>
            </v-col>
            <v-col v-if="!d.devices.cameras.length" cols="12"><div class="text-center pa-6" style="opacity:.6">ยังไม่มีกล้อง — เพิ่มได้ที่แท็บ "กล้องและอุปกรณ์"</div></v-col>
          </v-row>
        </v-card>

        <v-card v-if="d.energy" class="pa-5">
          <div class="section-title"><v-icon icon="mdi-solar-power" color="secondary" />ไฟฟ้า 14 วันล่าสุด<v-spacer /><v-btn size="small" variant="text" :to="`/house/${id}/energy`">ดูรายละเอียด</v-btn></div>
          <Chart type="bar" :height="230" unit="kWh" :labels="d.energy.daily.map((x) => x.date.slice(8) + '/' + x.date.slice(5, 7))"
            :datasets="[{ label: 'ใช้ไฟ', data: d.energy.daily.map((x) => x.load), color: '#ff6a3d' }, { label: 'โซลาร์ผลิต', data: d.energy.daily.map((x) => x.solar), color: '#ffb347' }]" />
        </v-card>
      </v-col>

      <v-col cols="12" lg="4">
        <v-card class="pa-5 mb-4">
          <div class="section-title"><v-icon icon="mdi-timeline-clock" color="primary" />เหตุการณ์ล่าสุด<v-spacer /><v-btn size="small" variant="text" :to="`/house/${id}/events`">ทั้งหมด</v-btn></div>
          <div v-for="e in d.events.recent" :key="e._id" class="ev-row px-0">
            <div v-if="e.snapshotUrl" class="ev-thumb" style="width:64px;height:40px" @click="viewer = view(e)"><img :src="e.snapshotUrl" alt="" /></div>
            <div v-else class="ev-ico" :style="`background:${eventStyle(e.type).color}22;color:${eventStyle(e.type).color}`"><v-icon :icon="eventStyle(e.type).icon" /></div>
            <div style="min-width:0" class="mr-auto"><div class="text-body-2 font-weight-bold text-truncate">{{ e.label }}</div><div class="text-caption" style="opacity:.6">{{ e.camera || '' }} · {{ ago(e.at) }}</div></div>
            <v-icon v-if="e.clipUrl" icon="mdi-play-circle" color="primary" />
          </div>
          <div v-if="!d.events.recent.length" class="text-center text-caption pa-4" style="opacity:.6">ยังไม่มีเหตุการณ์</div>
        </v-card>

        <v-card class="pa-5 mb-4">
          <div class="section-title"><v-icon icon="mdi-account-group" color="info" />ใครอยู่บ้าน<v-spacer /><v-btn size="small" variant="text" :to="`/house/${id}/geofence`">ตั้งค่า</v-btn></div>
          <div v-if="!d.presence.geofence" class="text-caption" style="opacity:.65">ยังไม่ได้ตั้ง Geofence — ตั้งค่าเพื่อเปิด/ปิดโหมดอัตโนมัติเมื่อทุกคนออกจากบ้าน</div>
          <div v-for="p in d.presence.list" :key="p.user_id" class="d-flex align-center ga-3 py-2">
            <v-avatar size="34" :color="p.state === 'home' ? 'success' : 'grey'" variant="tonal"><v-icon :icon="p.state === 'home' ? 'mdi-home' : 'mdi-walk'" size="18" /></v-avatar>
            <div class="mr-auto"><div class="text-body-2 font-weight-bold">{{ p.name }}</div><div class="text-caption" style="opacity:.6">{{ p.state === 'home' ? 'อยู่บ้าน' : `ไม่อยู่ · ${num((p.distance_m || 0) / 1000)} กม.` }}</div></div>
            <span class="text-caption" style="opacity:.5">{{ ago(p.updated_at) }}</span>
          </div>
        </v-card>

        <v-card class="pa-5">
          <div class="section-title"><v-icon icon="mdi-package-variant-closed" color="secondary" />แพ็กเกจ</div>
          <template v-if="d.subscription">
            <div class="text-h6 font-weight-bold">{{ d.subscription.package }}</div>
            <div class="text-body-2" style="opacity:.7">กล้องสูงสุด {{ d.subscription.camera_limit }} ตัว · เก็บคลิป {{ d.subscription.video_days }} วัน</div>
          </template>
          <div v-else class="text-body-2" style="opacity:.7">ยังไม่มีแพ็กเกจ — ติดต่อนิติบุคคล</div>
        </v-card>
      </v-col>
    </v-row>
    <MediaViewer v-model="viewer" />
  </template>
</template>
