<script setup>
import { ref, onMounted } from 'vue';
import { get, post } from '../../api.js';
import { dateTime } from '../../lib/format.js';
import { toast } from '../../lib/toast.js';
import PageHead from '../../components/PageHead.vue';
import Confirm from '../../components/Confirm.vue';

const status = ref('pending'); const list = ref([]); const loading = ref(false);
const executing = ref(null); const rejecting = ref(null); const note = ref(''); const busy = ref(false);
const ST = { pending: ['รอดำเนินการ', 'warning'], done: ['ดำเนินการแล้ว', 'success'], rejected: ['ปฏิเสธ', 'grey'] };
async function load() { loading.value = true; try { list.value = await get('/admin/privacy/requests', { status: status.value || undefined }); } catch (e) { toast.err(e); } finally { loading.value = false; } }
async function resolve(action) {
  busy.value = true;
  try {
    const r = action === 'execute' ? executing.value : rejecting.value;
    await post(`/admin/privacy/requests/${r.id}`, { action, note: note.value });
    toast.ok(action === 'execute' ? 'ล้างข้อมูลส่วนบุคคลแล้ว' : 'ปฏิเสธคำขอแล้ว');
    executing.value = null; rejecting.value = null; note.value = ''; await load();
  } catch (e) { toast.err(e); } finally { busy.value = false; }
}
onMounted(load);
</script>

<template>
  <PageHead title="คำขอข้อมูลส่วนบุคคล" sub="คำขอลบบัญชีและข้อมูลตาม PDPA — ต้องดำเนินการภายใน 30 วัน" />
  <v-card class="pa-4">
    <v-tabs v-model="status" color="primary" class="mb-3" @update:model-value="load">
      <v-tab value="pending">รอดำเนินการ</v-tab><v-tab value="done">ดำเนินการแล้ว</v-tab><v-tab value="rejected">ปฏิเสธ</v-tab><v-tab :value="''">ทั้งหมด</v-tab>
    </v-tabs>
    <v-progress-linear v-if="loading" indeterminate />
    <div v-for="r in list" :key="r.id" class="d-flex align-center flex-wrap ga-3 py-3" style="border-bottom:1px solid var(--line)">
      <div class="mr-auto" style="min-width:220px">
        <div class="font-weight-bold">{{ r.name || r.user_email }} <v-chip size="x-small" variant="tonal" :color="ST[r.status][1]" class="ml-1">{{ ST[r.status][0] }}</v-chip></div>
        <div class="text-caption" style="opacity:.65">{{ r.user_email }} · ยื่นเมื่อ {{ dateTime(r.created_at) }}<span v-if="r.handled_at"> · ดำเนินการ {{ dateTime(r.handled_at) }}</span></div>
        <div v-if="r.reason" class="text-body-2 mt-1">เหตุผล: {{ r.reason }}</div>
        <div v-if="r.result_note" class="text-caption mt-1" style="opacity:.7">บันทึก: {{ r.result_note }}</div>
      </div>
      <template v-if="r.status === 'pending'">
        <v-btn color="error" variant="tonal" prepend-icon="mdi-account-remove" @click="note = ''; executing = r">ลบข้อมูล</v-btn>
        <v-btn variant="text" @click="note = ''; rejecting = r">ปฏิเสธ</v-btn>
      </template>
    </div>
    <div v-if="!loading && !list.length" class="text-center pa-8" style="opacity:.6">ไม่มีคำขอ</div>
  </v-card>

  <Confirm :model-value="!!executing" title="ลบข้อมูลส่วนบุคคลของผู้ใช้" :text="`ล้างชื่อ อีเมล เบอร์โทร ช่องทางแจ้งเตือน และตำแหน่งของ ${executing?.user_email} และปิดบัญชี การกระทำนี้ย้อนกลับไม่ได้ (ใบแจ้งหนี้และบันทึกระบบที่กฎหมายกำหนดจะคงไว้โดยไม่ผูกชื่อ)`" confirm-text="ยืนยันลบ" @update:model-value="executing = null" @confirm="resolve('execute')" />
  <v-dialog :model-value="!!rejecting" max-width="460" @update:model-value="rejecting = null">
    <v-card class="pa-5">
      <div class="text-h6 font-weight-bold mb-3">ปฏิเสธคำขอ</div>
      <v-textarea v-model="note" label="เหตุผล (แจ้งให้ผู้ใช้ทราบ) *" rows="3" />
      <div class="d-flex justify-end ga-2"><v-btn variant="text" @click="rejecting = null">ยกเลิก</v-btn><v-btn color="primary" variant="elevated" :loading="busy" :disabled="!note.trim()" @click="resolve('reject')">ปฏิเสธคำขอ</v-btn></div>
    </v-card>
  </v-dialog>
</template>
