<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue';
import { get, post, postWithPin, session, auth } from '../../api.js';
import { dateTime } from '../../lib/format.js';
import { toast } from '../../lib/toast.js';
import PageHead from '../../components/PageHead.vue';
import Confirm from '../../components/Confirm.vue';
import PinDialog from '../../components/PinDialog.vue';

const status = ref(''); // เปิดหน้ามาเลือก "ทั้งหมด" ก่อน
 const list = ref([]); const loading = ref(false);
const executing = ref(null); const rejecting = ref(null); const note = ref(''); const busy = ref(false);
const ST = { pending: ['รอดำเนินการ', 'warning'], done: ['ดำเนินการแล้ว', 'success'], rejected: ['ปฏิเสธ', 'grey'] };
const KIND = { delete: ['ขอลบข้อมูล', 'error', 'mdi-account-remove-outline'], export: ['ขอสำเนาข้อมูล', 'info', 'mdi-file-download-outline'] };
async function load() { loading.value = true; try { list.value = await get('/admin/privacy/requests', { status: status.value || undefined }); } catch (e) { toast.err(e); } finally { loading.value = false; } }
// ---- ทุกปุ่ม (ดาวน์โหลดข้อมูล / ส่งให้แล้ว / ลบข้อมูล / ปฏิเสธ): กดยืนยันก่อน -> กรอก PIN -> หลังบ้านตรวจ PIN แล้วจึงทำ
const pinOpen = ref(false); const pinJob = ref(null); // { title, subtitle, run(pin) }
function askPin(job) {
  if (!auth.user?.has_pin) { toast.err('ต้องตั้ง PIN ก่อนจึงจะทำรายการนี้ได้ — ตั้งได้ที่หน้า "บัญชีของฉัน"'); return false; }
  pinJob.value = job; pinOpen.value = true; return true;
}
// กดยืนยันในกล่อง ส่งให้แล้ว/ลบข้อมูล/ปฏิเสธ -> ปิดกล่องยืนยัน แล้วขอ PIN
function resolve(action) {
  const r = action === 'execute' ? executing.value : rejecting.value; const n = note.value;
  const what = action === 'reject' ? 'ปฏิเสธคำขอ' : r.kind === 'export' ? 'ยืนยันส่งสำเนาข้อมูลแล้ว' : 'ลบข้อมูลส่วนบุคคล';
  if (!askPin({ title: 'กรอก PIN เพื่อยืนยัน', subtitle: `${what} · ${r.user_email}`, run: async (pin) => {
    await postWithPin(`/admin/privacy/requests/${r.id}`, { action, note: n }, pin);
    toast.ok(action === 'reject' ? 'ปฏิเสธคำขอแล้ว' : r.kind === 'export' ? 'ปิดคำขอสำเนาข้อมูลแล้ว' : 'ล้างข้อมูลส่วนบุคคลแล้ว');
    note.value = ''; await load();
  } })) return;
  executing.value = null; rejecting.value = null;
}
// ดาวน์โหลดไฟล์ข้อมูลของผู้ใช้ (คำขอสำเนาข้อมูล) เพื่อส่งต่อให้เจ้าของข้อมูล — ยืนยัน แล้วกรอก PIN
const downloading = ref(null);
function confirmDownload() {
  const r = downloading.value;
  if (askPin({ title: 'กรอก PIN เพื่อดาวน์โหลด', subtitle: `ข้อมูลส่วนบุคคลของ ${r.user_email}`, run: (pin) => downloadData(r, pin) })) downloading.value = null;
}
async function downloadData(r, pin) {
  const res = await fetch(`/api/admin/privacy/requests/${r.id}/data`, { headers: { Authorization: `Bearer ${session.token}`, 'X-Confirm-Pin': pin } });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'ดาวน์โหลดไม่สำเร็จ'); // PIN ผิด -> กล่อง PIN ขึ้นข้อความให้กรอกใหม่
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a'); a.href = url; a.download = `ข้อมูล-${r.user_email}.json`; a.click(); URL.revokeObjectURL(url);
  toast.ok('ดาวน์โหลดข้อมูลแล้ว');
}

// ---- สร้างคำขอแทนผู้ใช้ (ได้รับเรื่องทางโทรศัพท์ / อีเมล / จดหมาย / ที่สำนักงาน)
const CHANNELS = ['โทรศัพท์', 'อีเมล', 'จดหมาย', 'ที่สำนักงาน', 'LINE'];
const createDlg = ref(false);
const form = ref({ user: null, kind: 'export', channel: null, reason: '' });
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
function openCreate() { form.value = { user: null, kind: 'export', channel: null, reason: '' }; peopleQ.value = ''; tried.value = false; createDlg.value = true; findPeople(''); }
// กดบันทึกได้เสมอ — ถ้ายังไม่ได้เลือกช่องที่จำเป็น ขึ้นเตือนใต้ช่องนั้นแทน
const tried = ref(false);
const missUser = computed(() => tried.value && !form.value.user);
const missChannel = computed(() => tried.value && !form.value.channel);
const missReason = computed(() => tried.value && !String(form.value.reason || '').trim());
// สลับประเภทคำขอ → ล้างคำเตือน ให้ช่องกลับเป็นสีปกติ (เตือนใหม่ตอนกดบันทึก)
watch(() => form.value.kind, () => { tried.value = false; });
async function create() {
  tried.value = true;
  if (!form.value.user || !form.value.channel || !String(form.value.reason || '').trim()) return toast.err('กรอกข้อมูลให้ครบก่อนบันทึก');
  busy.value = true;
  try {
    const { user, ...rest } = form.value;
    await post('/admin/privacy/requests', { ...rest, userId: user?.id });
    toast.ok('บันทึกคำขอแล้ว — ต้องดำเนินการภายใน 30 วัน');
    createDlg.value = false; status.value = 'pending'; await load();
  } catch (e) { toast.err(e); } finally { busy.value = false; }
}
// เหลือกี่วันก่อนครบกำหนด 30 วัน
// ข้อความเต็ม (เหตุผล + บันทึกผล) สำหรับชี้ค้างดู
const fullNote = (r) => [r.reason && `เหตุผล: ${r.reason}`, r.result_note && `บันทึก: ${r.result_note}`].filter(Boolean).join(String.fromCharCode(10));
const daysLeft = (r) => 30 - Math.floor((Date.now() - new Date(r.created_at)) / 864e5);

// ---- แบ่งหน้าให้พอดีจอ: จำนวนคำขอต่อหน้า = เท่าที่วางได้ถึงขอบล่างจอ (ทุกขนาดจอ ไม่ต้องเลื่อนหน้า)
const ROW_MIN = 80; // ความสูงขั้นต่ำต่อคำขอ (3 บรรทัด + ปุ่ม ~77)
const page = ref(1); const per = ref(6); const listEl = ref(null);
const pages = computed(() => Math.max(1, Math.ceil(list.value.length / per.value)));
const paged = computed(() => list.value.slice((page.value - 1) * per.value, page.value * per.value));
watch(status, () => { page.value = 1; });
watch(pages, (n) => { if (page.value > n) page.value = n; });
function fitList() {
  const el = listEl.value; if (!el || !el.offsetParent) return;
  const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
  const top = (el.getBoundingClientRect().top + window.scrollY) / z;
  // ใต้รายการ: ปุ่มเปลี่ยนหน้า 44 + ขอบล่างการ์ด 8 + ระยะเว้นท้ายหน้า 16 + กันเศษ
  const free = window.innerHeight / z - top - 70;
  const n = Math.max(3, Math.floor(free / ROW_MIN));
  if (n !== per.value) per.value = n;
  const h = Math.floor(free / n);
  if (el.style.getPropertyValue('--pr-h') !== `${h}px`) el.style.setProperty('--pr-h', `${h}px`);
  // จองความสูงเท่าหน้าเต็มเสมอ: หน้าสุดท้ายมีน้อย / ไม่มีข้อมูล กรอบก็สูงเท่าเดิม
  el.style.minHeight = `${n * h}px`;
}
const refit = () => requestAnimationFrame(fitList);
watch([list, loading], refit);
onMounted(() => { load(); refit(); window.addEventListener('resize', refit); });
onBeforeUnmount(() => window.removeEventListener('resize', refit));
</script>

<template>
  <PageHead class="tight-head" title="คำขอข้อมูลส่วนบุคคล" sub="คำขอลบบัญชีหรือขอสำเนาข้อมูลตาม PDPA — ต้องดำเนินการภายใน 30 วัน">
    <v-btn color="primary" variant="elevated" prepend-icon="mdi-plus" @click="openCreate">สร้างคำขอ</v-btn>
  </PageHead>
  <v-card class="pa-4 pb-2 fill-card">
    <v-tabs v-model="status" color="primary" density="compact" class="mb-1" @update:model-value="load">
      <v-tab :value="''">ทั้งหมด</v-tab><v-tab value="pending">รอดำเนินการ</v-tab><v-tab value="done">ดำเนินการแล้ว</v-tab><v-tab value="rejected">ปฏิเสธ</v-tab>
    </v-tabs>
    <!-- แถบโหลดลอยทับขอบบน ไม่ดันรายการ -->
    <v-progress-linear :active="loading" indeterminate color="primary" absolute location="top" />
    <div ref="listEl" class="pr-list">
    <div v-for="r in paged" :key="r.id" class="pr-row">
      <v-avatar :color="KIND[r.kind]?.[1] || 'grey'" variant="tonal" rounded="lg"><v-icon :icon="KIND[r.kind]?.[2] || 'mdi-file-question-outline'" /></v-avatar>
      <div class="pr-main">
        <div class="font-weight-bold pr-l1">{{ r.name || r.user_email }}
          <v-chip size="x-small" variant="tonal" :color="KIND[r.kind]?.[1]" class="ml-1">{{ KIND[r.kind]?.[0] || r.kind }}</v-chip>
          <v-chip size="x-small" variant="tonal" :color="ST[r.status][1]" class="ml-1">{{ ST[r.status][0] }}</v-chip>
          <v-chip v-if="r.status === 'pending'" size="x-small" variant="tonal" :color="daysLeft(r) <= 7 ? 'error' : 'grey'" class="ml-1">{{ daysLeft(r) > 0 ? `เหลือ ${daysLeft(r)} วัน` : 'เกินกำหนดแล้ว' }}</v-chip>
        </div>
        <div class="text-caption pr-line" style="opacity:.65">{{ r.user_email }} · ยื่นเมื่อ {{ dateTime(r.created_at) }}<span v-if="r.handled_at"> · ดำเนินการ {{ dateTime(r.handled_at) }}</span></div>
        <!-- เหตุผล + บันทึกผล บรรทัดเดียว (ยาวเกินชี้ค้างดูเต็ม) -->
        <div class="text-body-2 pr-line" :title="fullNote(r)">
          <template v-if="r.reason">เหตุผล: {{ r.reason }}</template><span v-if="r.result_note" style="opacity:.7">{{ r.reason ? ' · ' : '' }}บันทึก: {{ r.result_note }}</span><template v-if="!r.reason && !r.result_note">-</template>
        </div>
      </div>
      <template v-if="r.status === 'pending'">
        <template v-if="r.kind === 'export'">
          <v-btn variant="tonal" size="small" prepend-icon="mdi-download" @click="downloading = r">ดาวน์โหลดข้อมูล</v-btn>
          <v-btn color="success" variant="tonal" size="small" prepend-icon="mdi-check" @click="note = ''; executing = r">ส่งให้แล้ว</v-btn>
        </template>
        <v-btn v-else color="error" variant="tonal" size="small" prepend-icon="mdi-account-remove" @click="note = ''; executing = r">ลบข้อมูล</v-btn>
        <v-btn variant="text" size="small" @click="note = ''; rejecting = r">ปฏิเสธ</v-btn>
      </template>
    </div>
      <div v-if="!loading && !list.length" class="text-center pa-8" style="opacity:.6">ไม่มีคำขอ — กด "สร้างคำขอ" เมื่อได้รับเรื่องจากผู้ใช้ทางโทรศัพท์ อีเมล หรือที่สำนักงาน</div>
    </div>
    <!-- แถบเปลี่ยนหน้าแสดงเสมอ (หน้าเดียวก็จองที่ไว้) กรอบจึงสูงเท่ากันทุกหน้า/ทุกแท็บ -->
    <div class="d-flex align-center justify-center pr-pager">
      <v-pagination v-if="pages > 1" v-model="page" :length="pages" density="comfortable" :total-visible="7" />
      <span class="text-caption ml-2" style="opacity:.6">{{ list.length }} คำขอ</span>
    </div>
  </v-card>

  <!-- ยืนยันก่อน แล้วจึงขอ PIN (กล่อง PIN อยู่ท้ายไฟล์) -->
  <Confirm :model-value="!!downloading" title="ดาวน์โหลดข้อมูลส่วนบุคคล" color="primary" :text="`ดาวน์โหลดไฟล์ข้อมูลทั้งหมดของ ${downloading?.user_email} เพื่อส่งให้เจ้าของข้อมูล — ไฟล์มีข้อมูลส่วนบุคคล เก็บรักษาให้ดีและลบทิ้งหลังส่งแล้ว`" confirm-text="ยืนยัน" @update:model-value="downloading = null" @confirm="confirmDownload" />
  <Confirm v-if="executing?.kind !== 'export'" :model-value="!!executing" title="ลบข้อมูลส่วนบุคคลของผู้ใช้" :text="`ล้างชื่อ อีเมล เบอร์โทร ช่องทางแจ้งเตือน และตำแหน่งของ ${executing?.user_email} และปิดบัญชี การกระทำนี้ย้อนกลับไม่ได้ (ใบแจ้งหนี้และบันทึกระบบที่กฎหมายกำหนดจะคงไว้โดยไม่ผูกชื่อ)`" confirm-text="ยืนยันลบ" @update:model-value="executing = null" @confirm="resolve('execute')" />
  <Confirm v-else :model-value="!!executing" title="ปิดคำขอสำเนาข้อมูล" :text="`ยืนยันว่าได้ส่งไฟล์ข้อมูลให้ ${executing?.user_email} แล้ว`" color="success" confirm-text="ยืนยัน" @update:model-value="executing = null" @confirm="resolve('execute')" />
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
      <v-btn-toggle v-model="form.kind" mandatory color="primary" variant="outlined" divided class="mb-6 w-100">
        <v-btn value="export" class="flex-grow-1" prepend-icon="mdi-file-download-outline">ขอสำเนาข้อมูล</v-btn>
        <v-btn value="delete" class="flex-grow-1" prepend-icon="mdi-account-remove-outline">ขอลบข้อมูล</v-btn>
      </v-btn-toggle>
      <v-autocomplete v-model="form.user" v-model:search="peopleQ" :items="people" :loading="peopleLoading" item-value="id" :item-title="userLabel" return-object
        label="เจ้าของข้อมูล *" prepend-inner-icon="mdi-account-search" no-filter no-data-text="ไม่พบผู้ใช้ — พิมพ์ชื่อ อีเมล หรือเบอร์โทร" class="mb-5"
        :hide-details="!missUser" :error-messages="missUser ? ['เลือกเจ้าของข้อมูล'] : []" />
      <v-select v-model="form.channel" :items="CHANNELS" label="ได้รับเรื่องทาง *" prepend-inner-icon="mdi-inbox-arrow-down-outline" class="mb-5"
        :hide-details="!missChannel" :error-messages="missChannel ? ['เลือกช่องทางที่ได้รับเรื่อง'] : []" />
      <v-textarea v-model="form.reason" label="เหตุผล / รายละเอียด *" :error-messages="missReason ? ['กรอกเหตุผลหรือรายละเอียด'] : []" rows="2" counter="440" maxlength="440" />
      <div class="d-flex justify-end ga-2 mt-4">
        <v-btn variant="text" @click="createDlg = false">ยกเลิก</v-btn>
        <v-btn color="primary" variant="elevated" :loading="busy" @click="create">บันทึกคำขอ</v-btn>
      </div>
    </v-card>
  </v-dialog>

  <!-- กรอก PIN ยืนยัน: หลังบ้านตรวจ PIN จริง · ผิด = ขึ้นข้อความให้กรอกใหม่ -->
  <PinDialog v-model="pinOpen" :title="pinJob?.title" :subtitle="pinJob?.subtitle" :action="(pin) => pinJob.run(pin)" />
</template>

<style scoped>
.tight-head { margin-bottom: 10px !important; }
.fill-card { margin-bottom: -24px; }
.pr-row { display: flex; align-items: center; gap: 12px; min-height: var(--pr-h, 74px); padding: 6px 0; border-bottom: 1px solid var(--line); }
.pr-main { flex: 1; min-width: 0; }
.pr-l1 { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pr-line { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pr-pager { height: 44px; }
.pr-list { display: flex; flex-direction: column; }
</style>
