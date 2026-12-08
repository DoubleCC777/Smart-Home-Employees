<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { post } from '../../api.js';
import { HOUSE_ROLE, ago, dateTime } from '../../lib/format.js';
import { toast } from '../../lib/toast.js';
import { useServerTable } from '../../lib/useServerTable.js';
import PageHead from '../../components/PageHead.vue';

// คำขอเปิดใช้งานเว็บลูกบ้าน / ตั้ง PIN ใหม่ — แทนการยืนยันด้วย OTP ทาง SMS
// ขั้นตอน: โทรหาเบอร์ที่ลงทะเบียนไว้ (หรือให้ลูกบ้านแสดงหน้าจอที่สำนักงาน) → ขอรหัส 4 หลักบนจอลูกบ้าน → กรอกรหัสแล้วอนุมัติ
const STATUS = {
  pending: ['รออนุมัติ', 'warning'], approved: ['อนุมัติแล้ว รอตั้ง PIN', 'info'], completed: ['เปิดใช้งานแล้ว', 'success'],
  rejected: ['ไม่อนุมัติ', 'error'], cancelled: ['ยกเลิก', 'grey'], expired: ['หมดอายุ', 'grey'],
};
const tabs = [['pending', 'รออนุมัติ'], ['approved', 'รอตั้ง PIN'], ['completed', 'เปิดใช้งานแล้ว'], ['rejected', 'ไม่อนุมัติ'], ['all', 'ทั้งหมด']];
const filters = ref({ status: 'pending', q: '' });
const t = useServerTable('/manage/resident-activations', filters, { size: 20 });
const sub = computed(() => (filters.value.status === 'pending' ? `รออนุมัติ ${t.total.value} คำขอ` : `${t.total.value} รายการ`));

const dlg = ref(false); const cur = ref(null); const code = ref(''); const saving = ref(false); const err = ref('');
// ลงทะเบียนเอง: นิติบุคคลกำหนดสิทธิ์ในบ้าน (ค่าเริ่มต้นตามที่ผู้ลงทะเบียนเลือก)
const regRole = ref('member');
const RELATION = { owner: 'เจ้าของบ้าน', family: 'สมาชิกครอบครัว', tenant: 'ผู้เช่า' };
const PURPOSE = { activate: ['เปิดใช้งานครั้งแรก', 'primary'], reset: ['ลืม PIN / ตั้งใหม่', 'secondary'], register: ['ลงทะเบียนใหม่', 'deep-purple'] };
function openApprove(item) { cur.value = item; code.value = ''; err.value = ''; regRole.value = item.reg_relation === 'owner' ? 'owner' : 'member'; dlg.value = true; }
async function approve() {
  saving.value = true; err.value = '';
  try {
    await post(`/manage/resident-activations/${cur.value.id}/approve`, { code: code.value, ...(cur.value.purpose === 'register' ? { role: regRole.value } : {}) });
    toast.ok(`อนุมัติ ${cur.value.name} แล้ว — ลูกบ้านตั้ง PIN ได้ทันที`);
    dlg.value = false; t.load();
  } catch (e) { err.value = e.message; if (/ยกเลิก/.test(e.message)) t.load(); } finally { saving.value = false; }
}
const rdlg = ref(false); const reason = ref('');
const REASONS = ['ยืนยันตัวตนไม่ได้ / รหัสไม่ตรง', 'ไม่ใช่ลูกบ้านของโครงการ', 'ติดต่อเจ้าของเบอร์ไม่ได้'];
function openReject(item) { cur.value = item; reason.value = ''; rdlg.value = true; }
async function reject() {
  saving.value = true;
  try { await post(`/manage/resident-activations/${cur.value.id}/reject`, { reason: reason.value }); toast.ok('ปฏิเสธคำขอแล้ว'); rdlg.value = false; t.load(); }
  catch (e) { toast.err(e); } finally { saving.value = false; }
}
const fmtPhone = (p) => (p?.length === 10 ? `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}` : p);
const device = (ua = '') => (/iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'เบราว์เซอร์');

let timer;
onMounted(() => { t.load(); timer = setInterval(() => { if (filters.value.status === 'pending' && !dlg.value && !rdlg.value) t.load(); }, 20000); });
onBeforeUnmount(() => clearInterval(timer));
</script>

<template>
  <PageHead title="คำขอเปิดใช้งานลูกบ้าน" :sub="sub" />
  <v-alert variant="tonal" color="info" icon="mdi-shield-check-outline" class="mb-4">
    <b>ก่อนอนุมัติ</b> โทรหาเบอร์ที่ขอ (หรือให้ลูกบ้านมาแสดงหน้าจอที่สำนักงาน) แล้วขอ <b>รหัส 4 หลัก</b> ที่ขึ้นบนจอของลูกบ้าน
    — ระบบจะอนุมัติเมื่อรหัสตรงกันเท่านั้น ป้องกันคนอื่นแอบใช้เบอร์ของลูกบ้าน
  </v-alert>
  <v-card class="pa-4">
    <div class="d-flex flex-wrap align-center ga-3 mb-3">
      <v-chip-group v-model="filters.status" mandatory selected-class="text-primary">
        <v-chip v-for="[k, l] in tabs" :key="k" :value="k" variant="tonal" filter>{{ l }}</v-chip>
      </v-chip-group>
      <v-text-field v-model="filters.q" prepend-inner-icon="mdi-magnify" label="ค้นหาชื่อ / เบอร์โทร" clearable density="compact" hide-details style="max-width:320px" class="ml-auto" />
    </div>

    <v-progress-linear v-if="t.loading.value" indeterminate color="primary" class="mb-2" />
    <div v-if="!t.loading.value && !t.items.value.length" class="text-center py-12" style="opacity:.7">
      <v-icon size="48">mdi-inbox-outline</v-icon>
      <div class="mt-2">{{ filters.status === 'pending' ? 'ไม่มีคำขอรออนุมัติ' : 'ไม่มีรายการ' }}</div>
    </div>

    <div class="act-list">
      <div v-for="item in t.items.value" :key="item.id" class="act" :class="{ pending: item.status === 'pending' }">
        <v-avatar size="44" color="primary" variant="tonal">{{ (item.name || '?').replace(/^(คุณ|นาย|นางสาว|นาง)\s*/, '')[0] }}</v-avatar>
        <div class="grow">
          <div class="d-flex flex-wrap align-center ga-2">
            <span class="font-weight-bold">{{ item.name }}</span>
            <v-chip size="x-small" variant="tonal" :color="PURPOSE[item.purpose]?.[1]">{{ PURPOSE[item.purpose]?.[0] }}</v-chip>
            <v-chip size="x-small" variant="tonal" :color="STATUS[item.status]?.[1]">{{ STATUS[item.status]?.[0] }}</v-chip>
          </div>
          <div class="text-body-2 mt-1"><v-icon size="16">mdi-phone</v-icon> <a :href="`tel:${item.phone}`" class="phone">{{ fmtPhone(item.phone) }}</a></div>
          <div class="text-body-2" style="opacity:.75">
            <span v-for="(h, i) in item.houses" :key="h.house_id">{{ i ? ' · ' : '' }}บ้าน {{ h.unit_no }} {{ h.project }} ({{ HOUSE_ROLE[h.role] }})</span>
            <span v-if="item.purpose === 'register'">แจ้งว่าเป็น<b>{{ RELATION[item.reg_relation] || 'ลูกบ้าน' }}</b> บ้าน {{ item.reg_house_unit || item.reg_unit_no }} · {{ item.reg_project }}</span>
          </div>
          <div class="text-caption mt-1" style="opacity:.6">
            ส่งคำขอ {{ ago(item.created_at) }} ({{ dateTime(item.created_at) }}) จาก {{ device(item.user_agent) }}
            <template v-if="item.reviewed_at"> · ตรวจโดย {{ item.reviewed_by_name || 'ระบบ' }} {{ ago(item.reviewed_at) }}</template>
            <template v-if="item.reason"> · เหตุผล: {{ item.reason }}</template>
          </div>
        </div>
        <div v-if="item.status === 'pending'" class="actions">
          <v-btn color="success" variant="elevated" prepend-icon="mdi-check" @click="openApprove(item)">อนุมัติ</v-btn>
          <v-btn variant="text" color="error" @click="openReject(item)">ไม่อนุมัติ</v-btn>
        </div>
      </div>
    </div>
    <div v-if="t.total.value > t.options.value.itemsPerPage" class="d-flex justify-center mt-3">
      <v-pagination :model-value="t.options.value.page" :length="Math.ceil(t.total.value / t.options.value.itemsPerPage)" density="comfortable" @update:model-value="(p) => t.load({ page: p })" />
    </div>
  </v-card>

  <v-dialog v-model="dlg" max-width="440">
    <v-card v-if="cur" class="pa-5">
      <div class="text-h6 font-weight-bold">อนุมัติ {{ cur.name }}</div>
      <div class="text-body-2 mt-1" style="opacity:.8">
        1) โทร <a :href="`tel:${cur.phone}`" class="phone">{{ fmtPhone(cur.phone) }}</a> (เบอร์ที่ลงทะเบียนไว้)<br>
        2) ขอรหัส 4 หลักที่ขึ้นบนจอของลูกบ้าน แล้วกรอกด้านล่าง
        <template v-if="cur.purpose === 'register'"><br>3) ตรวจว่าเป็นลูกบ้านของบ้าน {{ cur.reg_house_unit || cur.reg_unit_no }} จริง แล้วเลือกสิทธิ์</template>
      </div>
      <v-btn-toggle v-if="cur.purpose === 'register'" v-model="regRole" mandatory divided density="comfortable" color="primary" class="mt-3">
        <v-btn value="owner">เจ้าของบ้าน</v-btn><v-btn value="member">สมาชิก</v-btn><v-btn value="guest">ผู้เข้าชั่วคราว</v-btn>
      </v-btn-toggle>
      <v-otp-input v-model="code" length="4" type="number" class="my-4" autofocus :disabled="saving" @finish="approve" />
      <v-alert v-if="err" type="error" variant="tonal" density="compact" class="mb-3">{{ err }}</v-alert>
      <div class="d-flex justify-end ga-2"><v-btn variant="text" @click="dlg = false">ยกเลิก</v-btn><v-btn color="success" variant="elevated" :loading="saving" :disabled="code.length !== 4" @click="approve">ยืนยันอนุมัติ</v-btn></div>
    </v-card>
  </v-dialog>

  <v-dialog v-model="rdlg" max-width="440">
    <v-card v-if="cur" class="pa-5">
      <div class="text-h6 font-weight-bold mb-3">ไม่อนุมัติคำขอของ {{ cur.name }}</div>
      <div class="d-flex flex-wrap ga-2 mb-3"><v-chip v-for="r in REASONS" :key="r" size="small" variant="tonal" @click="reason = r">{{ r }}</v-chip></div>
      <v-textarea v-model="reason" label="เหตุผล (ลูกบ้านจะเห็นข้อความนี้)" rows="2" auto-grow counter="200" maxlength="200" />
      <div class="d-flex justify-end ga-2 mt-2"><v-btn variant="text" @click="rdlg = false">ยกเลิก</v-btn><v-btn color="error" variant="elevated" :loading="saving" @click="reject">ไม่อนุมัติ</v-btn></div>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.act-list { display: flex; flex-direction: column; gap: 10px; }
.act { display: flex; gap: 14px; align-items: flex-start; padding: 14px; border-radius: 14px; border: 1px solid var(--line-2, rgba(128, 128, 128, 0.2)); }
.act.pending { border-color: rgba(245, 158, 11, 0.5); background: rgba(245, 158, 11, 0.06); }
.grow { flex: 1; min-width: 0; }
.actions { display: flex; flex-direction: column; gap: 4px; align-items: stretch; }
.phone { color: inherit; font-weight: 600; }
@media (max-width: 600px) { .act { flex-wrap: wrap; } .actions { flex-direction: row; width: 100%; } .actions .v-btn { flex: 1; } }
</style>
