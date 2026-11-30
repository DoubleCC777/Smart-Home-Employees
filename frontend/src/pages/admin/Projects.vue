<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { isAdmin } from '../../api.js';
import { PROJECT_STATUS } from '../../lib/format.js';
import { useServerTable } from '../../lib/useServerTable.js';
import PageHead from '../../components/PageHead.vue';
import Chip from '../../components/Chip.vue';
import ProjectForm from '../../components/ProjectForm.vue';

const router = useRouter();
const filters = ref({ q: '', status: null });
const t = useServerTable('/projects', filters);
const dlg = ref(false);
const headers = [
  { title: 'โครงการ', key: 'name', sortable: false }, { title: 'จังหวัด', key: 'province', sortable: false }, { title: 'สถานะ', key: 'status', sortable: false },
  { title: 'บ้านในระบบ', key: 'houses', sortable: false, align: 'end' }, { title: 'ส่งมอบแล้ว', key: 'handed_over', sortable: false, align: 'end' }, { title: 'สมัครบริการ', key: 'subscribed', sortable: false, align: 'end' },
];
</script>
<template>
  <PageHead title="โครงการ" :sub="isAdmin() ? 'ทุกโครงการในระบบ' : 'โครงการที่คุณสร้างหรือได้รับมอบหมาย'">
    <v-btn color="primary" variant="elevated" prepend-icon="mdi-plus" @click="dlg = true">สร้างโครงการ</v-btn>
  </PageHead>
  <v-card class="pa-4">
    <v-row dense class="mb-1">
      <v-col cols="12" md="5"><v-text-field v-model="filters.q" prepend-inner-icon="mdi-magnify" label="ค้นหาชื่อ / รหัส / จังหวัด / บริษัท" clearable density="compact" /></v-col>
      <v-col cols="6" md="3"><v-select v-model="filters.status" :items="Object.entries(PROJECT_STATUS).map(([k, v]) => ({ title: v[0], value: k }))" label="สถานะ" clearable density="compact" /></v-col>
    </v-row>
    <v-data-table-server class="clickable-rows" :headers="headers" :items="t.items.value" :items-length="t.total.value" :loading="t.loading.value"
      :items-per-page="t.options.value.itemsPerPage" @update:options="t.load" @click:row="(e, { item }) => router.push(`/manage/projects/${item.id}`)">
      <template #item.name="{ item }"><div class="d-flex align-center ga-3 py-2"><v-avatar color="primary" variant="tonal" rounded="lg">{{ item.code || item.name[0] }}</v-avatar>
        <div><div class="font-weight-bold">{{ item.name }}</div><div class="text-caption" style="opacity:.6">{{ item.company || item.created_by_name }}</div></div></div></template>
      <template #item.status="{ item }"><Chip :map="PROJECT_STATUS" :value="item.status" /></template>
      <template #item.houses="{ item }">{{ item.houses }}<span v-if="item.planned_units" style="opacity:.5"> / {{ item.planned_units }}</span></template>
      <template #item.subscribed="{ item }">{{ item.subscribed }} <span style="opacity:.5">({{ item.houses ? Math.round((item.subscribed / item.houses) * 100) : 0 }}%)</span></template>
    </v-data-table-server>
  </v-card>
  <ProjectForm v-model="dlg" @saved="(p) => router.push(`/manage/projects/${p.id}`)" />
</template>
