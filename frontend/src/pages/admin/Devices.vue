<script setup>
import { ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { get, isAdmin } from '../../api.js';
import { DEVICE, ago, dateTime } from '../../lib/format.js';
import { useServerTable } from '../../lib/useServerTable.js';
import PageHead from '../../components/PageHead.vue';
import { useLiveDevices } from '../../lib/realtime.js';

const router = useRouter();
const projects = ref([]);
const filters = ref({ q: '', kind: null, status: null, projectId: null });
const t = useServerTable('/manage/devices', filters, { size: 10 }); // เปิดหน้ามาแสดง 10 รายการเสมอ
const ready = ref(false);
useLiveDevices(() => { if (ready.value) t.load(); }); // อุปกรณ์บ้านไหนเปลี่ยนก็อัปเดตทันที
onMounted(async () => {
  projects.value = await get('/projects');
  if (!isAdmin() && projects.value.length) filters.value.projectId = projects.value[0].id; // นิติบุคคลต้องเลือกโครงการ
  ready.value = true;
});
const headers = [
  { title: 'อุปกรณ์', key: 'name', sortable: false }, { title: 'บ้าน', key: 'unit_no', sortable: false }, { title: 'รุ่น / Serial', key: 'model', sortable: false },
  { title: 'Firmware', key: 'firmware', sortable: false }, { title: 'IP', key: 'ip', sortable: false }, { title: 'สถานะ', key: 'status', sortable: false }, { title: 'ติดต่อล่าสุด', key: 'last_seen', sortable: false },
];
</script>
<template>
  <PageHead class="tight-head" title="อุปกรณ์" sub="กล้อง มิเตอร์ อินเวอร์เตอร์ และฮับในทุกบ้าน — ตรวจสอบเครื่องที่ออฟไลน์เพื่อส่งช่างบำรุงรักษา" />
  <v-card v-fit-rows="38" class="pa-4 fill-card">
    <v-row dense class="mb-2">
      <v-col cols="12" md="4"><v-text-field v-model="filters.q" prepend-inner-icon="mdi-magnify" label="ค้นหาชื่อ / Serial / รุ่น / ยูนิต" clearable density="compact" hide-details /></v-col>
      <v-col cols="6" md="3"><v-select v-model="filters.projectId" :items="projects" item-title="name" item-value="id" label="โครงการ" :clearable="isAdmin()" density="compact" hide-details /></v-col>
      <v-col cols="6" md="3"><v-select v-model="filters.kind" :items="Object.entries(DEVICE).map(([k, v]) => ({ title: v[0], value: k }))" label="ชนิด" clearable density="compact" hide-details /></v-col>
      <v-col cols="6" md="2"><v-select v-model="filters.status" :items="[{ title: 'ออนไลน์', value: 'online' }, { title: 'ออฟไลน์', value: 'offline' }]" label="สถานะ" clearable density="compact" hide-details /></v-col>
    </v-row>
    <v-data-table-server v-if="ready" style="--big-table-offset: 385px" :class="['clickable-rows big-table dev-table', 'fit-screen']"
      :headers="headers" :items="t.items.value" :items-length="t.total.value" :loading="t.loading.value"
      :items-per-page="t.options.value.itemsPerPage" :page="t.options.value.page" :items-per-page-options="[10, 20, 50, 100]" @update:options="t.load" @click:row="(e, { item }) => router.push(`/manage/houses/${item.house_id}`)">
      <template #item.name="{ item }"><div class="d-flex align-center ga-2"><v-icon :icon="DEVICE[item.kind][1]" color="primary" /><div><div class="font-weight-bold">{{ item.name }}</div><div class="text-caption" style="opacity:.6">{{ item.location || DEVICE[item.kind][0] }}</div></div></div></template>
      <template #item.unit_no="{ item }"><div>{{ item.unit_no }}</div><div class="text-caption" style="opacity:.6">{{ item.project }}</div></template>
      <template #item.model="{ item }"><div>{{ item.model || '-' }}</div><div class="text-caption" style="opacity:.6">{{ item.serial }}</div></template>
      <template #item.status="{ item }"><v-chip size="small" :color="item.status === 'online' ? 'success' : 'error'" variant="tonal">{{ item.status === 'online' ? 'ออนไลน์' : 'ออฟไลน์' }}</v-chip></template>
      <template #item.last_seen="{ item }"><span :title="dateTime(item.last_seen)">{{ item.last_seen ? ago(item.last_seen) : '-' }}</span></template>
    </v-data-table-server>
  </v-card>
</template>
<style scoped>
.tight-head { margin-bottom: 10px !important; }
.fill-card { margin-bottom: -24px; }
</style>
<style scoped>
/* แถวละ 2 บรรทัด (ชื่อ + รายละเอียด) แบบชิด ให้ 10 แถวพอดีจอเตี้ยของโน้ตบุ๊ก */
.dev-table :deep(.v-data-table__td) { line-height: 1.25; }
.dev-table :deep(.font-weight-bold) { line-height: 1.2; }
.dev-table :deep(.text-caption) { line-height: 1.15 !important; }
</style>
