<script setup>
import { ref } from 'vue';
import { dateTime } from '../../lib/format.js';
import { useServerTable } from '../../lib/useServerTable.js';
import PageHead from '../../components/PageHead.vue';

const filters = ref({ q: '', action: null, from: '', to: '' });
const t = useServerTable('/admin/audit', filters, { size: 50 });
const actions = ref([]);
const load = async (o) => { await t.load(o); };
const LABEL = { user: 'ผู้ใช้', project: 'โครงการ', house: 'บ้าน', device: 'อุปกรณ์', invoice: 'ใบแจ้งหนี้', package: 'แพ็กเกจ', subscription: 'แพ็กเกจบ้าน', membership: 'สมาชิกบ้าน', invitation: 'คำเชิญ', settings: 'ตั้งค่า', template: 'เทมเพลต', media: 'สื่อ', rules: 'กฎตรวจจับ', geofence: 'Geofence', line: 'LINE' };
const headers = [{ title: 'เวลา', key: 'at', sortable: false }, { title: 'ผู้ทำรายการ', key: 'actor', sortable: false }, { title: 'การกระทำ', key: 'action', sortable: false }, { title: 'เป้าหมาย', key: 'target', sortable: false }];
</script>
<template>
  <PageHead title="Audit log" sub="บันทึกการกระทำสำคัญทุกอย่างในระบบ (ตรวจสอบย้อนหลัง/PDPA)" />
  <v-card class="pa-4">
    <v-row dense class="mb-1">
      <v-col cols="12" md="4"><v-text-field v-model="filters.q" prepend-inner-icon="mdi-magnify" label="ค้นหาอีเมลผู้ทำ / เป้าหมาย" clearable density="compact" /></v-col>
      <v-col cols="6" md="3"><v-select v-model="filters.action" :items="Object.entries(LABEL).map(([k, v]) => ({ title: v, value: k }))" label="หมวด" clearable density="compact" /></v-col>
      <v-col cols="6" md="2"><v-text-field v-model="filters.from" type="date" label="ตั้งแต่" density="compact" /></v-col>
      <v-col cols="6" md="2"><v-text-field v-model="filters.to" type="date" label="ถึง" density="compact" /></v-col>
    </v-row>
    <v-data-table-server :headers="headers" :items="t.items.value" :items-length="t.total.value" :loading="t.loading.value" :items-per-page="t.options.value.itemsPerPage" @update:options="load">
      <template #item.at="{ item }">{{ dateTime(item.at) }}</template>
      <template #item.actor="{ item }"><div>{{ item.actor_name || '-' }}</div><div class="text-caption" style="opacity:.6">{{ item.actor }}</div></template>
      <template #item.action="{ item }"><v-chip size="small" variant="tonal">{{ LABEL[item.action.split('.')[0]] || item.action.split('.')[0] }}</v-chip> <code class="text-caption">{{ item.action }}</code></template>
      <template #item.target="{ item }"><code class="text-caption" style="opacity:.75">{{ item.target }}</code></template>
    </v-data-table-server>
  </v-card>
</template>
