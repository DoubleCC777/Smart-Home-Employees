<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { get, put, post, del } from '../../api.js';
import { HOUSE_STATUS, HOUSE_TYPE, SUB_STATUS, INV_STATUS, DEVICE, baht, date, dateTime, ago, period } from '../../lib/format.js';
import { toast } from '../../lib/toast.js';
import PageHead from '../../components/PageHead.vue';
import Chip from '../../components/Chip.vue';
import HouseForm from '../../components/HouseForm.vue';
import Confirm from '../../components/Confirm.vue';

const route = useRoute(); const router = useRouter();
const id = route.params.id;
const h = ref(null); const packages = ref([]);
const edit = ref(false); const delDlg = ref(false);
const subF = ref({ package_id: null, status: 'active', days: 30 });
const qr = ref(null); const qrDlg = ref(false);
const devDlg = ref(false); const devF = ref({ kind: 'camera', name: '', location: '', serial: '' });
async function load() {
  h.value = await get(`/manage/houses/${id}`);
  if (h.value.subscription) subF.value = { package_id: h.value.subscription.package_id, status: h.value.subscription.status, days: 30 };
}
async function saveSub() { try { await put(`/houses/${id}/subscription`, subF.value); toast.ok('ตั้งแพ็กเกจแล้ว'); await load(); } catch (e) { toast.err(e); } }
async function handover() { try { qr.value = await post(`/houses/${id}/invitations`, { role: 'owner', hours: 24 * 7 }); qrDlg.value = true; await load(); } catch (e) { toast.err(e); } }
async function addDevice() { try { await post(`/houses/${id}/devices`, devF.value); devDlg.value = false; toast.ok('เพิ่มอุปกรณ์แล้ว'); await load(); } catch (e) { toast.err(e); } }
async function removeHouse() { try { await del(`/manage/houses/${id}`); router.push('/manage/houses'); } catch (e) { toast.err(e); delDlg.value = false; } }
// กรอบอุปกรณ์และใบแจ้งหนี้แสดงกรอบละไม่เกิน 5 รายการ เกินนั้นแบ่งหน้า
const PER = 5;
const devPage = ref(1); const invPage = ref(1);
const pages = (list) => Math.max(1, Math.ceil((list?.length || 0) / PER));
const slice = (list, p) => (list || []).slice((p - 1) * PER, p * PER);
const devRows = computed(() => slice(h.value?.devices, Math.min(devPage.value, pages(h.value?.devices))));
const invRows = computed(() => slice(h.value?.invoices, Math.min(invPage.value, pages(h.value?.invoices))));
const origin = window.location.origin;
const copy = async (t) => { await navigator.clipboard.writeText(t); toast.ok('คัดลอกแล้ว'); };
onMounted(async () => { [packages.value] = await Promise.all([get('/packages'), load()]); });
</script>

<template>
  <template v-if="h">
    <PageHead class="tight-head" :title="`บ้าน ${h.unit_no}`" :sub="`${h.project} ${h.zone ? `· ${h.zone}` : ''}`" back="/manage/houses">
      <Chip :map="HOUSE_STATUS" :value="h.status" size="default" />
      <v-btn variant="tonal" prepend-icon="mdi-pencil" @click="edit = true">แก้ไข</v-btn>
      <v-btn color="primary" variant="elevated" prepend-icon="mdi-qrcode" @click="handover">QR ส่งมอบบ้าน</v-btn>
      <v-btn variant="tonal" color="error" prepend-icon="mdi-delete-outline" @click="delDlg = true">ลบบ้านนี้</v-btn>
    </PageHead>
    <v-alert type="info" variant="tonal" density="compact" class="mb-3" icon="mdi-shield-lock">ผู้ดูแลโครงการเห็นข้อมูลบ้าน แพ็กเกจ อุปกรณ์ และบิล แต่ไม่เห็นภาพ วิดีโอ เหตุการณ์ หรือตำแหน่งของลูกบ้าน</v-alert>
    <v-row class="fit-row">
      <v-col cols="12" md="4" class="d-flex flex-column left-col">
        <v-card class="pa-4 mb-3">
          <div class="section-title"><v-icon icon="mdi-home" color="primary" />ข้อมูลบ้าน</div>
          <div class="kv"><div>บ้านเลขที่</div><div>{{ h.house_no || '-' }}</div><div>ประเภท</div><div>{{ HOUSE_TYPE[h.house_type] }} {{ h.area_sqm ? `· ${h.area_sqm} ตร.ม.` : '' }}</div>
            <div>มิเตอร์</div><div>{{ h.meter_no || '-' }}</div><div>อัตราค่าไฟ</div><div>{{ h.tariff === 'tou' ? 'TOU' : 'ปกติ' }}</div><div>โซลาร์</div><div>{{ Number(h.solar_kwp) ? `${h.solar_kwp} kWp` : '-' }}</div>
            <div>สมาชิก</div><div>{{ h.members }} คน</div><div>หมายเหตุ</div><div>{{ h.note || '-' }}</div></div>
        </v-card>
        <v-card class="pa-4 mb-3">
          <div class="section-title"><v-icon icon="mdi-account-key" color="secondary" />เจ้าของบ้าน</div>
          <template v-if="h.owner"><div class="font-weight-bold">{{ h.owner.name }}</div><div class="text-body-2" style="opacity:.75">{{ h.owner.email }}</div><div class="text-body-2" style="opacity:.75">{{ h.owner.phone || '' }}</div></template>
          <div v-else class="text-body-2" style="opacity:.7">ยังไม่มีเจ้าของในระบบ — กด "QR ส่งมอบบ้าน" แล้วให้เจ้าของสแกน</div>
          <div v-if="h.invitations.length" class="mt-3">
            <div class="text-caption" style="opacity:.6">QR ที่ยังใช้ได้</div>
            <div v-for="i in h.invitations" :key="i.id" class="text-body-2">{{ i.role === 'owner' ? 'ส่งมอบเจ้าของ' : i.role }} · หมดอายุ {{ dateTime(i.expires_at) }}</div>
          </div>
        </v-card>
        <v-card class="pa-4">
          <div class="section-title"><v-icon icon="mdi-package-variant-closed" color="primary" />แพ็กเกจ</div>
          <div v-if="h.subscription" class="mb-3"><b>{{ h.subscription.package }}</b> <Chip :map="SUB_STATUS" :value="h.subscription.status" /><div class="text-caption" style="opacity:.6">หมดรอบ {{ date(h.subscription.expires_at) }}</div></div>
          <v-select v-model="subF.package_id" :items="packages" :item-title="(p) => `${p.name} · ${baht(p.price_month)}/เดือน`" item-value="id" label="แพ็กเกจ" density="compact" />
          <v-row dense class="mt-1"><v-col cols="7"><v-select v-model="subF.status" :items="Object.entries(SUB_STATUS).map(([k, v]) => ({ title: v[0], value: k }))" label="สถานะ" density="compact" /></v-col>
            <v-col cols="5"><v-text-field v-model.number="subF.days" type="number" label="วัน" density="compact" /></v-col></v-row>
          <v-btn class="mt-3" block color="primary" variant="tonal" :disabled="!subF.package_id" @click="saveSub">บันทึกแพ็กเกจ</v-btn>
        </v-card>
      </v-col>
      <v-col cols="12" md="8" class="d-flex flex-column">
        <v-card class="pa-4 mb-3 lock-card">
          <div class="section-title px-1"><v-icon icon="mdi-devices" color="primary" />อุปกรณ์ ({{ h.devices.length }})<v-spacer /><v-btn size="small" variant="tonal" prepend-icon="mdi-plus" @click="devDlg = true">ติดตั้งอุปกรณ์</v-btn></div>
          <v-table density="compact" class="lock-table">
            <thead><tr><th>อุปกรณ์</th><th>ตำแหน่ง</th><th>รุ่น / Serial</th><th>สถานะ</th><th>ติดต่อล่าสุด</th></tr></thead>
            <tbody><tr v-for="d in devRows" :key="d.id"><td><v-icon :icon="DEVICE[d.kind][1]" size="18" class="mr-1" />{{ d.name }}</td><td>{{ d.location || '-' }}</td><td>{{ d.model || '-' }}<div class="text-caption" style="opacity:.6">{{ d.serial }}</div></td>
              <td><v-chip size="small" :color="d.status === 'online' ? 'success' : 'error'" variant="tonal">{{ d.status === 'online' ? 'ออนไลน์' : 'ออฟไลน์' }}</v-chip></td><td>{{ d.last_seen ? ago(d.last_seen) : '-' }}</td></tr>
              <tr v-if="!h.devices.length"><td colspan="5" class="text-center" style="opacity:.6">ยังไม่มีอุปกรณ์</td></tr>
              <tr v-for="n in PER - Math.max(devRows.length, 1)" :key="'f' + n" class="filler"><td colspan="5" /></tr></tbody>
          </v-table>
          <div class="pager"><template v-if="h.devices.length"><span>{{ (Math.min(devPage, pages(h.devices)) - 1) * PER + 1 }}–{{ Math.min(Math.min(devPage, pages(h.devices)) * PER, h.devices.length) }} จาก {{ h.devices.length }}</span>
            <v-pagination v-model="devPage" :length="pages(h.devices)" density="comfortable" size="small" :total-visible="5" /></template></div>
        </v-card>
        <v-card class="pa-4 lock-card">
          <div class="section-title px-1"><v-icon icon="mdi-receipt-text" color="secondary" />ใบแจ้งหนี้</div>
          <v-table density="compact" class="lock-table">
            <thead><tr><th>เลขที่</th><th>งวด</th><th>แพ็กเกจ</th><th class="text-right">ยอด</th><th>สถานะ</th><th /></tr></thead>
            <tbody><tr v-for="i in invRows" :key="i.id"><td>{{ i.no }}</td><td>{{ period(i.period) }}</td><td>{{ i.package_name }}</td><td class="text-right">{{ baht(i.total) }}</td><td><Chip :map="INV_STATUS" :value="i.status" /></td><td><v-btn icon="mdi-printer" size="small" variant="text" :to="`/invoice/${i.id}`" /></td></tr>
              <tr v-if="!h.invoices.length"><td colspan="6" class="text-center" style="opacity:.6">ยังไม่มีใบแจ้งหนี้</td></tr>
              <tr v-for="n in PER - Math.max(invRows.length, 1)" :key="'f' + n" class="filler"><td colspan="6" /></tr></tbody>
          </v-table>
          <div class="pager"><template v-if="h.invoices.length"><span>{{ (Math.min(invPage, pages(h.invoices)) - 1) * PER + 1 }}–{{ Math.min(Math.min(invPage, pages(h.invoices)) * PER, h.invoices.length) }} จาก {{ h.invoices.length }}</span>
            <v-pagination v-model="invPage" :length="pages(h.invoices)" density="comfortable" size="small" :total-visible="5" /></template></div>
        </v-card>
      </v-col>
    </v-row>
    <HouseForm v-model="edit" :house="h" @saved="load" />
    <Confirm v-model="delDlg" title="ยืนยันการลบข้อมูลบ้าน" confirm-text="ยืนยันการลบ" @confirm="removeHouse">
      ยืนยันการลบ <b>บ้าน {{ h.unit_no }}</b> ใช่หรือไม่
      <div class="mt-2 text-body-2">อุปกรณ์และแพ็กเกจจะถูกลบด้วย และไม่สามารถกู้คืนได้</div>
    </Confirm>
    <v-dialog v-model="qrDlg" max-width="440">
      <v-card v-if="qr" class="pa-5 text-center">
        <div class="text-h6 font-weight-bold mb-1">QR ส่งมอบบ้าน {{ h.unit_no }}</div>
        <div class="text-body-2 mb-4" style="opacity:.7">ให้เจ้าของบ้านสแกนเพื่อรับสิทธิ์เจ้าของ (ใช้ได้ 7 วัน ครั้งเดียว)</div>
        <div class="qr-box"><img :src="qr.qr" width="240" height="240" alt="QR ส่งมอบบ้าน" /></div>
        <div class="d-flex ga-2 mt-4"><v-text-field :model-value="`${origin}/join?t=${qr.token}`" readonly density="compact" /><v-btn icon="mdi-content-copy" variant="tonal" @click="copy(`${origin}/join?t=${qr.token}`)" /></div>
        <v-btn class="mt-4" variant="tonal" @click="qrDlg = false">ปิด</v-btn>
      </v-card>
    </v-dialog>
    <v-dialog v-model="devDlg" max-width="480">
      <v-card class="pa-5">
        <div class="text-h6 font-weight-bold mb-4">ติดตั้งอุปกรณ์</div>
        <div class="d-flex flex-column ga-3">
          <v-select v-model="devF.kind" :items="Object.entries(DEVICE).map(([k, v]) => ({ title: v[0], value: k }))" label="ชนิด" />
          <v-text-field v-model="devF.name" label="ชื่อ *" /><v-text-field v-model="devF.location" label="ตำแหน่ง" />
          <v-text-field v-model="devF.model" label="รุ่น" /><v-text-field v-model="devF.serial" label="Serial" />
        </div>
        <div class="d-flex justify-end ga-2 mt-5"><v-btn variant="text" @click="devDlg = false">ยกเลิก</v-btn><v-btn color="primary" variant="elevated" :disabled="!devF.name" @click="addDevice">เพิ่ม</v-btn></div>
      </v-card>
    </v-dialog>
  </template>
</template>
<style scoped>
.pager { display: flex; align-items: center; justify-content: flex-end; gap: 12px; padding-top: 8px; font-size: 0.85rem; }
.pager > span { opacity: 0.65; }
.pager :deep(.v-pagination) { flex: none; }
</style>
<style scoped>
/* หน้ารายละเอียดบ้าน: ให้อยู่ในจอเดียว — ลดช่องว่างใต้หัวข้อ ใช้ระยะล่างของคอนเทนเนอร์ และเลื่อนแถบเปลี่ยนหน้าใบแจ้งหนี้ลงชิดล่างกรอบ */
.tight-head { margin-bottom: 12px !important; }
.fit-row { margin-bottom: -36px; }
/* กรอบอุปกรณ์และใบแจ้งหนี้: ขนาดเท่ากันและคงที่ — จองที่ไว้ 5 แถวเสมอ (เติมแถวว่าง) แถบเปลี่ยนหน้าแสดงตลอด */
/* overflow: visible สำคัญ — ถ้าเป็น hidden (ค่าเดิมของ v-card) กรอบจะหดเล็กกว่าเนื้อหาได้แล้วแถบเปลี่ยนหน้าโดนตัดหาย */
.lock-card { flex: 1 0 0; display: flex; flex-direction: column; overflow: visible; }
.lock-card > .pager { margin-top: auto; min-height: 40px; }
.lock-table :deep(tbody td) { height: 42px !important; padding-top: 0 !important; padding-bottom: 0 !important; line-height: 1.25; }
.lock-table :deep(tbody td .text-caption) { line-height: 1.2 !important; }
/* คอลัมน์ซ้าย: ยืดกรอบแพ็กเกจลงให้ขอบล่างตรงกับฝั่งขวา */
.left-col > .v-card:last-child { flex-grow: 1; }
.lock-table :deep(tbody tr.filler td) { border-bottom-color: transparent !important; }
.lock-table :deep(tbody tr.filler:hover) { background: transparent !important; }
</style>
