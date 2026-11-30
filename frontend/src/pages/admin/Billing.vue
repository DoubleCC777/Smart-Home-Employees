<script setup>
import { ref, onMounted, computed } from 'vue';
import { get, post } from '../../api.js';
import { baht, baht0, date, period, INV_STATUS, PAY_METHOD } from '../../lib/format.js';
import { toast } from '../../lib/toast.js';
import { useServerTable } from '../../lib/useServerTable.js';
import PageHead from '../../components/PageHead.vue';
import StatCard from '../../components/StatCard.vue';
import Chart from '../../components/Chart.vue';
import Chip from '../../components/Chip.vue';

const curPeriod = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7);
const sum = ref(null); const projects = ref([]);
const filters = ref({ q: '', status: null, period: null, projectId: null });
const t = useServerTable('/admin/invoices', filters);
const gen = ref(false); const genPeriod = ref(curPeriod); const generating = ref(false);
const pay = ref(null); const payF = ref({ pay_method: 'transfer', pay_ref: '' });
const periods = computed(() => Array.from({ length: 12 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); const v = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; return { title: period(v), value: v }; }));
async function loadSum() { sum.value = await get('/admin/invoices/summary'); }
async function generate() {
  generating.value = true;
  try { const r = await post('/admin/invoices/generate', { period: genPeriod.value }); toast.ok(`ออกใบแจ้งหนี้ ${r.created} ใบ${r.skipped ? ` (มีอยู่แล้ว ${r.skipped})` : ''}`); gen.value = false; t.load(); loadSum(); }
  catch (e) { toast.err(e); } finally { generating.value = false; }
}
async function setStatus(i, status, extra = {}) {
  try { await post(`/admin/invoices/${i.id}/status`, { status, ...extra }); toast.ok('อัปเดตสถานะแล้ว'); pay.value = null; t.load(); loadSum(); } catch (e) { toast.err(e); }
}
onMounted(async () => { projects.value = await get('/projects'); loadSum(); });
const by = (k) => sum.value?.byStatus[k] || { n: 0, total: 0 };
const headers = [
  { title: 'เลขที่', key: 'no', sortable: false }, { title: 'งวด', key: 'period', sortable: false }, { title: 'บ้าน', key: 'unit_no', sortable: false }, { title: 'เจ้าของ', key: 'owner_name', sortable: false },
  { title: 'แพ็กเกจ', key: 'package_name', sortable: false }, { title: 'ยอดรวม', key: 'total', sortable: false, align: 'end' }, { title: 'ครบกำหนด', key: 'due_date', sortable: false },
  { title: 'สถานะ', key: 'status', sortable: false }, { title: '', key: 'act', sortable: false, align: 'end' },
];
</script>
<template>
  <PageHead title="การเงินและใบแจ้งหนี้" sub="ค่าบริการรายเดือนของบ้านที่สมัครแพ็กเกจ — ออกใบแจ้งหนี้ บันทึกรับชำระ และติดตามค้างชำระ">
    <v-btn color="primary" variant="elevated" prepend-icon="mdi-file-document-plus" @click="gen = true">ออกใบแจ้งหนี้ประจำเดือน</v-btn>
  </PageHead>
  <v-row v-if="sum">
    <v-col cols="6" md="3"><StatCard icon="mdi-check-decagram" label="รับชำระแล้ว (ทั้งหมด)" :value="baht0(by('paid').total)" :sub="`${by('paid').n} ใบ`" color="#3ddc97" /></v-col>
    <v-col cols="6" md="3"><StatCard icon="mdi-clock-outline" label="รอชำระ" :value="baht0(by('issued').total)" :sub="`${by('issued').n} ใบ`" color="#ffb347" /></v-col>
    <v-col cols="6" md="3"><StatCard icon="mdi-alert" label="ค้างชำระ (เลยกำหนด)" :value="baht0(by('overdue').total)" :sub="`${by('overdue').n} ใบ`" color="#ff5a5f" /></v-col>
    <v-col cols="6" md="3"><StatCard icon="mdi-cancel" label="ยกเลิก" :value="by('void').n" sub="ใบ" color="#90a4ae" /></v-col>
    <v-col cols="12"><v-card class="pa-5"><div class="section-title"><v-icon icon="mdi-chart-bar" color="primary" />รายได้ 12 เดือน</div>
      <Chart type="bar" :height="220" unit="บาท" stacked :labels="sum.months.map((m) => period(m.period))" :datasets="[{ label: 'ชำระแล้ว', data: sum.months.map((m) => m.paid), color: '#3ddc97' }, { label: 'ค้างรับ', data: sum.months.map((m) => m.outstanding), color: '#ff5a5f' }]" /></v-card></v-col>
  </v-row>
  <v-card class="pa-4 mt-4">
    <v-row dense class="mb-1">
      <v-col cols="12" md="3"><v-text-field v-model="filters.q" prepend-inner-icon="mdi-magnify" label="ค้นหาเลขที่ / ยูนิต / ชื่อ" clearable density="compact" /></v-col>
      <v-col cols="6" md="3"><v-select v-model="filters.projectId" :items="projects" item-title="name" item-value="id" label="โครงการ" clearable density="compact" /></v-col>
      <v-col cols="6" md="3"><v-select v-model="filters.period" :items="periods" label="งวด" clearable density="compact" /></v-col>
      <v-col cols="6" md="3"><v-select v-model="filters.status" :items="Object.entries(INV_STATUS).map(([k, v]) => ({ title: v[0], value: k }))" label="สถานะ" clearable density="compact" /></v-col>
    </v-row>
    <v-data-table-server :headers="headers" :items="t.items.value" :items-length="t.total.value" :loading="t.loading.value" :items-per-page="t.options.value.itemsPerPage" @update:options="t.load">
      <template #item.period="{ item }">{{ period(item.period) }}</template>
      <template #item.unit_no="{ item }"><div>{{ item.unit_no }}</div><div class="text-caption" style="opacity:.6">{{ item.project }}</div></template>
      <template #item.total="{ item }">{{ baht(item.total) }}</template>
      <template #item.due_date="{ item }">{{ date(item.due_date) }}</template>
      <template #item.status="{ item }"><Chip :map="INV_STATUS" :value="item.status" /><div v-if="item.status === 'paid'" class="text-caption" style="opacity:.6">{{ PAY_METHOD[item.pay_method] }} · {{ date(item.paid_at) }}</div></template>
      <template #item.act="{ item }">
        <v-btn icon="mdi-printer" size="small" variant="text" :to="`/invoice/${item.id}`" title="ดู/พิมพ์" />
        <v-menu><template #activator="{ props }"><v-btn v-bind="props" icon="mdi-dots-vertical" size="small" variant="text" /></template>
          <v-list density="compact">
            <v-list-item v-if="item.status !== 'paid'" prepend-icon="mdi-cash-check" title="บันทึกรับชำระ" @click="pay = item; payF = { pay_method: 'transfer', pay_ref: '' }" />
            <v-list-item v-if="item.status === 'paid'" prepend-icon="mdi-undo" title="ยกเลิกการรับชำระ" @click="setStatus(item, 'issued')" />
            <v-list-item v-if="item.status !== 'void'" prepend-icon="mdi-cancel" title="ยกเลิกใบแจ้งหนี้" base-color="error" @click="setStatus(item, 'void')" />
          </v-list></v-menu>
      </template>
    </v-data-table-server>
  </v-card>

  <v-dialog v-model="gen" max-width="440">
    <v-card class="pa-5">
      <div class="text-h6 font-weight-bold mb-3">ออกใบแจ้งหนี้ประจำเดือน</div>
      <div class="text-body-2 mb-4" style="opacity:.75">สร้างใบแจ้งหนี้ให้ทุกบ้านที่มีแพ็กเกจสถานะ "ใช้งาน" (บ้านที่ออกแล้วในงวดนี้จะข้าม) คิด VAT และวันครบกำหนดตามตั้งค่าระบบ</div>
      <v-select v-model="genPeriod" :items="periods" label="งวด" />
      <div class="d-flex justify-end ga-2 mt-5"><v-btn variant="text" @click="gen = false">ยกเลิก</v-btn><v-btn color="primary" variant="elevated" :loading="generating" @click="generate">ออกใบแจ้งหนี้</v-btn></div>
    </v-card>
  </v-dialog>
  <v-dialog :model-value="!!pay" max-width="440" @update:model-value="pay = null">
    <v-card v-if="pay" class="pa-5">
      <div class="text-h6 font-weight-bold mb-1">บันทึกรับชำระ</div>
      <div class="text-body-2 mb-4" style="opacity:.75">{{ pay.no }} · บ้าน {{ pay.unit_no }} · {{ baht(pay.total) }}</div>
      <v-select v-model="payF.pay_method" :items="Object.entries(PAY_METHOD).map(([k, v]) => ({ title: v, value: k }))" label="วิธีชำระ" />
      <v-text-field v-model="payF.pay_ref" label="เลขอ้างอิง / หมายเหตุ" class="mt-3" />
      <div class="d-flex justify-end ga-2 mt-5"><v-btn variant="text" @click="pay = null">ยกเลิก</v-btn><v-btn color="success" variant="elevated" @click="setStatus(pay, 'paid', payF)">ยืนยันรับชำระ</v-btn></div>
    </v-card>
  </v-dialog>
</template>
