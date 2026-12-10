<template>
  <v-container fluid class="pa-4">
    <PageHead title="ลูกบ้าน" :sub="staff ? 'ดูเจ้าของบ้านและลูกบ้านของทุกบ้านที่คุณดูแล — อนุมัติ เชิญ เปลี่ยนบทบาท และนำสมาชิกออก (ยืนยันด้วย PIN)' : 'อนุมัติ เชิญ เปลี่ยนบทบาท และนำสมาชิกออกจากบ้าน'" />

    <!-- แอดมิน / นิติบุคคล: เห็นทุกบ้านที่ดูแล (บ้านหรือลูกบ้านที่เพิ่มใหม่ขึ้นที่นี่ทันที) · พอดีหนึ่งจอ ไม่ต้องเลื่อนหน้า -->
    <div v-if="staff" ref="wrap" class="hh">
      <v-card class="hh-side">
        <div class="pa-3 pb-0">
          <v-text-field v-model="q" density="compact" variant="solo-filled" flat rounded="lg" hide-details clearable prepend-inner-icon="mdi-magnify" placeholder="ค้นหาเลขที่บ้าน / ชื่อเจ้าของ" @update:model-value="search" />
          <div class="d-flex align-center ga-1 mt-2">
            <v-chip v-for="f in FILTERS" :key="f.value" size="small" :variant="filter === f.value ? 'flat' : 'tonal'" :color="filter === f.value ? 'primary' : undefined" @click="filter = f.value; loadHouses(1)">{{ f.title }}</v-chip>
            <v-spacer /><span class="text-caption" style="opacity:.6">{{ total }} บ้าน</span>
          </div>
        </div>
        <v-progress-linear :active="loadingList" indeterminate height="2" class="mt-2" />
        <div ref="listEl" class="hh-list">
          <div v-for="h in list" :key="h.id" class="hh-item" :class="{ active: h.id === houseId }" @click="houseId = h.id; picked = h">
            <div class="hh-badge">{{ h.unit_no }}</div>
            <div class="flex-grow-1" style="min-width:0">
              <div class="text-body-2 font-weight-bold text-truncate" :class="{ 'text-warning': !h.owner_name }"><v-icon v-if="!h.owner_name" icon="mdi-alert-circle-outline" size="14" class="mr-1" />{{ h.owner_name || 'ยังไม่มีเจ้าของบ้าน' }}</div>
              <div class="text-caption text-truncate" style="opacity:.6">{{ h.project }}</div>
            </div>
            <div class="d-flex flex-column align-end ga-1">
              <span class="hh-count"><v-icon icon="mdi-account-multiple" size="13" />{{ h.members }}</span>
              <span v-if="h.members_pending" class="hh-pend">รอ {{ h.members_pending }}</span>
            </div>
          </div>
          <div v-if="!loadingList && !list.length" class="text-center text-caption pa-6" style="opacity:.6">ไม่พบบ้าน</div>
        </div>
        <div class="hh-pager"><v-pagination v-if="pages > 1" v-model="page" :length="pages" density="compact" size="small" :total-visible="5" @update:model-value="loadHouses" /></div>
      </v-card>

      <div class="hh-main">
        <template v-if="currentStaff">
          <v-card class="hh-head">
            <div class="hh-head-icon"><v-icon icon="mdi-home-account" size="26" /></div>
            <div style="min-width:0" class="mr-auto">
              <div class="d-flex align-center ga-2"><span class="text-h6 font-weight-bold">บ้าน {{ currentStaff.unit_no }}</span>
                <v-chip v-if="currentStaff.package" size="x-small" color="primary" variant="tonal">{{ currentStaff.package }}</v-chip></div>
              <div class="text-body-2 text-truncate" style="opacity:.7">{{ currentStaff.project }}{{ currentStaff.house_no ? ` · เลขที่ ${currentStaff.house_no}` : '' }}</div>
            </div>
            <div class="hh-stat"><div class="hh-stat-n">{{ currentStaff.members }}</div><div class="hh-stat-l">สมาชิก</div></div>
            <div class="hh-stat"><div class="hh-stat-n" :class="{ 'text-warning': currentStaff.members_pending }">{{ currentStaff.members_pending || 0 }}</div><div class="hh-stat-l">รออนุมัติ</div></div>
            <div class="hh-stat d-none d-md-block"><div class="hh-stat-n text-truncate" style="max-width:180px;font-size:15px">{{ currentStaff.owner_name || '—' }}</div><div class="hh-stat-l">เจ้าของบ้าน</div></div>
          </v-card>
          <div class="hh-body"><MembersHost :key="currentStaff.id" :house-id="currentStaff.id" role="manager" @changed="refreshCounts" /></div>
        </template>
        <v-card v-else class="pa-8 text-center d-flex flex-column align-center justify-center flex-grow-1" style="opacity:.8">
          <v-icon icon="mdi-home-search-outline" size="48" class="mb-2" style="opacity:.5" />เลือกบ้านทางซ้ายเพื่อดูเจ้าของบ้านและลูกบ้าน
        </v-card>
      </div>
    </div>

    <!-- ผู้ใช้ทั่วไป: บ้านที่ตัวเองเป็นสมาชิก -->
    <template v-else>
      <v-card v-if="!loading && !houses.length" class="pa-8 text-center mt-4" style="opacity:.8">ยังไม่มีบ้านที่เข้าถึงได้</v-card>
      <template v-else-if="current">
        <v-btn-toggle v-if="houses.length > 1" v-model="houseId" mandatory variant="outlined" divided rounded="lg" class="mb-4 flex-wrap" style="height:auto">
          <v-btn v-for="h in houses" :key="h.id" :value="h.id">บ้านเลขที่ {{ h.unit_no }}</v-btn>
        </v-btn-toggle>
        <v-alert v-if="current.role !== 'owner'" type="info" variant="tonal" density="compact" class="mb-4">
          คุณเป็น{{ HOUSE_ROLE[current.role] }} — ดูรายชื่อได้ แต่เฉพาะเจ้าของบ้านเท่านั้นที่เชิญ อนุมัติ หรือเปลี่ยนบทบาทได้
        </v-alert>
        <MembersHost :key="current.id" :house-id="current.id" :role="current.role" />
      </template>
    </template>
  </v-container>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { get, qs, isManager } from '../api.js';
import { HOUSE_ROLE } from '../lib/format.js';
import PageHead from '../components/PageHead.vue';
import MembersHost from '../components/MembersHost.vue';

const staff = isManager(); // แอดมิน / นิติบุคคล
const houses = ref([]); const houseId = ref(null); const loading = ref(true);
const current = computed(() => houses.value.find((h) => h.id === houseId.value));

// ---- รายการบ้านสำหรับพนักงาน (จำนวนต่อหน้าคำนวณให้พอดีความสูงจอ)
const FILTERS = [{ title: 'มีลูกบ้าน', value: 'yes' }, { title: 'รออนุมัติ', value: 'pending' }, { title: 'ทุกบ้าน', value: '' }];
const ROW = 60;
const list = ref([]); const total = ref(0); const page = ref(1); const per = ref(8);
const q = ref(''); const filter = ref('yes'); const loadingList = ref(false);
const pages = computed(() => Math.max(1, Math.ceil(total.value / per.value)));
const picked = ref(null); // บ้านที่เลือกไว้ (ยังแสดงต่อแม้เปลี่ยนหน้ารายการ)
const currentStaff = computed(() => list.value.find((h) => h.id === houseId.value) || picked.value);
async function loadHouses(p = 1) {
  page.value = p; loadingList.value = true;
  try {
    const r = await get(`/manage/houses?${qs({ q: q.value, residents: filter.value, page: p, size: per.value })}`);
    list.value = r.items; total.value = r.total;
    if (!picked.value && !list.value.some((h) => h.id === houseId.value)) { houseId.value = list.value[0]?.id ?? null; picked.value = list.value[0] ?? null; }
  } finally { loadingList.value = false; }
}
const refreshCounts = () => loadHouses(page.value);
let t;
const search = () => { clearTimeout(t); t = setTimeout(() => { picked.value = null; houseId.value = null; loadHouses(1); }, 300); };

// ---- พอดีหนึ่งจอ
const wrap = ref(null); const listEl = ref(null);
function fit() {
  const el = wrap.value; if (!el) return;
  const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
  const top = (el.getBoundingClientRect().top + window.scrollY) / z;
  el.style.height = `${Math.max(420, Math.floor(window.innerHeight / z - top - 56))}px`;
  const le = listEl.value; if (!le) return;
  const n = Math.max(3, Math.floor(le.clientHeight / ROW));
  if (n !== per.value) { per.value = n; loadHouses(1); }
}
const refit = () => requestAnimationFrame(fit);

onMounted(async () => {
  try {
    if (staff) { await nextTick(); fit(); await loadHouses(1); window.addEventListener('resize', refit); }
    else { houses.value = (await get('/me/houses')).filter((h) => h.status === 'active'); houseId.value = houses.value[0]?.id ?? null; }
  } finally { loading.value = false; }
});
onBeforeUnmount(() => window.removeEventListener('resize', refit));
</script>

<style scoped>
.hh { display: grid; grid-template-columns: 320px minmax(0, 1fr); gap: 16px; min-height: 0; }
.hh-side { display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
.hh-list { flex: 1; min-height: 0; overflow: hidden; padding: 4px 8px; display: flex; flex-direction: column; }
.hh-item { height: 60px; flex-shrink: 0; display: flex; align-items: center; gap: 10px; padding: 0 10px; border-radius: 14px; cursor: pointer; border: 1px solid transparent; transition: background .15s, border-color .15s; }
.hh-item:hover { background: var(--hover); }
.hh-item.active { border-color: rgba(var(--v-theme-primary), .55); background: rgba(var(--v-theme-primary), .1); }
.hh-badge { min-width: 48px; height: 38px; padding: 0 6px; border-radius: 11px; display: grid; place-items: center; font-weight: 800; font-size: 13px; background: rgba(var(--v-theme-primary), .12); color: rgb(var(--v-theme-primary)); }
.hh-item.active .hh-badge { background: rgb(var(--v-theme-primary)); color: #fff; }
.hh-count { display: inline-flex; align-items: center; gap: 3px; font-size: 12px; font-weight: 700; opacity: .75; }
.hh-pend { font-size: 11px; font-weight: 700; padding: 1px 7px; border-radius: 99px; background: rgba(255, 179, 71, .18); color: rgb(var(--v-theme-warning)); }
.hh-pager { height: 44px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; border-top: 1px solid var(--glass-line); }
.hh-main { display: flex; flex-direction: column; gap: 14px; min-height: 0; min-width: 0; }
.hh-head { display: flex; align-items: center; gap: 16px; padding: 14px 18px; flex-shrink: 0; }
.hh-head-icon { width: 48px; height: 48px; border-radius: 14px; display: grid; place-items: center; color: #fff; background: linear-gradient(135deg, rgb(var(--v-theme-primary)), #ff9a5a); box-shadow: 0 6px 18px rgba(var(--v-theme-primary), .35); flex-shrink: 0; }
.hh-stat { text-align: center; padding: 0 14px; border-left: 1px solid var(--glass-line); }
.hh-stat-n { font-size: 20px; font-weight: 800; line-height: 1.2; }
.hh-stat-l { font-size: 11px; opacity: .6; }
.hh-body { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; scrollbar-width: thin; }
@media (max-width: 960px) { .hh { grid-template-columns: 1fr; height: auto !important; } .hh-list { max-height: 60vh; } }
</style>
