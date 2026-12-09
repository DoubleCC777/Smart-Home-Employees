<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import { get, post } from '../api.js';
import { ago, dateTime, eventStyle, CHANNEL, SEVERITY } from '../lib/format.js';
import PageHead from '../components/PageHead.vue';
import Empty from '../components/Empty.vue';

const items = ref([]); const unread = ref(0); const onlyUnread = ref(false); const loading = ref(false); const more = ref(true);
async function load(reset = true) {
  loading.value = true;
  try {
    const before = reset ? undefined : items.value.at(-1)?.at;
    const r = await get('/me/inbox', { unread: onlyUnread.value || undefined, before, limit: 30 });
    items.value = reset ? r.items : [...items.value, ...r.items]; unread.value = r.unread; more.value = r.items.length === 30;
    if (reset) page.value = 1;
  } finally { loading.value = false; }
}
async function read(ids) { unread.value = (await post('/me/inbox/read', ids ? { ids } : {})).unread; items.value = items.value.map((n) => (!ids || ids.includes(n._id) ? { ...n, readAt: n.readAt || new Date() } : n)); }

// ---- แบ่งหน้าให้พอดีจอ (ไม่ต้องเลื่อน): คำนวณจำนวนรายการต่อหน้าจากความสูงที่เหลือ
const ROW_MIN = 78; // ความสูงขั้นต่ำต่อรายการ (หัวข้อ + รายละเอียด + ป้ายช่องทาง)
const page = ref(1); const per = ref(6); const listEl = ref(null);
// ยังมีข้อมูลเก่าที่ยังไม่ได้โหลด → นับเผื่ออีกหน้าเพื่อให้กดไปต่อได้
const pages = computed(() => Math.max(1, Math.ceil(items.value.length / per.value) + (more.value && items.value.length ? 1 : 0)));
const paged = computed(() => items.value.slice((page.value - 1) * per.value, page.value * per.value));
// ไปหน้าที่ยังโหลดไม่ถึง → โหลดเพิ่มอัตโนมัติ
watch([page, per], async () => {
  while (more.value && !loading.value && items.value.length < page.value * per.value) {
    const n = items.value.length; await load(false); if (items.value.length === n) break;
  }
  if (page.value > pages.value) page.value = pages.value;
});
function fitList() {
  const el = listEl.value; if (!el || !el.offsetParent) return;
  const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
  const top = (el.getBoundingClientRect().top + window.scrollY) / z;
  // ใต้รายการ: ปุ่มเปลี่ยนหน้า 44 + ขอบล่างการ์ด + ระยะเว้นท้ายหน้า + กันเศษ
  const free = window.innerHeight / z - top - 88;
  const n = Math.max(3, Math.floor(free / ROW_MIN));
  if (n !== per.value) per.value = n;
  const h = Math.floor(free / n);
  if (el.style.getPropertyValue('--in-h') !== `${h}px`) el.style.setProperty('--in-h', `${h}px`);
  el.style.minHeight = `${n * h}px`; // กรอบสูงเท่าเดิมเสมอ แม้หน้าสุดท้ายมีน้อย
}
const refit = () => requestAnimationFrame(fitList);
watch([items, loading], refit);
onMounted(() => { load(); refit(); window.addEventListener('resize', refit); });
onBeforeUnmount(() => window.removeEventListener('resize', refit));
</script>
<template>
  <PageHead title="กล่องแจ้งเตือน" :sub="`ยังไม่ได้อ่าน ${unread} รายการ · เก็บย้อนหลัง 60 วัน`">
    <v-switch v-model="onlyUnread" label="เฉพาะที่ยังไม่อ่าน" color="primary" hide-details density="compact" @update:model-value="load()" />
    <v-btn variant="tonal" prepend-icon="mdi-check-all" :disabled="!unread" @click="read()">อ่านทั้งหมด</v-btn>
  </PageHead>
  <v-card class="pa-2 pb-1">
    <div ref="listEl" class="in-list">
      <div v-for="n in paged" :key="n._id" class="ev-row in-row" :class="{ unacked: !n.readAt }" @click="!n.readAt && read([n._id])">
        <div class="ev-ico" :style="`background:${eventStyle(n.type).color}22;color:${eventStyle(n.type).color}`"><v-icon :icon="eventStyle(n.type).icon" /></div>
        <div class="mr-auto" style="min-width:0">
          <div class="text-truncate" :class="{ 'font-weight-bold': !n.readAt }">{{ n.title }}</div>
          <div class="text-body-2 text-truncate" style="opacity:.75" :title="n.body">{{ n.body }}</div>
          <div class="d-flex flex-wrap ga-1 mt-1">
            <v-chip v-if="n.severity !== 'info'" size="x-small" :color="SEVERITY[n.severity]?.[1]" variant="tonal">{{ SEVERITY[n.severity]?.[0] }}</v-chip>
            <v-chip v-for="d in n.deliveries" :key="d.channel" size="x-small" :color="d.ok ? 'success' : 'error'" variant="tonal" :prepend-icon="CHANNEL[d.channel]?.[1]" :title="d.error || ''">{{ CHANNEL[d.channel]?.[0] }} {{ d.ok ? 'ส่งแล้ว' : 'ไม่สำเร็จ' }}</v-chip>
          </div>
        </div>
        <div class="text-right text-caption" style="opacity:.6;white-space:nowrap" :title="dateTime(n.at)">{{ ago(n.at) }}</div>
        <v-btn v-if="n.houseId" icon="mdi-chevron-right" variant="text" density="comfortable" :to="`/house/${n.houseId}/events`" @click.stop />
      </div>
      <Empty v-if="!loading && !items.length" icon="mdi-bell-check-outline" title="ไม่มีการแจ้งเตือน" />
    </div>
    <div class="d-flex align-center justify-center in-pager">
      <v-pagination v-if="pages > 1" v-model="page" :length="pages" density="comfortable" :total-visible="7" :disabled="loading" />
    </div>
  </v-card>
</template>
<style scoped>
.in-list { display: flex; flex-direction: column; }
.in-row { min-height: var(--in-h, 78px); padding-top: 4px; padding-bottom: 4px; flex-shrink: 0; }
.in-pager { height: 44px; }
</style>
