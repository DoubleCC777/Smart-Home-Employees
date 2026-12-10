<script setup>
import { ref, computed, onMounted } from 'vue';
import { get } from '../api.js';
import { baht, date, period, INV_STATUS, PAY_METHOD } from '../lib/format.js';
import PageHead from '../components/PageHead.vue';
import Chip from '../components/Chip.vue';
import Empty from '../components/Empty.vue';

// ใบแจ้งหนี้ของทุกบ้านที่ฉันเป็นเจ้าของบ้าน — ออกอัตโนมัติทุกเดือนตามวันที่เริ่มใช้แพ็กเกจ + ใบค่าบริการอื่นที่แอดมินออกให้
const list = ref([]); const subs = ref({}); const loading = ref(true);
const tab = ref('unpaid');
onMounted(async () => {
  try {
    list.value = await get('/me/invoices');
    const houses = [...new Set(list.value.map((i) => i.house_id))];
    const mine = (await get('/me/houses')).filter((h) => h.status === 'active' && h.role === 'owner');
    for (const h of mine) if (!houses.includes(h.id)) houses.push(h.id);
    const rows = await Promise.all(houses.map((id) => get(`/houses/${id}/subscription`).then((s) => [id, s]).catch(() => [id, null])));
    subs.value = Object.fromEntries(rows.map(([id, s]) => [id, { ...s, unit_no: mine.find((h) => h.id === id)?.unit_no || list.value.find((i) => i.house_id === id)?.unit_no }]));
  } finally { loading.value = false; }
});
const unpaid = computed(() => list.value.filter((i) => ['issued', 'overdue'].includes(i.status)));
const shown = computed(() => (tab.value === 'unpaid' ? unpaid.value : tab.value === 'paid' ? list.value.filter((i) => i.status === 'paid') : list.value));
const due = computed(() => unpaid.value.reduce((a, i) => a + Number(i.total), 0));
const overdue = computed(() => unpaid.value.filter((i) => i.status === 'overdue').length);
const item = (i) => (i.kind === 'service' ? i.description : `ค่าแพ็กเกจ ${i.package_name}`);
const plans = computed(() => Object.entries(subs.value).filter(([, s]) => s?.package));
</script>

<template>
  <PageHead title="ใบแจ้งหนี้" sub="ค่าบริการของบ้านที่คุณเป็นเจ้าของ — ออกให้อัตโนมัติทุกเดือนตรงกับวันที่เริ่มใช้แพ็กเกจ" />
  <v-row>
    <v-col cols="12" md="4">
      <v-card class="pa-5 mb-4">
        <div class="text-body-2" style="opacity:.7">ยอดค้างชำระ</div>
        <div class="text-h4 font-weight-black" :class="due ? 'text-primary' : ''">{{ baht(due) }}</div>
        <div class="text-body-2 mt-1" style="opacity:.75">{{ unpaid.length ? `${unpaid.length} ใบรอชำระ` : 'ไม่มีบิลค้างชำระ' }}<span v-if="overdue" class="text-error"> · เกินกำหนด {{ overdue }} ใบ</span></div>
      </v-card>
      <v-card v-for="[hid, s] in plans" :key="hid" class="pa-5 mb-4">
        <div class="section-title"><v-icon icon="mdi-package-variant-closed" color="primary" />บ้าน {{ s.unit_no }}</div>
        <div class="d-flex align-baseline ga-2"><b class="text-h6">{{ s.package }}</b><span class="text-body-2" style="opacity:.7">{{ baht(s.price_month) }}/เดือน (ก่อน VAT)</span></div>
        <div class="text-body-2 mt-1" style="opacity:.75">เริ่มใช้ {{ date(s.started_at) }}</div>
        <div v-if="s.next_bill" class="text-body-2 mt-1"><v-icon icon="mdi-calendar-sync" size="16" color="primary" /> บิลถัดไป <b>{{ date(s.next_bill) }}</b></div>
        <div v-else class="text-body-2 mt-1" style="opacity:.6">ยังไม่มีการเรียกเก็บรายเดือน</div>
      </v-card>
    </v-col>
    <v-col cols="12" md="8">
      <v-card class="pa-4">
        <v-tabs v-model="tab" color="primary" density="compact" class="mb-2">
          <v-tab value="unpaid">รอชำระ ({{ unpaid.length }})</v-tab><v-tab value="paid">ชำระแล้ว</v-tab><v-tab value="all">ทั้งหมด</v-tab>
        </v-tabs>
        <v-table density="comfortable">
          <thead><tr><th>เลขที่</th><th>บ้าน</th><th>รายการ</th><th>งวด</th><th class="text-right">ยอดรวม</th><th>ครบกำหนด</th><th>สถานะ</th><th /></tr></thead>
          <tbody>
            <tr v-for="i in shown" :key="i.id">
              <td>{{ i.no }}</td><td>{{ i.unit_no }}</td><td class="text-truncate" style="max-width:200px" :title="item(i)">{{ item(i) }}</td>
              <td>{{ period(i.period) }}</td><td class="text-right">{{ baht(i.total) }}</td>
              <td>{{ i.status === 'paid' ? `ชำระ ${date(i.paid_at)}` : date(i.due_date) }}<div v-if="i.status === 'paid' && i.pay_method" class="text-caption" style="opacity:.6">{{ PAY_METHOD[i.pay_method] }}</div></td>
              <td><Chip :map="INV_STATUS" :value="i.status" /></td>
              <td><v-btn size="small" variant="text" icon="mdi-printer" :to="`/invoice/${i.id}`" :title="i.status === 'paid' ? 'ดู/พิมพ์ใบเสร็จ' : 'ดู/พิมพ์ใบแจ้งหนี้'" /></td>
            </tr>
          </tbody>
        </v-table>
        <Empty v-if="!loading && !shown.length" icon="mdi-receipt-text-check-outline" :title="tab === 'unpaid' ? 'ไม่มีบิลค้างชำระ' : 'ยังไม่มีใบแจ้งหนี้'" text="เมื่อถึงวันตัดรอบ ใบแจ้งหนี้จะขึ้นที่นี่ และแจ้งเตือนไปยังคุณ" />
      </v-card>
    </v-col>
  </v-row>
</template>
