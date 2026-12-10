<script setup>
// ตารางบ้าน (ค้นหา/กรอง/แบ่งหน้าที่หลังบ้าน) ใช้ทั้งหน้า "บ้านทั้งหมด" และหน้ารายละเอียดโครงการ
import { ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { get } from '../api.js';
import { HOUSE_STATUS, HOUSE_TYPE, SUB_STATUS, MODE } from '../lib/format.js';
import { useServerTable } from '../lib/useServerTable.js';
import Chip from './Chip.vue';
import HouseForm from './HouseForm.vue';
import { useLiveDevices } from '../lib/realtime.js';

// big: หน้า "บ้านทั้งหมด" — ล็อก 10 รายการต่อหน้า และแถว/ตัวอักษรใหญ่ขึ้น
const props = defineProps({ projectId: String, big: Boolean });
const router = useRouter();
const projects = ref([]); const packages = ref([]);
const filters = ref({ q: '', projectId: props.projectId || null, status: null, packageId: null, owner: null });
const t = useServerTable('/manage/houses', filters, props.big ? { size: 10 } : undefined);
const edit = ref(false); const editing = ref(null);
defineExpose({ reload: () => t.load(), filters });
useLiveDevices(() => t.load()); // จำนวนอุปกรณ์ออนไลน์ในตารางบ้านอัปเดตทันที // filters: ให้หน้าแม่ใช้ส่งออก Excel/PDF ตามตัวกรองเดียวกัน
onMounted(async () => { if (!props.projectId) projects.value = await get('/projects'); packages.value = await get('/packages'); });
const headers = [
  { title: 'ยูนิต', key: 'unit_no', sortable: false }, ...(props.projectId ? [] : [{ title: 'โครงการ', key: 'project', sortable: false }]),
  { title: 'ประเภท', key: 'house_type', sortable: false }, { title: 'สถานะ', key: 'status', sortable: false }, { title: 'เจ้าของ', key: 'owner_name', sortable: false },
  { title: 'แพ็กเกจ', key: 'package', sortable: false }, { title: 'อุปกรณ์', key: 'devices', sortable: false, align: 'center' }, { title: '', key: 'act', sortable: false, align: 'end' },
];
const opts = (m) => Object.entries(m).map(([k, v]) => ({ title: v[0], value: k }));
</script>

<template>
  <v-card v-fit-rows="44" class="pa-4" :class="{ 'fill-card': big }">
    <v-row dense class="mb-1">
      <v-col cols="12" md="3"><v-text-field v-model="filters.q" prepend-inner-icon="mdi-magnify" label="ค้นหายูนิต / บ้านเลขที่ / มิเตอร์ / เจ้าของ" clearable density="compact" /></v-col>
      <v-col v-if="!projectId" cols="6" md="3"><v-select v-model="filters.projectId" :items="projects" item-title="name" item-value="id" label="โครงการ" clearable density="compact" /></v-col>
      <v-col cols="6" md="2"><v-select v-model="filters.status" :items="opts(HOUSE_STATUS)" label="สถานะบ้าน" clearable density="compact" /></v-col>
      <v-col cols="6" md="2"><v-select v-model="filters.packageId" :items="[{ title: 'ไม่มีแพ็กเกจ', value: 'none' }, ...packages.map((p) => ({ title: p.name, value: p.id }))]" label="แพ็กเกจ" clearable density="compact" /></v-col>
      <v-col cols="6" md="2"><v-select v-model="filters.owner" :items="[{ title: 'มีเจ้าของในระบบ', value: 'yes' }, { title: 'ยังไม่มีเจ้าของ', value: 'no' }]" label="เจ้าของ" clearable density="compact" /></v-col>
    </v-row>
    <v-data-table-server :style="big ? '--big-table-offset: 385px' : undefined" :class="['clickable-rows', { 'big-table': big, 'fit-screen': big }]" :headers="headers" :items="t.items.value" :items-length="t.total.value" :loading="t.loading.value"
      :items-per-page="t.options.value.itemsPerPage" :page="t.options.value.page" :items-per-page-options="[10, 20, 50, 100]" @update:options="t.load"
      @click:row="(e, { item }) => router.push(`/manage/houses/${item.id}`)">
      <template #item.unit_no="{ item }"><div class="font-weight-bold">{{ item.unit_no }}</div><div class="text-caption" style="opacity:.6">{{ item.zone || '' }} {{ item.house_no ? `· ${item.house_no}` : '' }}</div></template>
      <template #item.house_type="{ item }">{{ HOUSE_TYPE[item.house_type] }}<span v-if="Number(item.solar_kwp)" class="text-caption" style="opacity:.6"> · ☀ {{ item.solar_kwp }}kWp</span></template>
      <template #item.status="{ item }"><Chip :map="HOUSE_STATUS" :value="item.status" /></template>
      <template #item.owner_name="{ item }"><div>{{ item.owner_name || '-' }}</div><div class="text-caption" style="opacity:.6">{{ item.owner_phone || '' }}</div></template>
      <template #item.package="{ item }"><template v-if="item.package">{{ item.package }} <Chip :map="SUB_STATUS" :value="item.sub_status" size="x-small" /></template><span v-else style="opacity:.5">-</span></template>
      <template #item.devices="{ item }"><span v-if="item.devices" :class="item.devices_online < item.devices ? 'text-warning' : ''">{{ item.devices_online }}/{{ item.devices }}</span><span v-else style="opacity:.5">-</span></template>
      <template #item.act="{ item }"><v-btn icon="mdi-pencil" size="small" variant="text" @click.stop="editing = item; edit = true" /></template>
    </v-data-table-server>
  </v-card>
  <HouseForm v-model="edit" :house="editing" :project-id="projectId" @saved="t.load()" />
</template>

<style scoped>
/* หน้า บ้านทั้งหมด: ยืดกรอบตารางลงไปเกือบถึงขอบจอล่าง (เหมือนหน้าโครงการ) */
.fill-card { margin-bottom: -24px; }
</style>
