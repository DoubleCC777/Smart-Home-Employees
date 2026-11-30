<script setup>
import { ref, inject, computed, onMounted, watch } from 'vue';
import { get, post, uploadFile, exportCsv } from '../../api.js';
import { time, dayLabel, dateTime, eventStyle, SEVERITY, date } from '../../lib/format.js';
import { toast } from '../../lib/toast.js';
import Chart from '../../components/Chart.vue';
import MediaViewer from '../../components/MediaViewer.vue';
import Empty from '../../components/Empty.vue';

const { id, role } = inject('house');
const items = ref([]); const next = ref(null); const loading = ref(false);
const stats = ref(null); const types = ref([]); const cams = ref([]);
const f = ref({ category: '', types: [], deviceId: null, from: '', to: '', hasMedia: false, unacked: false });
const exporting = ref(false);
const MAX_DAYS = 90; // สูงสุด 3 เดือน

async function doExport() {
  const from = f.value.from;
  const to = f.value.to;
  if (!from || !to) { toast.err('กรุณาระบุวันที่ตั้งแต่และถึง'); return; }
  const d1 = new Date(from); const d2 = new Date(to);
  if (isNaN(d1.getTime()) || isNaN(d2.getTime())) { toast.err('วันที่ไม่ถูกต้อง'); return; }
  if (d2 < d1) { toast.err('วันที่ถึงต้องไม่น้อยกว่าวันที่ตั้งแต่'); return; }
  const days = Math.ceil((d2 - d1) / (1000 * 60 * 60 * 24));
  if (days > MAX_DAYS) { toast.err(`ส่งออกได้สูงสุด ${MAX_DAYS} วัน (3 เดือน)`); return; }

  exporting.value = true;
  try {
    await exportCsv(`/houses/${id}/events/export`, {
      houseId: id,
      from: new Date(`${from}T00:00:00+07:00`).toISOString(),
      to: new Date(`${to}T23:59:59+07:00`).toISOString(),
    }, `events_${id}_${from}_${to}.csv`);
    toast.ok('ส่งออกไฟล์ CSV แล้ว');
  } catch (e) { toast.err(e); } finally { exporting.value = false; }
}
const viewer = ref(null); const fileInput = ref(null); const picking = ref(null); const uploading = ref(false);

const CATS = [['', 'ทั้งหมด', 'mdi-all-inclusive'], ['security', 'ความปลอดภัย', 'mdi-shield-home'], ['presence', 'เข้า-ออกบ้าน', 'mdi-home-import-outline'], ['energy', 'พลังงาน', 'mdi-lightning-bolt'], ['system', 'ระบบ', 'mdi-cog']];
const query = computed(() => ({
  category: f.value.types.length ? undefined : f.value.category || undefined, types: f.value.types.join(',') || undefined, deviceId: f.value.deviceId || undefined,
  from: f.value.from ? new Date(`${f.value.from}T00:00:00+07:00`).toISOString() : undefined, to: f.value.to ? new Date(`${f.value.to}T23:59:59+07:00`).toISOString() : undefined,
  hasMedia: f.value.hasMedia || undefined, unacked: f.value.unacked || undefined, limit: 40,
}));
async function load(reset = true) {
  loading.value = true;
  try {
    const r = await get(`/houses/${id}/events`, { ...query.value, before: reset ? undefined : next.value });
    items.value = reset ? r.items : [...items.value, ...r.items]; next.value = r.next;
  } catch (e) { toast.err(e); } finally { loading.value = false; }
}
const groups = computed(() => {
  const g = [];
  for (const e of items.value) { const k = new Date(e.at).toDateString(); if (!g.length || g.at(-1).k !== k) g.push({ k, label: dayLabel(e.at), items: [] }); g.at(-1).items.push(e); }
  return g;
});
async function ack(e) { await post(`/houses/${id}/events/${e._id}/ack`); e.ackAt = new Date().toISOString(); }
async function ackAll() { await post(`/houses/${id}/events/ack-all`); items.value.forEach((e) => { e.ackAt ||= new Date().toISOString(); }); stats.value.unacked = 0; toast.ok('รับทราบทั้งหมดแล้ว'); }
function pick(e, kind) { picking.value = { e, kind }; fileInput.value.accept = kind === 'snapshot' ? 'image/jpeg,image/png,image/webp' : 'video/mp4,video/webm'; fileInput.value.click(); }
async function onFile(ev) {
  const file = ev.target.files[0]; ev.target.value = '';
  if (!file || !picking.value) return;
  uploading.value = true;
  try { await uploadFile(`/houses/${id}/media?kind=${picking.value.kind}&eventId=${picking.value.e._id}&filename=${encodeURIComponent(file.name)}`, file); toast.ok('แนบไฟล์แล้ว'); await load(); }
  catch (e) { toast.err(e); } finally { uploading.value = false; }
}
const sevColor = (e) => (e.severity === 'critical' ? 'error' : e.severity === 'warning' ? 'warning' : null);
onMounted(async () => {
  [stats.value, types.value, cams.value] = await Promise.all([get(`/houses/${id}/events/stats`), get('/event-types'), get(`/houses/${id}/devices`)]);
  cams.value = cams.value.filter((d) => ['camera', 'doorbell'].includes(d.kind));
  load();
});
watch(f, () => load(), { deep: true });
</script>

<template>
  <v-row>
    <v-col cols="12" lg="8">
      <v-card class="pa-4 mb-4">
        <div class="d-flex flex-wrap ga-2 mb-3">
          <v-chip v-for="[k, l, i] in CATS" :key="k" :prepend-icon="i" :color="f.category === k && !f.types.length ? 'primary' : undefined" :variant="f.category === k && !f.types.length ? 'flat' : 'tonal'" @click="f.category = k; f.types = []">{{ l }}</v-chip>
        </div>
        <v-row dense>
          <v-col cols="12" md="4"><v-select v-model="f.types" :items="types" item-title="label" item-value="type" label="ชนิดเหตุการณ์" multiple chips closable-chips clearable density="compact" /></v-col>
          <v-col cols="12" md="3"><v-select v-model="f.deviceId" :items="cams" :item-title="(c) => c.location || c.name" item-value="id" label="กล้อง" clearable density="compact" /></v-col>
          <v-col cols="6" md="2"><v-text-field v-model="f.from" type="date" label="ตั้งแต่" density="compact" /></v-col>
          <v-col cols="6" md="3"><v-text-field v-model="f.to" type="date" label="ถึง" density="compact" /></v-col>
        </v-row>
        <div class="d-flex flex-wrap align-center ga-4 mt-1">
          <v-switch v-model="f.hasMedia" label="เฉพาะที่มีภาพ/คลิป" color="primary" hide-details density="compact" />
          <v-switch v-model="f.unacked" label="ยังไม่รับทราบ" color="primary" hide-details density="compact" />
          <v-spacer />
          <v-btn variant="tonal" prepend-icon="mdi-check-all" :disabled="!stats?.unacked" @click="ackAll">รับทราบทั้งหมด ({{ stats?.unacked || 0 }})</v-btn>
          <v-btn color="primary" variant="tonal" prepend-icon="mdi-download" :loading="exporting" @click="doExport">ส่งออก CSV</v-btn>
        </div>
      </v-card>

      <input ref="fileInput" type="file" hidden @change="onFile" />
      <v-progress-linear v-if="uploading || loading" indeterminate color="primary" class="mb-2" />
      <v-card class="pa-3">
        <template v-for="g in groups" :key="g.k">
          <div class="timeline-day px-2">{{ g.label }}</div>
          <div v-for="e in g.items" :key="e._id" class="ev-row" :class="{ unacked: !e.ackAt && sevColor(e) }">
            <div v-if="e.snapshotUrl" class="ev-thumb" @click="viewer = { type: 'image', url: e.snapshotUrl, title: e.label, sub: `${e.camera || ''} · ${dateTime(e.at)}` }"><img :src="e.snapshotUrl" alt="ภาพเหตุการณ์" loading="lazy" /></div>
            <div v-else class="ev-ico" :style="`background:${eventStyle(e.type).color}22;color:${eventStyle(e.type).color}`"><v-icon :icon="eventStyle(e.type).icon" /></div>
            <div class="mr-auto" style="min-width:0">
              <div class="d-flex align-center ga-2"><span class="font-weight-bold">{{ e.label }}</span>
                <v-chip v-if="sevColor(e)" size="x-small" :color="sevColor(e)" variant="tonal">{{ SEVERITY[e.severity][0] }}</v-chip>
                <v-chip v-if="e.data?.simulated" size="x-small" variant="tonal">จำลอง</v-chip></div>
              <div class="text-caption" style="opacity:.65">
                {{ time(e.at) }}<span v-if="e.camera"> · {{ e.camera }}</span><span v-if="e.data?.seconds"> · นาน {{ Math.round(e.data.seconds / 60) }} นาที</span><span v-if="e.data?.member"> · {{ e.data.member }}</span><span v-if="e.data?.reason"> · {{ e.data.reason }}</span><span v-if="e.data?.kwh"> · {{ e.data.kwh }} kWh (+{{ e.data.pct }}%)</span>
              </div>
            </div>
            <v-btn v-if="e.clipUrl" size="small" color="primary" variant="tonal" prepend-icon="mdi-play-circle" @click="viewer = { type: 'video', url: e.clipUrl, title: e.label, sub: dateTime(e.at) }">คลิป</v-btn>
            <v-menu v-if="role !== 'guest' && e.category === 'security' && (!e.snapshotUrl || !e.clipUrl)">
              <template #activator="{ props }"><v-btn v-bind="props" icon="mdi-paperclip" size="small" variant="text" title="แนบภาพ/คลิป" /></template>
              <v-list density="compact">
                <v-list-item v-if="!e.snapshotUrl" prepend-icon="mdi-image-plus" title="แนบภาพ" @click="pick(e, 'snapshot')" />
                <v-list-item v-if="!e.clipUrl" prepend-icon="mdi-video-plus" title="แนบคลิป" @click="pick(e, 'clip')" />
              </v-list>
            </v-menu>
            <v-btn v-if="!e.ackAt" size="small" variant="text" @click="ack(e)">รับทราบ</v-btn>
            <v-icon v-else icon="mdi-check" size="18" color="success" class="mx-2" title="รับทราบแล้ว" />
          </div>
        </template>
        <Empty v-if="!loading && !items.length" icon="mdi-timeline-check-outline" title="ไม่พบเหตุการณ์" text="ลองเปลี่ยนตัวกรอง" />
        <div v-if="next" class="text-center pa-3"><v-btn variant="tonal" :loading="loading" @click="load(false)">โหลดเพิ่ม</v-btn></div>
      </v-card>
    </v-col>
    <v-col cols="12" lg="4">
      <v-card v-if="stats" class="pa-5 mb-4">
        <div class="section-title"><v-icon icon="mdi-chart-bar" color="primary" />เหตุการณ์ 14 วัน</div>
        <Chart type="bar" :height="200" :legend="false" :labels="stats.byDay.map((x) => x.date.slice(8))" :datasets="[{ label: 'เหตุการณ์', data: stats.byDay.map((x) => x.n) }]" />
      </v-card>
      <v-card v-if="stats" class="pa-5">
        <div class="section-title"><v-icon icon="mdi-format-list-bulleted-type" color="secondary" />7 วันที่ผ่านมา</div>
        <div v-for="t in types.filter((x) => stats.week[x.type])" :key="t.type" class="d-flex align-center ga-3 py-1">
          <v-icon :icon="eventStyle(t.type).icon" :color="eventStyle(t.type).color" />
          <span class="mr-auto">{{ t.label }}</span><b>{{ stats.week[t.type] }}</b>
        </div>
      </v-card>
    </v-col>
  </v-row>
  <MediaViewer v-model="viewer" />
</template>
