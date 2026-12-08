<script setup>
import { ref, computed, watch } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { isAdmin } from '../../api.js';
import { PROJECT_STATUS } from '../../lib/format.js';
import { GROUP, GROUP_PATH, kindOf } from '../../lib/places.js';
import { useServerTable } from '../../lib/useServerTable.js';
import PageHead from '../../components/PageHead.vue';
import Chip from '../../components/Chip.vue';
import ProjectForm from '../../components/ProjectForm.vue';
import ExportMenu from '../../components/ExportMenu.vue';

const router = useRouter();
const route = useRoute();
// หน้าเดียวใช้กับ 3 เมนู: โครงการ (หมู่บ้าน) · บริษัทและโรงงาน · โรงแรมและคอนโด — กลุ่มมาจาก meta ของ route
const g = computed(() => GROUP[route.meta.group] || GROUP.homes);
// กดแถว/สร้างเสร็จ -> หน้ารายละเอียดใต้เมนูเดียวกัน เช่น /manage/hotels/:id
const detail = (id) => router.push(`${GROUP_PATH[route.meta.group] || GROUP_PATH.homes}/${id}`);
const homes = computed(() => g.value.kinds[0] === 'village');
const multi = computed(() => g.value.kinds.length > 1); // มีหลายประเภทในกลุ่ม -> มีตัวกรองและคอลัมน์ "ประเภท"
// ประเภทจาก URL (?kind=factory) — ใช้กับแท็บด้านบน บริษัท / โรงงาน / โรงแรม / คอนโด
const kindFromUrl = () => (g.value.kinds.includes(route.query.kind) ? route.query.kind : g.value.kinds.join(','));
const filters = ref({ q: '', status: null, kind: kindFromUrl() });
watch(g, () => { filters.value = { q: '', status: null, kind: kindFromUrl() }; });
watch(() => route.query.kind, () => { if (filters.value.kind !== kindFromUrl()) filters.value.kind = kindFromUrl(); });
// ตัวกรองประเภท: ว่าง = ทุกประเภทในกลุ่ม · เปลี่ยนแล้วอัปเดต URL ด้วย (แท็บด้านบนไฮไลต์ตาม)
const kindFilter = computed({
  get: () => (filters.value.kind.includes(',') ? null : filters.value.kind),
  set: (v) => { filters.value.kind = v || g.value.kinds.join(','); router.replace({ query: v ? { kind: v } : {} }); },
});
const t = useServerTable('/projects', filters, { size: 10 });
// ส่งออก Excel/PDF: ทุกแถวตามตัวกรองที่ใช้อยู่ (ต้องกรอก PIN)
const exportCols = computed(() => [
  { title: 'รหัส', get: (r) => r.code, width: 10 },
  { title: homes.value ? 'โครงการ' : 'สถานที่', get: (r) => r.name, width: 32 },
  ...(homes.value ? [] : [{ title: 'ประเภท', get: (r) => kindOf(r.kind).label, width: 18 }]),
  { title: homes.value ? 'บริษัทผู้พัฒนา' : 'บริษัท / นิติบุคคล', get: (r) => r.company, width: 34 },
  { title: 'จังหวัด', get: (r) => r.province, width: 14 },
  { title: 'สถานะ', get: (r) => PROJECT_STATUS[r.status]?.[0] || r.status, width: 14 },
  { title: g.value.unitCol, get: (r) => r.houses, num: true, width: 12 },
  { title: 'ตามแผน', get: (r) => r.planned_units, num: true, width: 10 },
  ...(homes.value ? [{ title: 'ส่งมอบแล้ว', get: (r) => r.handed_over, num: true, width: 12 }] : []),
  { title: 'สมัครบริการ', get: (r) => r.subscribed, num: true, width: 12 },
  { title: 'โทร', get: (r) => r.phone, width: 14 },
  ...(homes.value ? [] : [
    { title: 'เลขผู้เสียภาษี', get: (r) => r.tax_id, width: 16 },
    { title: 'ผู้ติดต่อ', get: (r) => r.contact_name, width: 20 },
    { title: 'อีเมลผู้ติดต่อ', get: (r) => r.contact_email, width: 26 },
  ]),
]);
const exportName = computed(() => ({ homes: 'projects', business: 'business', stay: 'hotels-condos' })[route.meta.group] || 'projects');
const dlg = ref(false);
const headers = computed(() => [
  { title: homes.value ? 'โครงการ' : 'สถานที่', key: 'name', sortable: false },
  ...(multi.value ? [{ title: 'ประเภท', key: 'kind', sortable: false }] : []),
  { title: 'จังหวัด', key: 'province', sortable: false }, { title: 'สถานะ', key: 'status', sortable: false },
  { title: g.value.unitCol, key: 'houses', sortable: false, align: 'end' },
  ...(homes.value ? [{ title: 'ส่งมอบแล้ว', key: 'handed_over', sortable: false, align: 'end' }] : []),
  { title: 'สมัครบริการ', key: 'subscribed', sortable: false, align: 'end' },
]);
</script>
<template>
  <PageHead class="tight-head" :title="g.title" :sub="!homes ? g.sub : isAdmin() ? 'ทุกโครงการในระบบ' : 'โครงการที่คุณสร้างหรือได้รับมอบหมาย'">
    <ExportMenu what="projects" :filters="filters" :columns="exportCols" :filename="exportName" :title="g.title" :subtitle="kindFilter ? kindOf(kindFilter).label : g.sub" />
    <v-btn color="primary" variant="elevated" prepend-icon="mdi-plus" @click="dlg = true">{{ g.add }}</v-btn>
  </PageHead>
  <v-card v-fit-rows="44" class="pa-4 fill-card">
    <v-row dense class="mb-1">
      <v-col cols="12" md="5"><v-text-field v-model="filters.q" prepend-inner-icon="mdi-magnify" :label="g.search" clearable density="compact" /></v-col>
      <v-col v-if="multi" cols="6" md="3"><v-select v-model="kindFilter" :items="g.kinds.map((k) => ({ title: kindOf(k).label, value: k }))" label="ประเภท" clearable density="compact" /></v-col>
      <v-col cols="6" md="3"><v-select v-model="filters.status" :items="Object.entries(PROJECT_STATUS).map(([k, v]) => ({ title: v[0], value: k }))" label="สถานะ" clearable density="compact" /></v-col>
    </v-row>
    <v-data-table-server style="--big-table-offset: 385px" :class="['clickable-rows big-table project-table', 'fit-screen']" :headers="headers" :items="t.items.value" :items-length="t.total.value" :loading="t.loading.value"
      :items-per-page="t.options.value.itemsPerPage" :page="t.options.value.page" :items-per-page-options="[10, 20, 50, 100]" @update:options="t.load" @click:row="(e, { item }) => detail(item.id)">
      <template #item.name="{ item }"><div class="d-flex align-center ga-3"><v-avatar :color="homes ? 'primary' : kindOf(item.kind).color" variant="tonal" rounded="lg" size="40">{{ item.code || item.name[0] }}</v-avatar>
        <div><div class="font-weight-bold">{{ item.name }}</div><div class="text-caption" style="opacity:.6">{{ item.company || item.created_by_name }}</div></div></div></template>
      <template #item.kind="{ item }"><v-chip size="small" variant="tonal" :color="kindOf(item.kind).color" :prepend-icon="kindOf(item.kind).icon">{{ kindOf(item.kind).label }}</v-chip></template>
      <template #item.status="{ item }"><Chip :map="PROJECT_STATUS" :value="item.status" /></template>
      <template #item.houses="{ item }">{{ item.houses }}<span v-if="item.planned_units" style="opacity:.5"> / {{ item.planned_units }}</span></template>
      <template #item.subscribed="{ item }">{{ item.subscribed }} <span style="opacity:.5">({{ item.houses ? Math.round((item.subscribed / item.houses) * 100) : 0 }}%)</span></template>
      <template #no-data><div class="py-8" style="opacity:.6">ยังไม่มีข้อมูล — กด "{{ g.add }}" เพื่อเริ่ม</div></template>
    </v-data-table-server>
  </v-card>
  <ProjectForm v-model="dlg" :kinds="g.kinds" @saved="(p) => detail(p.id)" />
</template>

<style scoped>
/* แถวโครงการ: ตัวใหญ่ กล่องรหัสใหญ่ · ความสูงแถวคำนวณจากความสูงจอ ให้ 10 แถวพอดีจอไม่ต้องเลื่อน */
.project-table :deep(.v-data-table__td) { font-size: 1.05rem; height: var(--fit-row, max(44px, calc((var(--screen-h) - var(--big-table-offset, 450px)) / 10))) !important; }
.project-table :deep(.font-weight-bold) { font-size: 1.15rem; line-height: 1.2; }
.project-table :deep(.text-caption) { font-size: 0.88rem !important; line-height: 1.2 !important; }
.project-table :deep(.v-avatar) { font-size: 1rem; font-weight: 700; }
/* ดันกรอบตารางขึ้นใกล้หัวข้อ (ปกติเว้น 26px) — ที่ได้คืนมาเอาไปเพิ่มความสูงแถว (offset ลดลง 16px) */
.tight-head { margin-bottom: 10px !important; }
/* ให้กรอบตารางยืดลงไปเกือบถึงขอบจอล่าง (กินระยะเว้นล่างของหน้า 40px ไป 24px) — offset ลดลงตามเพื่อให้แถวสูงขึ้นจนเต็มจอ */
.fill-card { margin-bottom: -24px; }
</style>
