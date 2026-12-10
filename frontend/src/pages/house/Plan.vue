<script setup>
import { ref, inject, onMounted } from 'vue';
import { get } from '../../api.js';
import { baht, date, period, INV_STATUS, SUB_STATUS } from '../../lib/format.js';
import Chip from '../../components/Chip.vue';

const { id } = inject('house');
const sub = ref(null); const invoices = ref([]);
onMounted(async () => { [sub.value, invoices.value] = await Promise.all([get(`/houses/${id}/subscription`), get(`/houses/${id}/invoices`)]); });
</script>
<template>
  <v-row>
    <v-col cols="12" md="5">
      <v-card class="pa-5">
        <div class="section-title"><v-icon icon="mdi-package-variant-closed" color="primary" />แพ็กเกจปัจจุบัน</div>
        <template v-if="sub">
          <div class="d-flex align-center ga-2"><div class="text-h5 font-weight-black">{{ sub.package }}</div><Chip :map="SUB_STATUS" :value="sub.status" /></div>
          <div class="text-h6 mt-1">{{ baht(sub.price_month) }} <span class="text-body-2" style="opacity:.6">/ เดือน (ก่อน VAT)</span></div>
          <div class="text-body-2 mt-1" style="opacity:.7">เริ่มใช้ {{ date(sub.started_at) }} · รอบปัจจุบันถึง {{ date(sub.expires_at) }}</div>
          <div v-if="sub.next_bill" class="text-body-2 mt-1"><v-icon icon="mdi-calendar-sync" size="16" color="primary" /> ออกบิลอัตโนมัติ ครั้งถัดไป <b>{{ date(sub.next_bill) }}</b></div>
          <v-list density="compact" bg-color="transparent" class="mt-2">
            <v-list-item v-for="f in sub.features" :key="f" prepend-icon="mdi-check-circle" :title="f" base-color="success" />
          </v-list>
        </template>
        <div v-else style="opacity:.7">ยังไม่มีแพ็กเกจ — ติดต่อนิติบุคคลหรือผู้ให้บริการ</div>
      </v-card>
    </v-col>
    <v-col cols="12" md="7">
      <v-card class="pa-4">
        <div class="section-title px-1"><v-icon icon="mdi-receipt-text" color="secondary" />ใบแจ้งหนี้</div>
        <v-table density="comfortable">
          <thead><tr><th>เลขที่</th><th>งวด</th><th class="text-right">ยอดรวม</th><th>ครบกำหนด</th><th>สถานะ</th><th /></tr></thead>
          <tbody>
            <tr v-for="i in invoices" :key="i.id"><td>{{ i.no }}<div v-if="i.kind === 'service'" class="text-caption" style="opacity:.65">{{ i.description }}</div></td><td>{{ period(i.period) }}</td><td class="text-right">{{ baht(i.total) }}</td><td>{{ date(i.due_date) }}</td><td><Chip :map="INV_STATUS" :value="i.status" /></td>
              <td><v-btn size="small" variant="text" icon="mdi-printer" :to="`/invoice/${i.id}`" title="ดู/พิมพ์" /></td></tr>
            <tr v-if="!invoices.length"><td colspan="6" class="text-center" style="opacity:.6">ยังไม่มีใบแจ้งหนี้</td></tr>
          </tbody>
        </v-table>
      </v-card>
    </v-col>
  </v-row>
</template>
