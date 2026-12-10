<script setup>
import { ref, computed, onMounted } from 'vue';
import { get, auth } from '../api.js';
import { HOUSE_ROLE, MODE } from '../lib/format.js';
import PageHead from '../components/PageHead.vue';
import Empty from '../components/Empty.vue';

const houses = ref([]); const loading = ref(true);
// แสดงเฉพาะบ้านที่ผู้ใช้เป็นสมาชิกจริง (เจ้าของบ้าน/ลูกบ้าน/ผู้เข้าชั่วคราว) — บ้านที่แอดมินแค่ดูแลไม่แสดงที่นี่
async function load() { loading.value = true; try { houses.value = await get('/me/houses'); } finally { loading.value = false; } }
// บ้านเยอะ (เกิน 6 หลัง) ใช้การ์ดเล็กเรียงแน่น ให้เห็นครบในจอเดียวโดยไม่ต้องเลื่อน
const compact = computed(() => houses.value.length > 6);
const linkOf = (h) => (h.managed ? `/manage/houses/${h.id}` : h.status === 'active' ? `/house/${h.id}` : undefined);
const roleText = (h) => (h.status !== 'active' ? 'รออนุมัติ' : h.managed ? 'ดูแลระบบ' : HOUSE_ROLE[h.role]);
// ค้นหาบ้าน: เลขบ้าน · โครงการ · สิทธิ์ (เจ้าของบ้าน/ลูกบ้าน/ผู้เข้าชั่วคราว/รออนุมัติ)
const q = ref('');
// พิมพ์ได้ตามที่เห็นบนการ์ด เช่น "บ้าน R-39", "r39", "T-01 รังสิต" — ทุกคำต้องเจอ ไม่สนตัวพิมพ์เล็ก/ใหญ่ ขีด หรือช่องว่าง
const norm = (v) => String(v || '').toLowerCase().replace(/[\s\-_./]/g, '');
const shown = computed(() => {
  const words = (q.value || '').trim().split(/\s+/).map(norm).filter(Boolean); // กดล้างช่อง = null
  if (!words.length) return houses.value;
  return houses.value.filter((h) => {
    const text = norm(['บ้าน', h.unit_no, h.project, roleText(h)].join(' '));
    return words.every((w) => text.includes(w));
  });
});
onMounted(load);
</script>

<template>
  <PageHead :title="`สวัสดี ${auth.user?.name || ''}`" sub="บ้านที่คุณเข้าถึงได้ — เลือกบ้านเพื่อดูกล้อง พลังงาน และสมาชิก" />
  <v-text-field v-if="houses.length" v-model="q" class="mb-4 home-search" placeholder="ค้นหาบ้าน — เลขบ้าน หรือชื่อโครงการ"
    prepend-inner-icon="mdi-magnify" clearable hide-details :suffix="q ? `พบ ${shown.length} จาก ${houses.length} หลัง` : `${houses.length} หลัง`" />
  <div v-if="compact && shown.length" class="mini-grid">
    <v-card v-for="h in shown" :key="h.id" class="mini-card house-card" :to="linkOf(h)">
      <div class="d-flex align-center ga-2">
        <div class="mini-ico"><v-icon icon="mdi-home" size="16" /></div>
        <div class="mini-unit text-truncate" :title="`บ้าน ${h.unit_no}`">{{ h.unit_no }}</div>
        <v-spacer />
        <v-chip size="x-small" :color="h.managed ? 'info' : h.status === 'active' ? 'success' : 'warning'" variant="tonal">{{ roleText(h) }}</v-chip>
      </div>
      <div class="mini-proj text-truncate">{{ h.project || 'ไม่ระบุโครงการ' }}</div>
      <div v-if="h.status === 'active'" class="mini-stats">
        <span :title="MODE[h.security_mode]?.[0]"><v-icon :icon="MODE[h.security_mode]?.[1]" :color="MODE[h.security_mode]?.[2]" size="14" /></span>
        <span><v-icon :icon="h.managed ? 'mdi-devices' : 'mdi-cctv'" size="14" /> {{ h.cameras }}</span>
        <span><v-icon icon="mdi-account-group" size="14" /> {{ h.members }}</span>
        <span v-if="Number(h.solar_kwp)"><v-icon icon="mdi-solar-panel" size="14" /> {{ Number(h.solar_kwp) }} kWp</span>
      </div>
      <div v-else class="mini-stats">รออนุมัติจากเจ้าของบ้าน</div>
    </v-card>
  </div>
  <v-row>
    <template v-if="!compact">
    <v-col v-for="h in shown" :key="h.id" cols="12" sm="6" lg="4">
      <v-card class="pa-5 house-card h-100" :to="h.managed ? `/manage/houses/${h.id}` : h.status === 'active' ? `/house/${h.id}` : undefined">
        <div class="d-flex align-start">
          <div class="brand-ico mr-3"><v-icon icon="mdi-home" /></div>
          <div class="mr-auto" style="min-width:0">
            <div class="text-h6 font-weight-bold">บ้าน {{ h.unit_no }}</div>
            <div class="text-body-2 text-truncate" style="opacity:.7">{{ h.project || 'ไม่ระบุโครงการ' }}</div>
          </div>
          <v-chip size="small" :color="h.managed ? 'info' : h.status === 'active' ? 'success' : 'warning'" variant="tonal">{{ roleText(h) }}</v-chip>
        </div>
        <div v-if="h.status === 'active'" class="d-flex ga-4 mt-5 text-body-2">
          <div><v-icon :icon="MODE[h.security_mode]?.[1]" :color="MODE[h.security_mode]?.[2]" size="18" /> {{ MODE[h.security_mode]?.[0] }}</div>
          <div><v-icon :icon="h.managed ? 'mdi-devices' : 'mdi-cctv'" size="18" /> {{ h.cameras }} {{ h.managed ? 'อุปกรณ์' : 'กล้อง' }}</div>
          <div><v-icon icon="mdi-account-group" size="18" /> {{ h.members }} คน</div>
          <div v-if="Number(h.solar_kwp)"><v-icon icon="mdi-solar-panel" size="18" /> {{ h.solar_kwp }} kWp</div>
        </div>
        <div v-else class="text-caption mt-4" style="opacity:.7">เจ้าของบ้านจะได้รับคำขอและอนุมัติให้คุณ</div>
      </v-card>
    </v-col>
    </template>
    <v-col v-if="!loading && !houses.length" cols="12">
      <v-card><Empty icon="mdi-qrcode-scan" title="ยังไม่มีบ้าน" text="สแกน QR ที่ได้รับจากนิติบุคคลหรือเจ้าของบ้าน เพื่อเข้าบ้านของคุณ" /></v-card>
    </v-col>
    <v-col v-if="q && houses.length && !shown.length" cols="12">
      <v-card><Empty icon="mdi-home-search-outline" title="ไม่พบบ้านที่ค้นหา" :text="`ไม่มีบ้านที่ตรงกับ “${q}”`" /></v-card>
    </v-col>
  </v-row>
</template>

<style scoped>
.home-search { max-width: 560px; }
.mini-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(185px, 1fr)); gap: 10px; }
.mini-card { padding: 10px 12px; }
.mini-ico { width: 26px; height: 26px; border-radius: 8px; display: grid; place-items: center; flex: none;
  background: rgb(var(--v-theme-primary)); color: #fff; }
.mini-unit { font-weight: 700; font-size: 15px; }
.mini-proj { font-size: 12px; opacity: .65; margin: 2px 0 6px; }
.mini-stats { display: flex; gap: 10px; font-size: 12px; opacity: .85; align-items: center; white-space: nowrap; overflow: hidden; }
</style>
