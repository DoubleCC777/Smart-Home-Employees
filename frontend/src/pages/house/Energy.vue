<script setup>
import { ref, inject, computed, onMounted, watch } from 'vue';
import { get, post } from '../../api.js';
import { num, baht, baht0, period } from '../../lib/format.js';
import { toast } from '../../lib/toast.js';
import StatCard from '../../components/StatCard.vue';
import Chart from '../../components/Chart.vue';
import Empty from '../../components/Empty.vue';

const { id, role } = inject('house');
const d = ref(null); const loading = ref(false);
const today = new Date(Date.now() + 7 * 3600e3).toISOString();
const month = ref(today.slice(0, 7)); const day = ref(today.slice(0, 10)); const range = ref(30);
async function load() {
  loading.value = true;
  try { d.value = await get(`/houses/${id}/energy`, { month: month.value, day: day.value, range: range.value }); } catch (e) { toast.err(e); } finally { loading.value = false; }
}
async function demo() { try { await post(`/houses/${id}/energy/demo`); toast.ok('สร้างข้อมูลตัวอย่างแล้ว'); await load(); } catch (e) { toast.err(e); } }
watch([month, day, range], load);
onMounted(load);
const m = computed(() => d.value?.month);
const months = computed(() => Array.from({ length: 12 }, (_, i) => { const x = new Date(); x.setDate(1); x.setMonth(x.getMonth() - i); const v = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; return { title: period(v), value: v }; }));
const diffPrev = computed(() => {
  if (!m.value || !d.value.prevMonth.bill?.total) return null;
  const pct = Math.round(((m.value.actual.total - d.value.prevMonth.bill.total) / d.value.prevMonth.bill.total) * 100);
  return pct;
});
const rows = (b) => [['ค่าพลังงานไฟฟ้า', b.energy], ['ค่าบริการรายเดือน', b.service], [`ค่า Ft (${d.value.tariff.ft} บาท/หน่วย)`, b.ft], [`ภาษีมูลค่าเพิ่ม ${d.value.tariff.vatPct}%`, b.vat]];
</script>

<template>
  <div class="d-flex flex-wrap align-center ga-3 mb-4">
    <v-select v-model="month" :items="months" label="เดือน" density="compact" style="max-width:180px" />
    <v-btn-toggle v-model="range" mandatory density="compact" variant="outlined" rounded="lg" divided>
      <v-btn :value="30">30 วัน</v-btn><v-btn :value="90">90 วัน</v-btn>
    </v-btn-toggle>
    <v-progress-circular v-if="loading" indeterminate size="22" color="primary" />
    <v-spacer />
    <v-chip v-if="d" variant="tonal" prepend-icon="mdi-information-outline">อัตรา{{ d.house.tariff === 'tou' ? ' TOU' : 'ปกติ (ก้าวหน้า)' }} · Ft {{ d.tariff.ft }} · โซลาร์ {{ d.house.solarKwp }} kWp</v-chip>
  </div>

  <v-card v-if="d && !d.hasData" class="pa-4">
    <Empty icon="mdi-meter-electric" title="ยังไม่มีข้อมูลจากมิเตอร์" text="เชื่อมมิเตอร์อัจฉริยะ/อินเวอร์เตอร์ผ่านกล่อง Edge เพื่อเก็บข้อมูลรายชั่วโมง">
      <v-btn v-if="role === 'owner'" color="primary" variant="tonal" @click="demo">สร้างข้อมูลตัวอย่าง 120 วัน</v-btn>
    </Empty>
  </v-card>

  <template v-else-if="d">
    <v-row>
      <v-col cols="6" md="4" xl="2"><StatCard icon="mdi-cash-clock" :label="m.isCurrent ? 'ค่าไฟคาดการณ์เดือนนี้' : 'ค่าไฟเดือนนี้'" :value="baht0(m.actual.total)" :sub="diffPrev === null ? '' : `${diffPrev > 0 ? '▲' : '▼'} ${Math.abs(diffPrev)}% จากเดือนก่อน`" color="#ff6a3d" /></v-col>
      <v-col cols="6" md="4" xl="2"><StatCard icon="mdi-transmission-tower" label="ซื้อไฟจากการไฟฟ้า" :value="`${num(m.isCurrent ? m.projectedUnits : m.monthToDate.grid)} หน่วย`" :sub="m.isCurrent ? `ถึงวันนี้ ${num(m.monthToDate.grid)} หน่วย` : ''" color="#6cb6ff" /></v-col>
      <v-col cols="6" md="4" xl="2"><StatCard icon="mdi-home-lightning-bolt" label="ใช้ไฟทั้งหมด" :value="`${num(m.monthToDate.load)} kWh`" :sub="`ถึงวันนี้ ${num(m.daysElapsed)} วัน`" color="#c39bff" /></v-col>
      <v-col cols="6" md="4" xl="2"><StatCard icon="mdi-solar-power" label="โซลาร์ผลิต" :value="`${num(m.monthToDate.solar)} kWh`" :sub="`ใช้เอง ${m.monthToDate.selfUsePct}% · ไฟบ้านจากโซลาร์ ${m.monthToDate.solarSharePct}%`" color="#ffb347" /></v-col>
      <v-col cols="6" md="4" xl="2"><StatCard icon="mdi-piggy-bank" label="โซลาร์ช่วยประหยัด" :value="baht0(m.solarSaving)" sub="เทียบกับไม่มีโซลาร์ (ทั้งเดือน)" color="#3ddc97" /></v-col>
      <v-col cols="6" md="4" xl="2"><StatCard icon="mdi-cash-plus" label="ขายไฟคืน (ประมาณ)" :value="baht0(m.exportIncome)" :sub="`${num(m.monthToDate.export)} kWh × ${d.tariff.buybackRate} บาท`" color="#3ddc97" /></v-col>
    </v-row>

    <v-row>
      <v-col cols="12" lg="8">
        <v-card class="pa-5 mb-4">
          <div class="section-title"><v-icon icon="mdi-chart-bar" color="primary" />ใช้ไฟ vs โซลาร์ รายวัน</div>
          <Chart type="bar" :height="280" unit="kWh" :labels="d.daily.map((x) => `${x.date.slice(8)}/${x.date.slice(5, 7)}`)"
            :datasets="[{ label: 'ซื้อจากการไฟฟ้า', data: d.daily.map((x) => x.net), color: '#6cb6ff', stack: 'a' }, { label: 'ใช้จากโซลาร์', data: d.daily.map((x) => x.self), color: '#ffb347', stack: 'a' }, { label: 'โซลาร์ผลิตทั้งหมด', data: d.daily.map((x) => x.solar), type: 'line', color: '#3ddc97', fill: false, borderDash: [4, 4], stack: 'solar', pointRadius: 3 }]" stacked />
        </v-card>
        <v-card class="pa-5 mb-4">
          <div class="section-title"><v-icon icon="mdi-clock-outline" color="secondary" />รายชั่วโมง<v-spacer /><v-text-field v-model="day" type="date" density="compact" style="max-width:180px" /></div>
          <Chart type="line" :height="260" unit="kWh" :labels="d.day.hourly.map((x) => `${String(x.hour).padStart(2, '0')}:00`)"
            :datasets="[{ label: 'ใช้ไฟ', data: d.day.hourly.map((x) => x.load), color: '#ff6a3d' }, { label: 'โซลาร์', data: d.day.hourly.map((x) => x.solar), color: '#ffb347' }]" />
          <div class="d-flex flex-wrap ga-4 mt-3 text-body-2">
            <div>ใช้ไฟ <b>{{ num(d.day.summary.load) }}</b> kWh</div><div>โซลาร์ <b>{{ num(d.day.summary.solar) }}</b> kWh</div>
            <div>ช่วง On-Peak <b>{{ num(d.day.summary.peakLoad) }}</b> kWh</div><div>Off-Peak <b>{{ num(d.day.summary.offPeakLoad) }}</b> kWh</div>
          </div>
        </v-card>
        <v-card class="pa-5">
          <div class="section-title"><v-icon icon="mdi-calendar-month" color="info" />เทียบรายเดือน</div>
          <Chart type="bar" :height="240" unit="kWh" :labels="d.monthly.map((x) => period(x.month))"
            :datasets="[{ label: 'ใช้ไฟ', data: d.monthly.map((x) => x.load), color: '#ff6a3d' }, { label: 'โซลาร์', data: d.monthly.map((x) => x.solar), color: '#ffb347' }]" />
        </v-card>
      </v-col>
      <v-col cols="12" lg="4">
        <v-card v-for="(b, k) in { normal: m.normal, tou: m.tou }" :key="k" class="pa-5 mb-4" :style="m.better === k ? 'border-color: rgba(61,220,151,.6) !important' : ''">
          <div class="section-title"><v-icon :icon="k === 'tou' ? 'mdi-clock-time-eight' : 'mdi-stairs'" color="primary" />{{ k === 'tou' ? 'อัตรา TOU (1.2.2)' : `อัตราปกติ (${b.scheme})` }}
            <v-spacer /><v-chip v-if="m.better === k" size="small" color="success" variant="tonal">ถูกกว่า</v-chip><v-chip v-if="d.house.tariff === k" size="small" variant="tonal">ใช้อยู่</v-chip></div>
          <table class="bill-table w-100 text-body-2">
            <tr><td style="opacity:.7">หน่วยที่ซื้อ{{ m.isCurrent ? ' (คาดการณ์)' : '' }}</td><td>{{ num(b.units) }} หน่วย</td></tr>
            <tr v-if="k === 'tou'"><td style="opacity:.7">On-Peak / Off-Peak</td><td>{{ num(b.peakUnits) }} / {{ num(b.offPeakUnits) }}</td></tr>
            <tr v-for="[l, v] in rows(b)" :key="l"><td style="opacity:.7">{{ l }}</td><td>{{ baht(v) }}</td></tr>
            <tr><td class="font-weight-bold pt-2">รวม</td><td class="font-weight-bold pt-2 text-h6">{{ baht(b.total) }}</td></tr>
          </table>
        </v-card>
        <v-card class="pa-5 mb-4">
          <div class="section-title"><v-icon icon="mdi-solar-panel" color="secondary" />ถ้าไม่มีโซลาร์</div>
          <div class="text-body-2" style="opacity:.75">ค่าไฟทั้งเดือนจะเป็น</div>
          <div class="metric-sm">{{ baht(m.withoutSolar.total) }}</div>
          <div class="text-body-2 mt-2">โซลาร์ช่วยประหยัด <b class="text-success">{{ baht(m.solarSaving) }}</b> / เดือน</div>
        </v-card>
        <v-card class="pa-5">
          <div class="section-title"><v-icon icon="mdi-history" color="info" />เดือนก่อน ({{ period(d.prevMonth.month) }})</div>
          <div class="kv"><div>ใช้ไฟ</div><div>{{ num(d.prevMonth.load) }} kWh</div><div>ซื้อจากการไฟฟ้า</div><div>{{ num(d.prevMonth.units) }} หน่วย</div><div>ค่าไฟ</div><div>{{ baht(d.prevMonth.bill?.total) }}</div></div>
        </v-card>
        <div class="text-caption mt-3" style="opacity:.55">ค่าไฟคำนวณตามโครงสร้างอัตราบ้านอยู่อาศัยของการไฟฟ้า ค่า Ft/VAT ตามที่ผู้ดูแลระบบตั้งไว้ ใช้เพื่อประมาณการเท่านั้น ยอดจริงตามใบแจ้งหนี้การไฟฟ้า</div>
      </v-col>
    </v-row>
  </template>
</template>
