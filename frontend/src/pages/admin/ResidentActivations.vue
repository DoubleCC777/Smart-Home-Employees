<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { postWithPin, auth } from '../../api.js';
import { HOUSE_ROLE, ago, dateTime } from '../../lib/format.js';
import { toast } from '../../lib/toast.js';
import { useServerTable } from '../../lib/useServerTable.js';
import PageHead from '../../components/PageHead.vue';
import PinDialog from '../../components/PinDialog.vue';

// คำขอเปิดใช้งานเว็บลูกบ้าน / ตั้ง PIN ใหม่ — แทนการยืนยันด้วย OTP ทาง SMS
// ขั้นตอน: โทรหาเบอร์ที่ลงทะเบียนไว้ (หรือให้ลูกบ้านมาที่สำนักงาน) ยืนยันตัวตน → กดยืนยันอนุมัติ → กรอก PIN ของเจ้าหน้าที่
const STATUS = {
  pending: ['รออนุมัติ', 'warning'], approved: ['อนุมัติแล้ว รอตั้ง PIN', 'info'], completed: ['เปิดใช้งานแล้ว', 'success'],
  rejected: ['ไม่อนุมัติ', 'error'], cancelled: ['ยกเลิก', 'grey'], expired: ['หมดอายุ', 'grey'],
};
const tabs = [['all', 'ทั้งหมด'], ['pending', 'รออนุมัติ'], ['approved', 'รอตั้ง PIN'], ['rejected', 'ไม่อนุมัติ'], ['completed', 'เปิดใช้งานแล้ว']];
const filters = ref({ status: 'all', q: '' }); // เปิดหน้ามาเลือก "ทั้งหมด" ก่อน
const t = useServerTable('/manage/resident-activations', filters, { size: 8 }); // หน้าละ 8 คำขอ (2 คอลัมน์ x 4 แถว) — แสดงข้อมูลครบทุกบรรทัด
const sub = computed(() => (filters.value.status === 'pending' ? `รออนุมัติ ${t.total.value} คำขอ` : `${t.total.value} รายการ`));

const dlg = ref(false); const cur = ref(null); const err = ref('');
const RELATION = { owner: 'เจ้าของบ้าน', family: 'สมาชิกครอบครัว', tenant: 'ผู้เช่า' };
const PURPOSE = { activate: ['เปิดใช้งานครั้งแรก', 'primary'], reset: ['ลืม PIN / ตั้งใหม่', 'secondary'], register: ['ลงทะเบียนใหม่', 'deep-purple'] };
function openApprove(item) { cur.value = item; err.value = ''; dlg.value = true; }
// ---- อนุมัติ / ไม่อนุมัติ: กดยืนยันในกล่อง -> กรอก PIN ของเจ้าหน้าที่ -> หลังบ้านตรวจ PIN แล้วจึงทำ
const pinOpen = ref(false); const pinJob = ref(null);
function askPin(job) {
  if (!auth.user?.has_pin) { toast.err('ต้องตั้ง PIN ก่อนจึงจะอนุมัติได้ — ตั้งได้ที่หน้า "บัญชีของฉัน"'); return false; }
  pinJob.value = job; pinOpen.value = true; return true;
}
const isPinErr = (e) => /PIN/.test(e.message); // PIN ผิด/ล็อก = ให้กล่อง PIN แจ้งแล้วกรอกใหม่ · อย่างอื่น = กลับไปที่กล่องอนุมัติพร้อมข้อความ
function approve() {
  const item = cur.value; const body = {}; // ไม่ต้องใช้รหัส 4 หลัก · ลงทะเบียนใหม่ = เจ้าของบ้านเสมอ (หลังบ้านกำหนด)
  if (!askPin({ title: 'กรอก PIN เพื่ออนุมัติ', subtitle: `อนุมัติ ${item.name} · ${fmtPhone(item.phone)}`, run: async (pin) => {
    try {
      await postWithPin(`/manage/resident-activations/${item.id}/approve`, body, pin);
      toast.ok(`อนุมัติ ${item.name} แล้ว — ลูกบ้านตั้ง PIN ได้ทันที`); t.load();
    } catch (e) {
      if (isPinErr(e)) throw e;
      err.value = e.message; dlg.value = true; t.load(); // เช่น คำขอถูกยกเลิก/อนุมัติไปแล้ว -> เปิดกล่องอนุมัติกลับพร้อมข้อความ
    }
  } })) return;
  err.value = ''; dlg.value = false;
}
const rdlg = ref(false); const reason = ref('');
const REASONS = ['ยืนยันตัวตนไม่ได้', 'ไม่ใช่ลูกบ้านของโครงการ', 'ติดต่อเจ้าของเบอร์ไม่ได้'];
function openReject(item) { cur.value = item; reason.value = ''; rdlg.value = true; }
function reject() {
  const item = cur.value; const why = reason.value;
  if (!askPin({ title: 'กรอก PIN เพื่อยืนยัน', subtitle: `ไม่อนุมัติคำขอของ ${item.name}`, run: async (pin) => {
    try { await postWithPin(`/manage/resident-activations/${item.id}/reject`, { reason: why }, pin); toast.ok('ปฏิเสธคำขอแล้ว'); t.load(); }
    catch (e) { if (isPinErr(e)) throw e; toast.err(e); }
  } })) return;
  rdlg.value = false;
}
const fmtPhone = (p) => (p?.length === 10 ? `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}` : p);
const device = (ua = '') => (/iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'เบราว์เซอร์');

// การ์ดสูงพอดีจอ: 10 ใบ (5 แถว x 2 คอลัมน์) + ปุ่มเปลี่ยนหน้า เต็มพื้นที่ถึงขอบล่างจอทุกขนาดจอ
const listEl = ref(null);
function fitCards() {
  const el = listEl.value; if (!el || !el.offsetParent) return;
  const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
  const cols = window.matchMedia('(min-width: 960px)').matches ? 2 : 1; // ตรงกับ .act-list ใน CSS
  const rows = Math.ceil(t.options.value.itemsPerPage / cols);
  const card = el.closest('.v-card'); const box = el.closest('.v-container');
  const gap = (box ? parseFloat(getComputedStyle(box).paddingBottom) || 0 : 0) + (parseFloat(getComputedStyle(card).marginBottom) || 0);
  const top = (el.getBoundingClientRect().top + window.scrollY) / z;
  const free = window.innerHeight / z - top - gap - 16 - 58; // ขอบล่างการ์ด + ปุ่มเปลี่ยนหน้า (+2 กันเศษทศนิยม)
  const exact = (free - (rows - 1) * 10) / rows;
  let h = Math.max(64, Math.min(150, Math.floor(exact)));
  // กันการ์ดสั่น: ค่าวัดแกว่งเศษพิกเซลบางจอ — ต่างจากเดิมแค่ 1 และที่ว่างแทบไม่ต่าง = คงค่าเดิม
  const cur = parseFloat(el.style.getPropertyValue('--act-h'));
  if (cur && Math.abs(h - cur) === 1 && exact > cur - 0.2 && exact < cur + 1.3) h = cur;
  el.style.setProperty('--act-h', `${h}px`);
  // จองความสูงพื้นที่การ์ดไว้ ระหว่างสลับชุดการ์ด ปุ่มเปลี่ยนหน้าจะไม่กระโดดขึ้นลง
  el.style.minHeight = `${rows * h + (rows - 1) * 10}px`;
}
const refit = () => requestAnimationFrame(fitCards);
watch(() => [t.items.value, t.loading.value], refit);

// เปลี่ยนหน้า/แท็บแบบลื่น: การ์ดชุดเดิมเลื่อนออก ชุดใหม่เลื่อนเข้า (หน้าถัดไป = เลื่อนจากขวา · ย้อนกลับ = จากซ้าย · เปลี่ยนแท็บ/ค้นหา = จางเข้า)
// ข้อมูลรีเฟรชอัตโนมัติทุก 20 วินาทีจะไม่เล่นภาพเคลื่อนไหว (หน้าเดิม แท็บเดิม)
const anim = ref('act-fade'); const listKey = ref(0); let lastSig = '';
// กดแล้วการ์ดชุดเดิมจางลงทันที (ระหว่างรอข้อมูล) ให้รู้ว่ากดติดแล้ว — ไม่จางตอนรีเฟรชอัตโนมัติ
const busy = ref(false);
watch(() => [filters.value.status, filters.value.q], () => { busy.value = true; });
watch(() => t.loading.value, (v) => { if (!v) busy.value = false; }); // โหลดเสร็จ (หรือผิดพลาด) = เลิกจาง
function goPage(p) { busy.value = true; anim.value = p > t.options.value.page ? 'act-next' : 'act-prev'; t.load({ page: p }); }
watch(() => t.items.value, () => {
  const filt = `${filters.value.status}|${filters.value.q}`;
  const sig = `${filt}|${t.options.value.page}`;
  busy.value = false;
  if (sig === lastSig) return; // รีเฟรชอัตโนมัติ: หน้าเดิม ไม่ต้องเคลื่อนไหว
  if (!lastSig.startsWith(`${filt}|`)) anim.value = 'act-fade'; // เปลี่ยนแท็บ/ค้นหา = จางเข้า (เปลี่ยนหน้า = ใช้ทิศที่ goPage ตั้งไว้)
  lastSig = sig; listKey.value++;
});

let timer; let ro;
onMounted(() => {
  t.load();
  refit();
  window.addEventListener('resize', refit);
  ro = new ResizeObserver(refit); ro.observe(document.body); // ย่อ/ขยายหน้าต่าง หรือหน้าเว็บปรับขนาดตามจอ
  timer = setInterval(() => { if (['pending', 'all'].includes(filters.value.status) && !dlg.value && !rdlg.value) t.load(); }, 20000);
});
onBeforeUnmount(() => { clearInterval(timer); window.removeEventListener('resize', refit); ro?.disconnect(); });
</script>

<template>
  <PageHead class="tight-head" title="คำขอเปิดใช้งานลูกบ้าน" :sub="sub" />
  <v-alert variant="tonal" color="info" icon="mdi-shield-check-outline" density="compact" class="mb-3 text-body-2">
    <b>ก่อนอนุมัติ</b> โทรหาเบอร์ที่ขอ (หรือให้ลูกบ้านมาที่สำนักงาน) เพื่อยืนยันว่าเป็นเจ้าของเบอร์จริง
    แล้วกด <b>อนุมัติ</b> และกรอก PIN ของคุณ — ป้องกันคนอื่นแอบใช้เบอร์ของลูกบ้าน
  </v-alert>
  <v-card class="pa-4 fill-card">
    <div class="d-flex flex-wrap align-center ga-3 mb-3">
      <v-chip-group v-model="filters.status" mandatory selected-class="text-primary">
        <v-chip v-for="[k, l] in tabs" :key="k" :value="k" variant="tonal" filter>{{ l }}</v-chip>
      </v-chip-group>
      <v-text-field v-model="filters.q" prepend-inner-icon="mdi-magnify" label="ค้นหาชื่อ / เบอร์โทร" clearable density="compact" hide-details style="max-width:320px" class="ml-auto" />
    </div>

    <!-- แถบกำลังโหลดลอยทับขอบบนการ์ด ไม่ดันรายการให้กระตุก -->
    <v-progress-linear :active="t.loading.value" indeterminate color="primary" absolute location="top" />
    <div v-if="!t.loading.value && !t.items.value.length" class="text-center py-12" style="opacity:.7">
      <v-icon size="48">mdi-inbox-outline</v-icon>
      <div class="mt-2">{{ filters.status === 'pending' ? 'ไม่มีคำขอรออนุมัติ' : 'ไม่มีรายการ' }}</div>
    </div>

    <div ref="listEl" class="list-wrap" :class="{ busy }">
    <Transition :name="anim" mode="out-in">
    <div :key="listKey" class="act-list">
      <!-- การ์ดแบบกระชับ 2 บรรทัด: ชื่อ ป้าย เบอร์ / บ้าน เวลา เครื่อง — หน้าละ 10 ใบพอดีจอ (ชี้ที่บรรทัดล่างเพื่อดูเวลาเต็ม) -->
      <div v-for="item in t.items.value" :key="item.id" class="act" :class="{ pending: item.status === 'pending' }">
        <v-avatar size="36" color="primary" variant="tonal">{{ (item.name || '?').replace(/^(คุณ|นาย|นางสาว|นาง)\s*/, '')[0] }}</v-avatar>
        <div class="grow">
          <div class="line1">
            <span class="font-weight-bold nm">{{ item.name }}</span>
            <v-chip size="x-small" variant="tonal" :color="PURPOSE[item.purpose]?.[1]">{{ PURPOSE[item.purpose]?.[0] }}</v-chip>
            <v-chip v-if="filters.status === 'all'" size="x-small" variant="tonal" :color="STATUS[item.status]?.[1]">{{ STATUS[item.status]?.[0] }}</v-chip>
            <a :href="`tel:${item.phone}`" class="phone"><v-icon size="14">mdi-phone</v-icon> {{ fmtPhone(item.phone) }}</a>
          </div>
          <!-- ข้อมูลครบ ไม่ตัดคำ: บ้าน / ส่งคำขอเมื่อไร จากเครื่องอะไร / ผู้ตรวจ + เหตุผล -->
          <div class="line2">
            <template v-if="item.purpose === 'register'">แจ้งว่าเป็น<b>{{ RELATION[item.reg_relation] || 'ลูกบ้าน' }}</b> บ้าน {{ item.reg_house_unit || item.reg_unit_no }} · {{ item.reg_project }}</template>
            <template v-else><span v-for="(h, i) in item.houses" :key="h.house_id">{{ i ? ' · ' : '' }}บ้าน {{ h.unit_no }} {{ h.project }} ({{ HOUSE_ROLE[h.role] }})</span></template>
          </div>
          <div class="line3">
            ส่งคำขอ {{ ago(item.created_at) }} ({{ dateTime(item.created_at) }}) จาก {{ device(item.user_agent) }}
            <template v-if="item.reviewed_at"> · ตรวจโดย {{ item.reviewed_by_name || 'ระบบ' }} {{ ago(item.reviewed_at) }}</template>
            <template v-if="item.reason"> · เหตุผล: <b>{{ item.reason }}</b></template>
          </div>
        </div>
        <div v-if="item.status === 'pending'" class="actions">
          <v-btn color="success" variant="elevated" size="small" prepend-icon="mdi-check" @click="openApprove(item)">อนุมัติ</v-btn>
          <v-btn variant="text" color="error" size="small" @click="openReject(item)">ไม่อนุมัติ</v-btn>
        </div>
      </div>
    </div>
    </Transition>
    </div>
    <div v-if="t.total.value > t.options.value.itemsPerPage" class="d-flex justify-center mt-3">
      <v-pagination :model-value="t.options.value.page" :length="Math.ceil(t.total.value / t.options.value.itemsPerPage)" density="comfortable" :total-visible="7" @update:model-value="goPage" />
    </div>
  </v-card>

  <v-dialog v-model="dlg" max-width="440">
    <v-card v-if="cur" class="pa-5">
      <div class="text-h6 font-weight-bold">อนุมัติ {{ cur.name }}</div>
      <div class="text-body-2 mt-1" style="opacity:.8">
        1) โทร <a :href="`tel:${cur.phone}`" class="phone">{{ fmtPhone(cur.phone) }}</a> (เบอร์ที่ลงทะเบียนไว้) เพื่อยืนยันตัวตน
        <template v-if="cur.purpose === 'register'"><br>2) ตรวจว่าเป็น<b>เจ้าของบ้าน</b> {{ cur.reg_house_unit || cur.reg_unit_no }} จริง — อนุมัติแล้วจะได้สิทธิ์เจ้าของบ้าน</template>
      </div>
      <v-alert v-if="err" type="error" variant="tonal" density="compact" class="mt-3">{{ err }}</v-alert>
      <div class="d-flex justify-end ga-2 mt-5"><v-btn variant="text" @click="dlg = false">ยกเลิก</v-btn><v-btn color="success" variant="elevated" @click="approve">ยืนยันอนุมัติ</v-btn></div>
    </v-card>
  </v-dialog>

  <v-dialog v-model="rdlg" max-width="440">
    <v-card v-if="cur" class="pa-5">
      <div class="text-h6 font-weight-bold mb-3">ไม่อนุมัติคำขอของ {{ cur.name }}</div>
      <div class="d-flex flex-wrap ga-2 mb-3"><v-chip v-for="r in REASONS" :key="r" size="small" variant="tonal" @click="reason = r">{{ r }}</v-chip></div>
      <v-textarea v-model="reason" label="เหตุผล (ลูกบ้านจะเห็นข้อความนี้)" rows="2" auto-grow counter="200" maxlength="200" />
      <div class="d-flex justify-end ga-2 mt-2"><v-btn variant="text" @click="rdlg = false">ยกเลิก</v-btn><v-btn color="error" variant="elevated" @click="reject">ยืนยันไม่อนุมัติ</v-btn></div>
    </v-card>
  </v-dialog>

  <!-- กรอก PIN ยืนยัน (หลังบ้านตรวจ PIN จริง · ผิด = ขึ้นข้อความให้กรอกใหม่) -->
  <PinDialog v-model="pinOpen" :title="pinJob?.title" :subtitle="pinJob?.subtitle" :action="(pin) => pinJob.run(pin)" />
</template>

<style scoped>
.tight-head { margin-bottom: 10px !important; }
.fill-card { margin-bottom: -24px; }
/* จอคอม: 2 คอลัมน์ · มือถือ: คอลัมน์เดียว */
/* ภาพเคลื่อนไหวตอนเปลี่ยนหน้า/แท็บ */
.act-next-enter-active, .act-next-leave-active, .act-prev-enter-active, .act-prev-leave-active, .act-fade-enter-active, .act-fade-leave-active { transition: opacity 0.18s ease, transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1); }
.act-next-enter-from { opacity: 0; transform: translateX(32px); }
.act-next-leave-to { opacity: 0; transform: translateX(-32px); }
.act-prev-enter-from { opacity: 0; transform: translateX(-32px); }
.act-prev-leave-to { opacity: 0; transform: translateX(32px); }
.act-fade-enter-from, .act-fade-leave-to { opacity: 0; transform: translateY(6px); }
@media (prefers-reduced-motion: reduce) { .act-next-enter-active, .act-next-leave-active, .act-prev-enter-active, .act-prev-leave-active, .act-fade-enter-active, .act-fade-leave-active { transition: none; } }
.list-wrap { transition: opacity 0.15s ease; }
.list-wrap.busy { opacity: 0.45; pointer-events: none; }
.act-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; }
@media (min-width: 960px) { .act-list { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
.act { min-height: var(--act-h, 64px); display: flex; gap: 10px; align-items: center; padding: 8px 12px; border-radius: 14px; border: 1px solid var(--line-2, rgba(128, 128, 128, 0.2)); }
.act.pending { border-color: rgba(245, 158, 11, 0.5); background: rgba(245, 158, 11, 0.06); }
.grow { flex: 1; min-width: 0; }
.actions { display: flex; flex-direction: column; gap: 2px; align-items: stretch; flex: none; }
.line1 { display: flex; flex-wrap: wrap; align-items: center; column-gap: 6px; row-gap: 2px; min-width: 0; font-size: 1.02rem; }
.line1 .nm { flex: none; } /* ชื่อแสดงเต็มเสมอ */
.line1 .phone { margin-left: 4px; font-size: 0.9rem; }
.line2 { font-size: 0.9rem; opacity: 0.8; margin-top: 3px; }
.line3 { font-size: 0.8rem; opacity: 0.6; margin-top: 2px; }
.phone { color: inherit; font-weight: 600; }
@media (max-width: 600px) { .act { flex-wrap: wrap; } .actions { flex-direction: row; width: 100%; } .actions .v-btn { flex: 1; } }
</style>
