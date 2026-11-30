<script setup>
import { ref, onMounted } from 'vue';
import { api } from '../api.js';

const projects = ref([]);
const selected = ref(null);
const houses = ref([]);
const stats = ref(null);
const projectName = ref('');
const unit = ref('');
const qr = ref(null);

const loadProjects = async () => { projects.value = await api('/projects'); if (!selected.value && projects.value[0]) await open(projects.value[0]); };
async function addProject() { if (!projectName.value) return; await api('/projects', 'POST', { name: projectName.value }); projectName.value = ''; await loadProjects(); }
async function open(p) {
  selected.value = p;
  houses.value = await api(`/projects/${p.id}/houses`);
  stats.value = await api(`/projects/${p.id}/stats`);
}
async function addHouse() { if (!unit.value) return; await api(`/projects/${selected.value.id}/houses`, 'POST', { unit_no: unit.value }); unit.value = ''; await open(selected.value); }
async function handover(h) { qr.value = { unit: h.unit_no, ...(await api(`/houses/${h.id}/invitations`, 'POST', { role: 'owner', hours: 168 })) }; }
onMounted(loadProjects);
</script>

<template>
  <div class="page-title">โครงการและบ้าน</div>
  <div class="page-sub">นิติบุคคล / ผู้พัฒนา: สร้างโครงการ เพิ่มหน่วยบ้าน และออก QR ส่งมอบให้เจ้าของบ้าน</div>
  <v-row>
    <v-col cols="12" md="3">
      <v-card class="pa-4">
        <v-text-field v-model="projectName" label="ชื่อโครงการใหม่" append-inner-icon="mdi-plus-circle" @click:append-inner="addProject" @keyup.enter="addProject" hide-details class="mb-3" />
        <v-list nav bg-color="transparent">
          <v-list-item v-for="p in projects" :key="p.id" :title="p.name" prepend-icon="mdi-office-building" :active="selected?.id === p.id" rounded="lg" @click="open(p)" />
        </v-list>
      </v-card>
    </v-col>
    <v-col cols="12" md="9" v-if="selected">
      <v-row v-if="stats" dense class="mb-2">
        <v-col cols="6" md="3"><v-card class="stat"><div class="ico"><v-icon icon="mdi-home-group" /></div><div class="num">{{ stats.houses }}</div><div class="lbl">บ้านทั้งหมด</div></v-card></v-col>
        <v-col cols="6" md="3"><v-card class="stat"><div class="ico"><v-icon icon="mdi-key-check" /></div><div class="num">{{ stats.claimed }}</div><div class="lbl">รับมอบแล้ว</div></v-card></v-col>
        <v-col cols="6" md="3"><v-card class="stat"><div class="ico"><v-icon icon="mdi-lan-connect" /></div><div class="num">{{ stats.devicesOnline }}</div><div class="lbl">อุปกรณ์ออนไลน์</div></v-card></v-col>
        <v-col cols="6" md="3"><v-card class="stat"><div class="ico"><v-icon icon="mdi-lan-disconnect" /></div><div class="num">{{ stats.devicesOffline }}</div><div class="lbl">อุปกรณ์ออฟไลน์</div></v-card></v-col>
      </v-row>
      <v-card class="pa-4 mb-4">
        <v-text-field v-model="unit" label="เพิ่มบ้านเลขที่ / หน่วย" append-inner-icon="mdi-plus-circle" @click:append-inner="addHouse" @keyup.enter="addHouse" hide-details />
      </v-card>
      <v-table>
        <thead><tr><th>บ้านเลขที่</th><th>สมาชิก</th><th class="text-right">การจัดการ</th></tr></thead>
        <tbody>
          <tr v-for="h in houses" :key="h.id">
            <td class="font-weight-bold">{{ h.unit_no }}</td>
            <td><v-chip size="small" :color="Number(h.members) ? 'success' : 'grey'" variant="tonal">{{ h.members }} คน</v-chip></td>
            <td class="text-right">
              <v-btn size="small" variant="tonal" prepend-icon="mdi-qrcode" class="mr-2" @click="handover(h)">QR ส่งมอบ</v-btn>
              <v-btn size="small" variant="text" prepend-icon="mdi-open-in-new" :to="`/house/${h.id}`">เปิด</v-btn>
            </td>
          </tr>
        </tbody>
      </v-table>
    </v-col>
  </v-row>
  <v-dialog :model-value="!!qr" max-width="400" @update:model-value="qr = null">
    <v-card v-if="qr" class="pa-5 text-center">
      <div class="text-h6 font-weight-bold mb-3">QR ส่งมอบบ้าน {{ qr.unit }}</div>
      <img :src="qr.qr" width="300" alt="QR" style="border-radius:12px;background:#fff" />
      <div class="text-caption mt-3" style="opacity:.7">ใช้ได้ 1 ครั้ง หมดอายุใน 7 วัน · เจ้าของบ้านสแกนแล้วได้สิทธิ์ทันที</div>
      <v-btn class="mt-3" variant="text" @click="qr = null">ปิด</v-btn>
    </v-card>
  </v-dialog>
</template>
