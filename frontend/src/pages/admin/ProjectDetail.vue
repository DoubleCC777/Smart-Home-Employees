<script setup>
import { ref, onMounted, computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { get, post, del, isAdmin } from '../../api.js';
import { HOUSE_STATUS, HOUSE_TYPE, PROJECT_STATUS } from '../../lib/format.js';
import { toast } from '../../lib/toast.js';
import PageHead from '../../components/PageHead.vue';
import StatCard from '../../components/StatCard.vue';
import Chip from '../../components/Chip.vue';
import Chart from '../../components/Chart.vue';
import HouseTable from '../../components/HouseTable.vue';
import HouseForm from '../../components/HouseForm.vue';
import ProjectForm from '../../components/ProjectForm.vue';
import Confirm from '../../components/Confirm.vue';

const route = useRoute(); const router = useRouter();
const id = route.params.id;
const p = ref(null); const table = ref(null);
const editP = ref(false); const addH = ref(false); const bulk = ref(false); const bulkF = ref({ prefix: 'A-', from: 1, to: 20, pad: 2, zone: '', house_type: 'detached' });
const staffDlg = ref(false); const managers = ref([]); const staffF = ref({ user_id: null, title: '' }); const delDlg = ref(false);
async function load() { p.value = await get(`/projects/${id}`); }
async function runBulk() { try { const r = await post(`/projects/${id}/houses/bulk`, bulkF.value); toast.ok(`สร้าง ${r.created} หลัง${r.skipped ? ` (ข้าม ${r.skipped} ที่มีอยู่แล้ว)` : ''}`); bulk.value = false; await load(); table.value?.reload(); } catch (e) { toast.err(e); } }
async function openStaff() { managers.value = await get('/admin/managers'); staffDlg.value = true; }
async function addStaff() { try { p.value.staff = await post(`/projects/${id}/staff`, staffF.value); staffDlg.value = false; toast.ok('เพิ่มผู้ดูแลแล้ว'); } catch (e) { toast.err(e); } }
async function removeStaff(u) { p.value.staff = await del(`/projects/${id}/staff/${u.id}`); }
async function removeProject() { try { await del(`/projects/${id}`); router.push('/manage/projects'); } catch (e) { toast.err(e); delDlg.value = false; } }
const preview = computed(() => { const b = bulkF.value; const f = (n) => `${b.prefix}${String(n).padStart(b.pad, '0')}`; return `${f(b.from)}, ${f(Number(b.from) + 1)} … ${f(b.to)} (${Math.max(0, b.to - b.from + 1)} หลัง)`; });
onMounted(load);
</script>

<template>
  <template v-if="p">
    <PageHead :title="p.name" :sub="`${p.company || ''} ${p.province ? `· ${p.province}` : ''}`" back="/manage/projects">
      <Chip :map="PROJECT_STATUS" :value="p.status" size="default" />
      <v-btn variant="tonal" prepend-icon="mdi-pencil" @click="editP = true">แก้ไข</v-btn>
      <v-btn v-if="isAdmin()" variant="text" color="error" icon="mdi-delete" title="ลบโครงการ" @click="delDlg = true" />
    </PageHead>
    <v-row>
      <v-col cols="6" md="3"><StatCard icon="mdi-home-group" label="บ้านในระบบ" :value="p.stats.houses" :sub="p.planned_units ? `จากแผน ${p.planned_units} ยูนิต` : ''" /></v-col>
      <v-col cols="6" md="3"><StatCard icon="mdi-key-chain" label="มีเจ้าของในระบบ" :value="p.stats.claimed" :sub="`${p.stats.houses ? Math.round((p.stats.claimed / p.stats.houses) * 100) : 0}% ของบ้านทั้งหมด`" color="#3ddc97" /></v-col>
      <v-col cols="6" md="3"><StatCard icon="mdi-package-variant" label="สมัครบริการ" :value="p.stats.subscribed" color="#ffb347" /></v-col>
      <v-col cols="6" md="3"><StatCard icon="mdi-lan-connect" label="อุปกรณ์ออนไลน์" :value="`${p.stats.devicesOnline}/${p.stats.devicesOnline + p.stats.devicesOffline}`" color="#6cb6ff" /></v-col>
    </v-row>
    <v-row>
      <v-col cols="12" md="4">
        <v-card class="pa-5 h-100">
          <div class="section-title"><v-icon icon="mdi-information" color="primary" />ข้อมูลโครงการ</div>
          <div class="kv"><div>รหัส</div><div>{{ p.code || '-' }}</div><div>ที่อยู่</div><div>{{ p.address || '-' }}</div><div>โทร</div><div>{{ p.phone || '-' }}</div><div>พิกัด</div><div>{{ p.lat ? `${p.lat}, ${p.lng}` : '-' }}</div><div>สร้างโดย</div><div>{{ p.created_by_name }}</div></div>
        </v-card>
      </v-col>
      <v-col cols="12" md="4">
        <v-card class="pa-5 h-100">
          <div class="section-title"><v-icon icon="mdi-chart-donut" color="info" />สถานะบ้าน</div>
          <Chart type="doughnut" :height="170" unit="หลัง" :labels="p.stats.byStatus.map((x) => HOUSE_STATUS[x.status]?.[0])" :datasets="[{ data: p.stats.byStatus.map((x) => x.n) }]" />
        </v-card>
      </v-col>
      <v-col cols="12" md="4">
        <v-card class="pa-5 h-100">
          <div class="section-title"><v-icon icon="mdi-account-tie" color="secondary" />นิติบุคคล / ผู้ดูแล<v-spacer /><v-btn v-if="isAdmin()" size="small" variant="tonal" icon="mdi-plus" @click="openStaff" /></div>
          <div v-for="s in p.staff" :key="s.id" class="d-flex align-center ga-2 py-1">
            <v-avatar size="32" color="secondary" variant="tonal">{{ s.name[0] }}</v-avatar>
            <div class="mr-auto"><div class="text-body-2 font-weight-bold">{{ s.name }}</div><div class="text-caption" style="opacity:.6">{{ s.title || s.email }}</div></div>
            <v-btn v-if="isAdmin()" icon="mdi-close" size="x-small" variant="text" @click="removeStaff(s)" />
          </div>
          <div v-if="!p.staff.length" class="text-caption" style="opacity:.6">ผู้สร้างโครงการ: {{ p.created_by_name }}</div>
        </v-card>
      </v-col>
    </v-row>
    <div class="d-flex align-center mt-6 mb-3"><div class="section-title mb-0 mr-auto"><v-icon icon="mdi-home-group" color="primary" />บ้านในโครงการ</div>
      <v-btn variant="tonal" prepend-icon="mdi-plus-box-multiple" class="mr-2" @click="bulk = true">สร้างหลายหลัง</v-btn>
      <v-btn color="primary" variant="elevated" prepend-icon="mdi-plus" @click="addH = true">เพิ่มบ้าน</v-btn></div>
    <HouseTable ref="table" :project-id="id" />
    <HouseForm v-model="addH" :project-id="id" @saved="load(); table?.reload()" />
    <ProjectForm v-model="editP" :project="p" @saved="load" />

    <v-dialog v-model="bulk" max-width="520">
      <v-card class="pa-5">
        <div class="text-h6 font-weight-bold mb-4">สร้างบ้านหลายหลังพร้อมกัน</div>
        <v-row dense>
          <v-col cols="4"><v-text-field v-model="bulkF.prefix" label="คำนำหน้า" /></v-col>
          <v-col cols="4"><v-text-field v-model.number="bulkF.from" type="number" label="ตั้งแต่เลข" /></v-col>
          <v-col cols="4"><v-text-field v-model.number="bulkF.to" type="number" label="ถึงเลข" /></v-col>
          <v-col cols="4"><v-text-field v-model.number="bulkF.pad" type="number" label="จำนวนหลัก" /></v-col>
          <v-col cols="4"><v-text-field v-model="bulkF.zone" label="โซน" /></v-col>
          <v-col cols="4"><v-select v-model="bulkF.house_type" :items="Object.entries(HOUSE_TYPE).map(([k, v]) => ({ title: v, value: k }))" label="ประเภท" /></v-col>
        </v-row>
        <div class="text-body-2 mt-3" style="opacity:.75">ตัวอย่าง: {{ preview }}</div>
        <div class="d-flex justify-end ga-2 mt-5"><v-btn variant="text" @click="bulk = false">ยกเลิก</v-btn><v-btn color="primary" variant="elevated" @click="runBulk">สร้าง</v-btn></div>
      </v-card>
    </v-dialog>
    <v-dialog v-model="staffDlg" max-width="460">
      <v-card class="pa-5">
        <div class="text-h6 font-weight-bold mb-4">มอบหมายผู้ดูแลโครงการ</div>
        <v-autocomplete v-model="staffF.user_id" :items="managers" :item-title="(u) => `${u.name} (${u.email})`" item-value="id" label="ผู้ใช้บทบาทนิติบุคคล/ผู้พัฒนา" />
        <v-text-field v-model="staffF.title" label="ตำแหน่ง" class="mt-3" placeholder="เช่น ผู้จัดการนิติบุคคล" />
        <div class="d-flex justify-end ga-2 mt-5"><v-btn variant="text" @click="staffDlg = false">ยกเลิก</v-btn><v-btn color="primary" variant="elevated" :disabled="!staffF.user_id" @click="addStaff">เพิ่ม</v-btn></div>
      </v-card>
    </v-dialog>
    <Confirm v-model="delDlg" title="ลบโครงการ" text="ลบได้เฉพาะโครงการที่ยังไม่มีบ้าน" confirm-text="ลบ" @confirm="removeProject" />
  </template>
</template>
