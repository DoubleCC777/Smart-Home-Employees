<script setup>
import { ref, onMounted, computed } from 'vue';
import { get, post } from '../../api.js';
import { baht, baht0, date, period, INV_STATUS, PAY_METHOD } from '../../lib/format.js';
import { toast } from '../../lib/toast.js';
import { useServerTable } from '../../lib/useServerTable.js';
import PageHead from '../../components/PageHead.vue';
import StatCard from '../../components/StatCard.vue';
import Chip from '../../components/Chip.vue';

const curPeriod = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7);
const sum = ref(null); const projects = ref([]);
const filters = ref({ q: '', status: null, period: null, projectId: null });
const t = useServerTable('/admin/invoices', filters, { size: 10 }); // เปิดหน้ามาแสดง 10 รายการเสมอ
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
// รายได้ 12 เดือนแบบอ่านง่าย: ช่องละเดือน บอกแค่ว่าเก็บครบแล้ว หรือยังค้างเท่าไร
const months = computed(() => {
  const ms = sum.value?.months || [];
  const max = Math.max(1, ...ms.map((m) => m.paid + m.outstanding));
  return ms.map((m) => {
    const total = m.paid + m.outstanding;
    const pct = total ? Math.round((m.paid / total) * 100) : 0;
    return { ...m, label: period(m.period), mon: period(m.period).split(' ')[0], total, pct, h: (total / max) * 100, paidH: total ? (m.paid / total) * 100 : 0 };
  });
});
const yearPaid = computed(() => months.value.reduce((a, m) => a + m.paid, 0));
const yearOut = computed(() => months.value.reduce((a, m) => a + m.outstanding, 0));
// กดช่องเดือน = กรองตารางใบแจ้งหนี้เฉพาะงวดนั้น · กดซ้ำ = ยกเลิกกรอง
const pickMonth = (p) => { filters.value.period = filters.value.period === p ? null : p; };
const by = (k) => sum.value?.byStatus[k] || { n: 0, total: 0 };
const headers = [
  { title: 'เลขที่', key: 'no', sortable: false }, { title: 'งวด', key: 'period', sortable: false }, { title: 'บ้าน', key: 'unit_no', sortable: false }, { title: 'เจ้าของ', key: 'owner_name', sortable: false },
  { title: 'แพ็กเกจ', key: 'package_name', sortable: false }, { title: 'ยอดรวม', key: 'total', sortable: false, align: 'end' }, { title: 'ครบกำหนด', key: 'due_date', sortable: false },
  { title: 'สถานะ', key: 'status', sortable: false }, { title: '', key: 'act', sortable: false, align: 'end' },
];
</script>
<template>
  <PageHead class="tight-head" title="การเงินและใบแจ้งหนี้" sub="ค่าบริการรายเดือนของบ้านที่สมัครแพ็กเกจ — ออกใบแจ้งหนี้ บันทึกรับชำระ และติดตามค้างชำระ">
    <v-btn color="primary" variant="elevated" prepend-icon="mdi-file-document-plus" @click="gen = true">ออกใบแจ้งหนี้ประจำเดือน</v-btn>
  </PageHead>
  <!-- ตัวเลขสรุป 2x2 ด้านซ้าย + กราฟด้านขวา ให้ทั้งหน้า (รวมตาราง 10 แถว) อยู่ในจอเดียว -->
  <v-row v-if="sum" dense class="top-row">
    <v-col cols="12" md="5"><v-row dense class="mini-stats">
    <v-col cols="6"><StatCard icon="mdi-check-decagram" label="รับชำระแล้ว (ทั้งหมด)" :value="baht0(by('paid').total)" :sub="`${by('paid').n} ใบ`" color="#3ddc97" /></v-col>
    <v-col cols="6"><StatCard icon="mdi-clock-outline" label="รอชำระ" :value="baht0(by('issued').total)" :sub="`${by('issued').n} ใบ`" color="#ffb347" /></v-col>
    <v-col cols="6"><StatCard icon="mdi-alert" label="ค้างชำระ (เลยกำหนด)" :value="baht0(by('overdue').total)" :sub="`${by('overdue').n} ใบ`" color="#ff5a5f" /></v-col>
    <v-col cols="6"><StatCard icon="mdi-cancel" label="ยกเลิก" :value="by('void').n" sub="ใบ" color="#90a4ae" /></v-col>
    </v-row></v-col>
    <v-col cols="12" md="7"><v-card class="rev-card h-100 d-flex flex-column">
      <div class="d-flex align-center flex-wrap ga-3 mb-2">
        <div class="section-title mb-0"><v-icon icon="mdi-chart-bar" color="primary" />รายได้ 12 เดือน</div>
        <v-spacer />
        <span class="rev-key"><i style="background:#3ddc97" />เก็บแล้ว <b>{{ baht0(yearPaid) }}</b></span>
        <span class="rev-key"><i style="background:#ff5a5f" />ยังค้าง <b style="color:#ff5a5f">{{ baht0(yearOut) }}</b></span>
      </div>
      <!-- แต่ละเดือน: เก็บครบ = เขียว "ครบ" · ยังค้าง = แดง พร้อมยอดที่ค้าง (ชี้ค้างไว้ดูรายละเอียด) -->
      <div class="rev">
        <div v-for="m in months" :key="m.period" class="rev-tile" :class="[m.outstanding > 0 ? 'due' : 'ok', { sel: filters.period === m.period }]" role="button" tabindex="0" @click="pickMonth(m.period)" @keydown.enter="pickMonth(m.period)" :title="`${m.label} · เก็บแล้ว ${baht0(m.paid)} · ค้าง ${baht0(m.outstanding)}`">
          <div class="rev-mon">{{ m.mon }}</div>
          <div class="rev-val"><template v-if="m.outstanding > 0"><v-icon icon="mdi-alert-circle" size="15" /> {{ baht0(m.outstanding) }}</template><template v-else><v-icon icon="mdi-check-circle" size="15" /> ครบ</template></div>
        </div>
      </div>
    </v-card></v-col>
  </v-row>
  <v-card v-fit-rows="34" class="pa-4 pb-1 mt-2 fill-card">
    <v-row dense class="mb-0 bill-filters">
      <v-col cols="12" md="3"><v-text-field v-model="filters.q" prepend-inner-icon="mdi-magnify" label="ค้นหาเลขที่ / ยูนิต / ชื่อ" clearable density="compact" hide-details /></v-col>
      <v-col cols="6" md="3"><v-select v-model="filters.projectId" :items="projects" item-title="name" item-value="id" label="โครงการ" clearable density="compact" hide-details /></v-col>
      <v-col cols="6" md="3"><v-select v-model="filters.period" :items="periods" label="งวด" clearable density="compact" hide-details /></v-col>
      <v-col cols="6" md="3"><v-select v-model="filters.status" :items="Object.entries(INV_STATUS).map(([k, v]) => ({ title: v[0], value: k }))" label="สถานะ" clearable density="compact" hide-details /></v-col>
    </v-row>
    <v-data-table-server style="--big-table-offset: 600px" :class="['big-table', 'fit-screen']" :headers="headers" :items="t.items.value" :items-length="t.total.value" :loading="t.loading.value" :items-per-page="t.options.value.itemsPerPage" :page="t.options.value.page" :items-per-page-options="[10, 20, 50, 100]" @update:options="t.load">
      <template #item.period="{ item }">{{ period(item.period) }}</template>
      <template #item.unit_no="{ item }"><span class="text-no-wrap">{{ item.unit_no }} <span class="text-caption" style="opacity:.6">· {{ item.project }}</span></span></template>
      <template #item.total="{ item }">{{ baht(item.total) }}</template>
      <template #item.due_date="{ item }">{{ date(item.due_date) }}</template>
      <template #item.status="{ item }"><span class="text-no-wrap"><Chip :map="INV_STATUS" :value="item.status" /><span v-if="item.status === 'paid'" class="text-caption ml-2" style="opacity:.6">{{ PAY_METHOD[item.pay_method] }} · {{ date(item.paid_at) }}</span></span></template>
      <template #item.act="{ item }">
        <v-btn icon="mdi-printer" size="small" density="comfortable" variant="text" :to="`/invoice/${item.id}`" title="ดู/พิมพ์" />
        <v-menu><template #activator="{ props }"><v-btn v-bind="props" icon="mdi-dots-vertical" size="small" density="comfortable" variant="text" /></template>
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
<style scoped>
.tight-head { margin-bottom: 8px !important; }
.fill-card { margin-bottom: -32px; }
.top-row .section-title { margin-bottom: 0; }
/* รายได้ 12 เดือน: ช่องละเดือน เขียว = เก็บครบ แดง = ยังค้าง */
.rev-key { display: inline-flex; align-items: center; gap: 6px; font-size: 0.95rem; color: var(--muted); }
.rev-key i { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
.rev-key b { color: var(--text); font-weight: 700; }
.rev { flex: 1; display: grid; grid-template-columns: repeat(6, 1fr); grid-auto-rows: 1fr; gap: 6px; }
.rev-card { padding: 12px 16px; }
.bill-filters { margin-top: -4px; }
.rev-tile { border-radius: 12px; padding: 6px 8px 6px 10px; display: flex; flex-direction: column; justify-content: center; min-width: 0; cursor: pointer; user-select: none; border: 2px solid transparent; transition: background .15s, border-color .15s, transform .15s; }
.rev-tile.ok:hover { background: rgba(61, 220, 151, 0.26); }
.rev-tile.due:hover { background: rgba(255, 90, 95, 0.3); }
.rev-tile:active { transform: scale(0.97); }
/* เดือนที่กำลังกรองอยู่ */
.rev-tile.ok.sel { background: rgba(61, 220, 151, 0.3); border-color: #3ddc97; }
.rev-tile.due.sel { background: rgba(255, 90, 95, 0.32); border-color: #ff5a5f; }
.rev-tile.ok { background: rgba(61, 220, 151, 0.12); color: #2bb37a; }
.rev-tile.due { background: rgba(255, 90, 95, 0.14); color: #ff5a5f; }
.rev-mon { font-size: 1.08rem; font-weight: 700; color: var(--text); line-height: 1.2; }
.rev-val { font-size: 0.92rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.25; }
/* การ์ดตัวเลขแบบย่อ (2x2) */
.mini-stats :deep(.stat) { padding: 9px 16px !important; }
.mini-stats :deep(.stat .num) { white-space: nowrap; font-size: clamp(1.2rem, 0.5rem + 1.1vw, 1.7rem) !important; margin-top: 4px !important; line-height: 1.2; }
.mini-stats :deep(.stat .top) { margin-bottom: 2px; }
.mini-stats :deep(.stat .ico) { width: 28px; height: 28px; }
.mini-stats :deep(.stat .lbl) { font-size: 0.95rem; }
/* จำนวนใบอยู่บรรทัดเดียวกับยอดเงิน ประหยัดความสูงให้ทั้งหน้าไม่ต้องเลื่อน */
.mini-stats :deep(.stat .num) { display: inline-block; vertical-align: baseline; }
.mini-stats :deep(.stat .sub) { display: inline-block; margin: 0 0 0 10px !important; }
</style>
