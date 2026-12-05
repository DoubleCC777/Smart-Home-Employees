<script setup>
import { onMounted, ref } from 'vue';
import { get, post, del } from '../../api.js';
import { toast } from '../../lib/toast.js';
import PageHead from '../../components/PageHead.vue';

// จับคู่บัญชี Smart Life/Tuya ของลูกบ้านกับบ้าน (ใช้คีย์ Tuya ของโครงการ — ลูกบ้านไม่ต้องมีคีย์เอง)
// ขั้นตอน: iot.tuya.com › Cloud › โปรเจกต์ › Devices › Link Tuya App Account › Add App Account → ส่งรูป QR ให้ลูกบ้านสแกนในแอป Smart Life
//          → บัญชีใหม่ขึ้นในหน้านี้ (ดูจากชื่ออุปกรณ์) → เลือกบ้านแล้วกดจับคู่ → ลูกบ้านนำเข้าอุปกรณ์ได้ในหน้า "เชื่อมต่ออุปกรณ์"
const status = ref(null);
const accounts = ref([]);
const loading = ref(false);
const err = ref('');
async function load() {
  loading.value = true; err.value = '';
  try {
    status.value = await get('/manage/tuya/status');
    if (status.value.configured) accounts.value = await get('/manage/tuya/accounts');
  } catch (e) { err.value = e.message; } finally { loading.value = false; }
}
onMounted(load);

const dlg = ref(false); const cur = ref(null); const q = ref(''); const houses = ref([]); const house = ref(null); const saving = ref(false);
function openAssign(a) { cur.value = a; q.value = ''; houses.value = []; house.value = null; dlg.value = true; search(); }
let tmr;
function search() {
  clearTimeout(tmr);
  tmr = setTimeout(async () => { try { houses.value = (await get('/manage/houses', { q: q.value, page: 1, size: 10 })).items; } catch { houses.value = []; } }, 250);
}
async function assign() {
  saving.value = true;
  try { await post('/manage/tuya/assign', { uid: cur.value.uid, house_id: house.value }); toast.ok('จับคู่แล้ว — ลูกบ้านนำเข้าอุปกรณ์ได้ที่หน้า "เชื่อมต่ออุปกรณ์"'); dlg.value = false; load(); }
  catch (e) { toast.err(e); } finally { saving.value = false; }
}
async function unassign(h) {
  if (!confirm(`ยกเลิกการจับคู่กับบ้าน ${h.unit_no}? อุปกรณ์ Smart Life ในบ้านนั้นจะถูกนำออก`)) return;
  try { await del(`/manage/tuya/assign/${h.integration_id}`); toast.ok('ยกเลิกแล้ว'); load(); } catch (e) { toast.err(e); }
}
</script>

<template>
  <PageHead title="บัญชี Smart Life / Tuya" sub="จับคู่บัญชีแอปของลูกบ้านกับบ้าน — ลูกบ้านไม่ต้องสมัครหรือกรอกคีย์เอง">
    <v-btn variant="tonal" prepend-icon="mdi-refresh" :loading="loading" @click="load">รีเฟรช</v-btn>
  </PageHead>
  <v-alert v-if="err" type="error" variant="tonal" class="mb-4">{{ err }}</v-alert>

  <v-card v-if="status && !status.configured" class="pa-5 mb-4">
    <div class="text-h6 mb-2">ยังไม่ได้ตั้งค่าบัญชี Tuya ของโครงการ</div>
    <ol class="ml-5" style="line-height:1.9">
      <li>สมัคร/เข้าสู่ระบบ <a href="https://iot.tuya.com" target="_blank" rel="noopener">iot.tuya.com</a> (บัญชีนักพัฒนา แยกจากบัญชีแอป)</li>
      <li>Cloud › Development › <b>Create Cloud Project</b> · Development Method = <b>Smart Home</b> · Data Center = <b>Western America</b> (บัญชีในไทยส่วนใหญ่)</li>
      <li>เปิดบริการ API: IoT Core, Authorization Token Management, Smart Home Basic Service, Device Status Notification</li>
      <li>คัดลอก Access ID / Access Secret จากหน้า Overview แล้วตั้งใน Render: <code>TUYA_ACCESS_ID</code>, <code>TUYA_ACCESS_SECRET</code>, <code>TUYA_REGION=us</code> จากนั้น Deploy ใหม่</li>
    </ol>
  </v-card>

  <template v-else-if="status">
    <v-alert variant="tonal" color="info" icon="mdi-qrcode-scan" class="mb-4">
      <b>ผูกบัญชีลูกบ้านใหม่:</b> ที่ iot.tuya.com › โปรเจกต์ › Devices › <b>Link Tuya App Account › Add App Account</b> จะมี QR ขึ้นมา
      — ส่งรูป QR ให้ลูกบ้าน (เช่นทาง LINE) ให้สแกนในแอป Smart Life (แท็บ "ฉัน" › ปุ่มสแกนมุมขวาบน) แล้วกดยืนยัน
      จากนั้นกดรีเฟรชหน้านี้ บัญชีใหม่จะขึ้น ดูจากชื่ออุปกรณ์แล้วจับคู่กับบ้าน
    </v-alert>
    <v-card class="pa-2">
      <v-table>
        <thead><tr><th>บัญชีแอป (UID)</th><th>อุปกรณ์</th><th>ตัวอย่างชื่ออุปกรณ์</th><th>บ้านที่จับคู่</th><th /></tr></thead>
        <tbody>
          <tr v-if="!accounts.length && !loading"><td colspan="5" class="text-medium-emphasis py-6 text-center">ยังไม่มีบัญชีแอปที่ผูกกับโปรเจกต์</td></tr>
          <tr v-for="a in accounts" :key="a.uid">
            <td><code>{{ a.uid }}</code></td>
            <td>{{ a.devices }} <span class="text-medium-emphasis">(ออนไลน์ {{ a.online }})</span></td>
            <td class="text-medium-emphasis" style="max-width:340px">{{ a.names.join(', ') || '-' }}</td>
            <td>
              <v-chip v-for="h in a.houses" :key="h.integration_id" size="small" class="mr-1 mb-1" closable @click:close="unassign(h)">{{ h.project ? `${h.project} · ` : '' }}{{ h.unit_no }}</v-chip>
              <span v-if="!a.houses.length" class="text-warning">ยังไม่จับคู่</span>
            </td>
            <td class="text-right"><v-btn size="small" color="primary" variant="tonal" prepend-icon="mdi-link-variant" @click="openAssign(a)">จับคู่กับบ้าน</v-btn></td>
          </tr>
        </tbody>
      </v-table>
    </v-card>
  </template>

  <v-dialog v-model="dlg" max-width="480">
    <v-card v-if="cur" class="pa-5">
      <div class="text-h6 mb-1">จับคู่บัญชี {{ cur.uid }}</div>
      <div class="text-medium-emphasis mb-3">{{ cur.names.join(', ') }}</div>
      <v-text-field v-model="q" label="ค้นหาบ้าน (เลขที่ / ชื่อเจ้าของ)" prepend-inner-icon="mdi-magnify" autofocus @update:model-value="search" />
      <v-radio-group v-model="house" hide-details style="max-height:340px;overflow:auto">
        <v-radio v-for="h in houses" :key="h.id" :value="h.id" :label="`${h.project || ''} · ${h.unit_no}${h.owner_name ? ` · ${h.owner_name}` : ''}`" />
      </v-radio-group>
      <div class="d-flex justify-end ga-2 mt-4">
        <v-btn variant="text" @click="dlg = false">ยกเลิก</v-btn>
        <v-btn color="primary" :disabled="!house" :loading="saving" @click="assign">จับคู่</v-btn>
      </div>
    </v-card>
  </v-dialog>
</template>
