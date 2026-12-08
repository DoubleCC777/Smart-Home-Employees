<script setup>
import { ref, watch, onMounted } from 'vue';
import { get, post, session } from '../../api.js';
import { dateTime } from '../../lib/format.js';
import { toast } from '../../lib/toast.js';
import PageHead from '../../components/PageHead.vue';
import Confirm from '../../components/Confirm.vue';

const status = ref('pending'); const list = ref([]); const loading = ref(false);
const executing = ref(null); const rejecting = ref(null); const note = ref(''); const busy = ref(false);
const ST = { pending: ['รอดำเนินการ', 'warning'], done: ['ดำเนินการแล้ว', 'success'], rejected: ['ปฏิเสธ', 'grey'] };
const KIND = { delete: ['ขอลบข้อมูล', 'error', 'mdi-account-remove-outline'], export: ['ขอสำเนาข้อมูล', 'info', 'mdi-file-download-outline'] };
async function load() { loading.value = true; try { list.value = await get('/admin/privacy/requests', { status: status.value || undefined }); } catch (e) { toast.err(e); } finally { loading.value = false; } }
async function resolve(action) {
  busy.value = true;
  try {
    const r = action === 'execute' ? executing.value : rejecting.value;
    await post(`/admin/privacy/requests/${r.id}`, { action, note: note.value });
    toast.ok(action === 'reject' ? 'ปฏิเสธคำขอแล้ว' : r.kind === 'export' ? 'ปิดคำขอสำเนาข้อมูลแล้ว' : 'ล้างข้อมูลส่วนบุคคลแล้ว');
    executing.value = null; rejecting.value = null; note.value = ''; await load();
  } catch (e) { toast.err(e); } finally { busy.value = false; }
}
// ดาวน์โหลดไฟล์ข้อมูลของผู้ใช้ (คำขอสำเนาข้อมูล) เพื่อส่งต่อให้เจ้าของข้อมูล
async function downloadData(r) {
  try {
    const res = await fetch(`/api/admin/privacy/requests/${r.id}/data`, { headers: { Authorization: `Bearer ${session.token}` } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'ดาวน์โหลดไม่สำเร็จ');
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a'); a.href = url; a.download = `ข้อมูล-${r.user_email}.json`; a.click(); URL.revokeObjectURL(url);
  } catch (e) { toast.err(e); }
}

// ---- สร้างคำขอแทนผู้ใช้ (ได้รับเรื่องทางโทรศัพท์ / อีเมล / จดหมาย / ที่สำนักงาน)
const CHANNELS = ['โทรศัพท์', 'อีเมล', 'จดหมาย', 'ที่สำนักงาน', 'LINE'];
const createDlg = ref(false);
const form = ref({ user: null, kind: 'delete', channel: 'โทรศัพท์', reason: '' });
const userLabel = (u) => (u ? (u.name ? `${u.name} · ${u.email}` : u.email) : '');
const people = ref([]); const peopleQ = ref(''); const peopleLoading = ref(false);
let timer;
async function findPeople(q) {
  peopleLoading.value = true;
  try { const r = await get('/admin/users', { q: q || undefined, size: 20 }); people.value = (r.items || r).filter((u) => u.platform_role !== 'admin' || form.value.kind === 'export'); }
  catch (e) { toast.err(e); } finally { peopleLoading.value = false; }
}
// พิมพ์ค้นหา -> ดึงรายชื่อใหม่ (ไม่ค้นซ้ำตอนช่องแสดงชื่อคนที่เลือกไว้แล้ว)
watch(peopleQ, (q) => { if (form.value.user && q === userLabel(form.value.user)) return; clearTimeout(timer); timer = setTimeout(() => findPeople(q), 300); });
watch(() => form.value.kind, () => findPeople(peopleQ.value));
function openCreate() { form.value = { user: null, kind: 'delete', channel: 'โทรศัพท์', reason: '' }; peopleQ.value = ''; createDlg.value = true; findPeople(''); }
async function create() {
  busy.value = true;
  try {
    const { user, ...rest } = form.value;
    await post('/admin/privacy/requests', { ...rest, userId: user?.id });
    toast.ok('บันทึกคำขอแล้ว — ต้องดำเนินการภายใน 30 วัน');
    createDlg.value = false; status.value = 'pending'; await load();
  } catch (e) { toast.err(e); } finally { busy.value = false; }
}
// เหลือกี่วันก่อนครบกำหนด 30 วัน
const daysLeft = (r) => 30 - Math.floor((Date.now() - new Date(r.created_at)) / 864e5);
onMounted(load);
</script>

<template>
  <PageHead title="คำขอข้อมูลส่วนบุคคล" sub="คำขอลบบัญชีหรือขอสำเนาข้อมูลตาม PDPA — ต้องดำเนินการภายใน 30 วัน">
    <v-btn color="primary" variant="elevated" prepend-icon="mdi-plus" @click="openCreate">สร้างคำขอ</v-btn>
  </PageHead>
  <v-card class="pa-4">
    <v-tabs v-model="status" color="primary" class="mb-3" @update:model-value="load">
      <v-tab value="pending">รอดำเนินการ</v-tab><v-tab value="done">ดำเนินการแล้ว</v-tab><v-tab value="rejected">ปฏิเสธ</v-tab><v-tab :value="''">ทั้งหมด</v-tab>
    </v-tabs>
    <v-progress-linear v-if="loading" indeterminate />
    <div v-for="r in list" :key="r.id" class="d-flex align-center flex-wrap ga-3 py-3" style="border-bottom:1px solid var(--line)">
      <v-avatar :color="KIND[r.kind]?.[1] || 'grey'" variant="tonal" rounded="lg"><v-icon :icon="KIND[r.kind]?.[2] || 'mdi-file-question-outline'" /></v-avatar>
      <div class="mr-auto" style="min-width:220px">
        <div class="font-weight-bold">{{ r.name || r.user_email }}
          <v-chip size="x-small" variant="tonal" :color="KIND[r.kind]?.[1]" class="ml-1">{{ KIND[r.kind]?.[0] || r.kind }}</v-chip>
          <v-chip size="x-small" variant="tonal" :color="ST[r.status][1]" class="ml-1">{{ ST[r.status][0] }}</v-chip>
          <v-chip v-if="r.status === 'pending'" size="x-small" variant="tonal" :color="daysLeft(r) <= 7 ? 'error' : 'grey'" class="ml-1">{{ daysLeft(r) > 0 ? `เหลือ ${daysLeft(r)} วัน` : 'เกินกำหนดแล้ว' }}</v-chip>
        </div>
        <div class="text-caption" style="opacity:.65">{{ r.user_email }} · ยื่นเมื่อ {{ dateTime(r.created_at) }}<span v-if="r.handled_at"> · ดำเนินการ {{ dateTime(r.handled_at) }}</span></div>
        <div v-if="r.reason" class="text-body-2 mt-1">เหตุผล: {{ r.reason }}</div>
        <div v-if="r.result_note" class="text-caption mt-1" style="opacity:.7">บันทึก: {{ r.result_note }}</div>
      </div>
      <template v-if="r.status === 'pending'">
        <template v-if="r.kind === 'export'">
          <v-btn variant="tonal" prepend-icon="mdi-download" @click="downloadData(r)">ดาวน์โหลดข้อมูล</v-btn>
          <v-btn color="success" variant="tonal" prepend-icon="mdi-check" @click="note = ''; executing = r">ส่งให้แล้ว</v-btn>
        </template>
        <v-btn v-else color="error" variant="tonal" prepend-icon="mdi-account-remove" @click="note = ''; executing = r">ลบข้อมูล</v-btn>
        <v-btn variant="text" @click="note = ''; rejecting = r">ปฏิเสธ</v-btn>
      </template>
    </div>
    <div v-if="!loading && !list.length" class="text-center pa-8" style="opacity:.6">ไม่มีคำขอ — กด "สร้างคำขอ" เมื่อได้รับเรื่องจากผู้ใช้ทางโทรศัพท์ อีเมล หรือที่สำนักงาน</div>
  </v-card>

  <Confirm v-if="executing?.kind !== 'export'" :model-value="!!executing" title="ลบข้อมูลส่วนบุคคลของผู้ใช้" :text="`ล้างชื่อ อีเมล เบอร์โทร ช่องทางแจ้งเตือน และตำแหน่งของ ${executing?.user_email} และปิดบัญชี การกระทำนี้ย้อนกลับไม่ได้ (ใบแจ้งหนี้และบันทึกระบบที่กฎหมายกำหนดจะคงไว้โดยไม่ผูกชื่อ)`" confirm-text="ยืนยันลบ" @update:model-value="executing = null" @confirm="resolve('execute')" />
  <Confirm v-else :model-value="!!executing" title="ปิดคำขอสำเนาข้อมูล" :text="`ยืนยันว่าได้ส่งไฟล์ข้อมูลให้ ${executing?.user_email} แล้ว`" confirm-text="ยืนยัน" @update:model-value="executing = null" @confirm="resolve('execute')" />
  <v-dialog :model-value="!!rejecting" max-width="460" @update:model-value="rejecting = null">
    <v-card class="pa-5">
      <div class="text-h6 font-weight-bold mb-3">ปฏิเสธคำขอ</div>
      <v-textarea v-model="note" label="เหตุผล (แจ้งให้ผู้ใช้ทราบ) *" rows="3" />
      <div class="d-flex justify-end ga-2"><v-btn variant="text" @click="rejecting = null">ยกเลิก</v-btn><v-btn color="primary" variant="elevated" :loading="busy" :disabled="!note.trim()" @click="resolve('reject')">ปฏิเสธคำขอ</v-btn></div>
    </v-card>
  </v-dialog>

  <v-dialog v-model="createDlg" max-width="520">
    <v-card class="pa-5">
      <div class="text-h6 font-weight-bold">สร้างคำขอข้อมูลส่วนบุคคล</div>
      <div class="text-caption mb-4" style="opacity:.7">ใช้เมื่อเจ้าของข้อมูลแจ้งเรื่องนอกระบบ เช่น โทรมา ส่งอีเมล หรือมาที่สำนักงาน</div>
      <div class="text-body-2 mb-2">ประเภทคำขอ</div>
      <v-btn-toggle v-model="form.kind" mandatory color="primary" variant="outlined" divided class="mb-4 w-100">
        <v-btn value="delete" class="flex-grow-1" prepend-icon="mdi-account-remove-outline">ขอลบข้อมูล</v-btn>
        <v-btn value="export" class="flex-grow-1" prepend-icon="mdi-file-download-outline">ขอสำเนาข้อมูล</v-btn>
      </v-btn-toggle>
      <v-autocomplete v-model="form.user" v-model:search="peopleQ" :items="people" :loading="peopleLoading" item-value="id" :item-title="userLabel" return-object
        label="เจ้าของข้อมูล *" prepend-inner-icon="mdi-account-search" no-filter no-data-text="ไม่พบผู้ใช้ — พิมพ์ชื่อ อีเมล หรือเบอร์โทร" class="mb-2" />
      <v-select v-model="form.channel" :items="CHANNELS" label="ได้รับเรื่องทาง" prepend-inner-icon="mdi-inbox-arrow-down-outline" class="mb-2" />
      <v-textarea v-model="form.reason" label="เหตุผล / รายละเอียด" rows="2" counter="440" maxlength="440" />
      <div class="d-flex justify-end ga-2 mt-2">
        <v-btn variant="text" @click="createDlg = false">ยกเลิก</v-btn>
        <v-btn color="primary" variant="elevated" :loading="busy" :disabled="!form.user" @click="create">บันทึกคำขอ</v-btn>
      </div>
    </v-card>
  </v-dialog>
</template>
