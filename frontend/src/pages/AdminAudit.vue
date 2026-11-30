<script setup>
import { ref, onMounted } from 'vue';
import { api } from '../api.js';

const rows = ref([]);
onMounted(async () => { rows.value = await api('/admin/audit'); });
</script>

<template>
  <div class="page-title">Audit log</div>
  <div class="page-sub">การกระทำสำคัญ 200 รายการล่าสุด</div>
  <v-table density="compact">
    <thead><tr><th>เวลา</th><th>ผู้กระทำ</th><th>การกระทำ</th><th>เป้าหมาย</th></tr></thead>
    <tbody>
      <tr v-for="r in rows" :key="r.id">
        <td>{{ new Date(r.at).toLocaleString('th-TH') }}</td><td>{{ r.actor || '-' }}</td>
        <td><v-chip size="small" variant="tonal" color="secondary">{{ r.action }}</v-chip></td>
        <td class="text-caption" style="opacity:.7">{{ r.target }}</td>
      </tr>
    </tbody>
  </v-table>
</template>
