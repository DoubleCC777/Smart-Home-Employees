<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import PinPad from '@/components/auth/PinPad.vue';
import { useAuthStore } from '@/stores/auth';
import { useHouseStore } from '@/stores/house';
import { authService } from '@/services/auth.service';
import { initialOf } from '@/utils/format';
import LegalDialog from '@/components/pdpa/LegalDialog.vue';
import AvatarPicker from '@/components/avatar/AvatarPicker.vue';
import { consentService } from '@/services/consent.service';
import type { ConsentPurpose, Legal, LegalDoc } from '@/types';
import { privacyApi, type DataRequest } from '@/services/features.service';

const auth = useAuthStore();
const house = useHouseStore();
const router = useRouter();
const roleLabel: Record<string, string> = { owner: 'เจ้าของบ้าน', member: 'สมาชิก', guest: 'ผู้เยี่ยม' };

// เปลี่ยน PIN: PIN เดิม → PIN ใหม่ → ยืนยัน
const dialog = ref(false);
const stage = ref<'current' | 'next' | 'confirm'>('current');
const current = ref('');
const next = ref('');
const error = ref('');
const busy = ref(false);
const done = ref(false);

function openChange() { dialog.value = true; stage.value = 'current'; error.value = ''; done.value = false; }
function onCurrent(p: string) { current.value = p; error.value = ''; stage.value = 'next'; }
function onNext(p: string) { next.value = p; error.value = ''; stage.value = 'confirm'; }
async function onConfirm(p: string) {
  if (p !== next.value) { error.value = 'PIN ไม่ตรงกัน'; setTimeout(() => { stage.value = 'next'; }, 600); return; }
  busy.value = true;
  try {
    await authService.changePin(current.value, next.value);
    done.value = true;
    setTimeout(() => { dialog.value = false; }, 1200);
  } catch (e) {
    error.value = (e as Error).message;
    setTimeout(() => { stage.value = 'current'; }, 900);
  } finally {
    busy.value = false;
  }
}
function logout() { auth.logout(); router.replace('/login'); }

// PDPA: ดูสถานะความยินยอม · เปิด/ถอนความยินยอมที่ไม่บังคับ · อ่านเอกสารฉบับเต็ม
const legal = ref<Legal | null>(null);
const pdpaBusy = ref<ConsentPurpose | ''>('');
const pdpaMsg = ref('');
const reading = ref(false);
const readingDoc = ref<LegalDoc | null>(null);
onMounted(async () => {
  try { await auth.loadConsent(); } catch { /* แสดงจาก cache */ }
  try { legal.value = await consentService.legal(); } catch { /* ปุ่มอ่านฉบับเต็มจะไม่แสดง */ }
});
async function toggle(k: ConsentPurpose, v: boolean | null) {
  pdpaBusy.value = k;
  pdpaMsg.value = '';
  try {
    await auth.updateConsent({ [k]: !!v });
    pdpaMsg.value = v ? 'บันทึกความยินยอมแล้ว' : 'ถอนความยินยอมแล้ว';
  } catch (e) { pdpaMsg.value = (e as Error).message; } finally { pdpaBusy.value = ''; }
}
function read(k: 'terms' | 'privacy') { if (!legal.value) return; readingDoc.value = legal.value.documents[k]; reading.value = true; }
// PDPA: สิทธิ์ของเจ้าของข้อมูล — ขอสำเนาข้อมูล (ดาวน์โหลดทันที) · ขอลบบัญชี (นิติบุคคล/ผู้ดูแลดำเนินการภายใน 30 วัน)
const reqs = ref<DataRequest[]>([]);
const rightsBusy = ref('');
const rightsMsg = ref('');
const delDlg = ref(false);
const delReason = ref('');
const delConfirm = ref(false);
const REQ_ST: Record<string, [string, string]> = { pending: ['รอดำเนินการ', 'warn'], done: ['ดำเนินการแล้ว', 'ok'], rejected: ['ไม่อนุมัติ', 'bad'] };
const pendingDelete = computed(() => reqs.value.some((r) => r.kind === 'delete' && r.status === 'pending'));
async function loadReqs() { try { reqs.value = await privacyApi.requests(); } catch { /* ไม่แสดง */ } }
async function downloadMine() {
  rightsBusy.value = 'export'; rightsMsg.value = '';
  try {
    const blob = await privacyApi.exportMine();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ข้อมูลของฉัน-${new Date().toISOString().slice(0, 10)}.json`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    rightsMsg.value = 'ดาวน์โหลดสำเนาข้อมูลแล้ว';
  } catch (e) { rightsMsg.value = (e as Error).message; } finally { rightsBusy.value = ''; }
}
async function requestDelete() {
  rightsBusy.value = 'delete';
  try { await privacyApi.requestDeletion(delReason.value); delDlg.value = false; rightsMsg.value = 'ส่งคำขอลบบัญชีแล้ว — จะได้รับแจ้งผลภายใน 30 วัน'; await loadReqs(); }
  catch (e) { rightsMsg.value = (e as Error).message; delDlg.value = false; } finally { rightsBusy.value = ''; }
}
onMounted(loadReqs);
const fmtDate = (s: string | null) => (s ? new Date(s).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
</script>

<template>
  <div class="wrap">
    <div class="card glass me">
      <div class="avatar">{{ initialOf(auth.user?.name || '') }}</div>
      <div>
        <div class="name">{{ auth.user?.name }}</div>
        <div class="muted">{{ auth.user?.phone || '-' }}</div>
      </div>
    </div>

    <div class="card glass">
      <div class="st">บ้านของฉัน</div>
      <div v-for="h in house.houses" :key="h.id" class="hrow" :class="{ on: h.id === house.currentId }" @click="house.select(h.id); house.loadDashboard()">
        <v-icon>mdi-home-variant-outline</v-icon>
        <div class="grow"><div class="font-weight-medium">บ้าน {{ h.unit_no }}</div><div class="muted text-body-2">{{ h.project }}</div></div>
        <v-chip size="small" variant="tonal" color="secondary">{{ roleLabel[h.role] }}</v-chip>
      </div>
    </div>

    <div class="card glass">
      <div class="st">ความปลอดภัย</div>
      <button class="hrow" @click="openChange"><v-icon>mdi-lock-reset</v-icon><div class="grow">เปลี่ยน PIN</div><v-icon class="muted">mdi-chevron-right</v-icon></button>
      <button class="hrow" @click="auth.locked = true"><v-icon>mdi-lock-outline</v-icon><div class="grow">ล็อกหน้าจอตอนนี้</div><v-icon class="muted">mdi-chevron-right</v-icon></button>
      <button class="hrow danger" @click="logout"><v-icon>mdi-logout</v-icon><div class="grow">ออกจากระบบ</div></button>
    </div>

    <div v-if="auth.consent" class="card glass">
      <div class="st">ความเป็นส่วนตัว (PDPA)</div>
      <div v-for="k in (['terms', 'privacy'] as const)" :key="k" class="hrow static">
        <v-icon :color="auth.consent.purposes[k].granted ? 'success' : 'warning'">{{ auth.consent.purposes[k].granted ? 'mdi-check-decagram' : 'mdi-alert-circle-outline' }}</v-icon>
        <div class="grow">
          <div class="font-weight-medium">{{ auth.consent.purposes[k].title }}</div>
          <div class="muted text-body-2">
            {{ auth.consent.purposes[k].granted ? `ยอมรับแล้ว · ฉบับ ${auth.consent.purposes[k].version}` : 'ยังไม่ยอมรับ' }}{{ auth.consent.purposes[k].at ? ` · ${fmtDate(auth.consent.purposes[k].at)}` : '' }}
          </div>
        </div>
        <v-btn v-if="legal" variant="text" color="accent" size="small" @click="read(k)">อ่าน</v-btn>
      </div>
      <div v-for="k in (['location', 'marketing'] as const)" :key="k" class="hrow static">
        <v-icon>{{ k === 'location' ? 'mdi-map-marker-radius-outline' : 'mdi-bullhorn-outline' }}</v-icon>
        <div class="grow">
          <div class="font-weight-medium">{{ auth.consent.purposes[k].title }}</div>
          <div class="muted text-body-2">{{ auth.consent.purposes[k].desc }}</div>
        </div>
        <v-switch
          :model-value="auth.consent.purposes[k].granted"
          :loading="pdpaBusy === k"
          :disabled="!!pdpaBusy"
          color="primary" hide-details inset density="compact"
          :aria-label="auth.consent.purposes[k].title"
          @update:model-value="toggle(k, $event)"
        />
      </div>
      <div v-if="pdpaMsg" class="text-body-2 text-accent px-2 pt-1">{{ pdpaMsg }}</div>
    </div>

    <div class="card glass">
      <div class="st">สิทธิ์ในข้อมูลของฉัน</div>
      <button class="hrow" :disabled="rightsBusy === 'export'" @click="downloadMine">
        <v-icon>mdi-download-outline</v-icon>
        <div class="grow"><div class="font-weight-medium">ขอสำเนาข้อมูลของฉัน</div><div class="muted text-body-2">ดาวน์โหลดข้อมูลส่วนบุคคลทั้งหมดที่ระบบเก็บไว้ (ไฟล์ JSON)</div></div>
        <v-progress-circular v-if="rightsBusy === 'export'" indeterminate size="18" width="2" /><v-icon v-else class="muted">mdi-chevron-right</v-icon>
      </button>
      <button class="hrow danger" :disabled="pendingDelete" @click="delDlg = true; delConfirm = false; delReason = ''">
        <v-icon>mdi-account-remove-outline</v-icon>
        <div class="grow"><div class="font-weight-medium">ขอลบบัญชีและข้อมูล</div><div class="muted text-body-2">{{ pendingDelete ? 'มีคำขอที่รอดำเนินการอยู่' : 'ส่งคำขอให้ผู้ดูแลลบข้อมูลของคุณ' }}</div></div>
        <v-icon class="muted">mdi-chevron-right</v-icon>
      </button>
      <div v-for="r in reqs" :key="r.id" class="hrow static">
        <v-icon>{{ r.kind === 'delete' ? 'mdi-delete-clock-outline' : 'mdi-file-export-outline' }}</v-icon>
        <div class="grow">
          <div class="font-weight-medium">{{ r.kind === 'delete' ? 'คำขอลบข้อมูล' : 'คำขอสำเนาข้อมูล' }} · {{ fmtDate(r.created_at) }}</div>
          <div v-if="r.result_note" class="muted text-body-2">{{ r.result_note }}</div>
        </div>
        <span class="pill" :class="REQ_ST[r.status]?.[1]">{{ REQ_ST[r.status]?.[0] || r.status }}</span>
      </div>
      <div v-if="rightsMsg" class="text-body-2 text-accent px-2 pt-1">{{ rightsMsg }}</div>
      <div class="muted text-caption px-2 pt-2">แก้ไขชื่อหรือข้อมูลอื่น ติดต่อนิติบุคคลของโครงการ</div>
    </div>

    <v-dialog v-model="delDlg" max-width="440">
      <div class="glass glass-strong pa-6">
        <div class="dlg-t">ขอลบบัญชีและข้อมูล</div>
        <p class="muted text-body-2">ผู้ดูแลระบบจะลบบัญชี ข้อมูลส่วนตัว และสิทธิ์ในบ้านทุกหลังของคุณ ภายใน 30 วัน (ข้อมูลที่กฎหมายกำหนดให้เก็บ เช่น ใบแจ้งหนี้ จะเก็บต่อตามระยะเวลาที่กำหนด) · ระหว่างรอยังใช้งานได้ตามปกติ</p>
        <v-textarea v-model="delReason" label="เหตุผล (ไม่บังคับ)" rows="2" auto-grow maxlength="500" hide-details class="mb-3" />
        <v-checkbox v-model="delConfirm" hide-details density="compact" label="ฉันเข้าใจว่าเมื่อลบแล้วจะกู้คืนไม่ได้" />
        <div class="d-flex justify-end ga-2 mt-3">
          <v-btn variant="text" @click="delDlg = false">ยกเลิก</v-btn>
          <v-btn color="error" variant="flat" :disabled="!delConfirm" :loading="rightsBusy === 'delete'" @click="requestDelete">ส่งคำขอ</v-btn>
        </div>
      </div>
    </v-dialog>

    <div class="card glass"><AvatarPicker /></div>

    <LegalDialog v-model="reading" :doc="readingDoc" :version="auth.consent?.version" />

    <v-dialog v-model="dialog" max-width="420">
      <div class="glass glass-strong pa-6">
        <div v-if="done" class="text-center py-8"><v-icon size="56" color="success">mdi-check-circle</v-icon><div class="mt-2 text-h6">เปลี่ยน PIN แล้ว</div></div>
        <PinPad v-else-if="stage === 'current'" title="ใส่ PIN ปัจจุบัน" :error="error" :busy="busy" @complete="onCurrent" />
        <PinPad v-else-if="stage === 'next'" title="ตั้ง PIN ใหม่" subtitle="ห้ามเลขเรียงหรือเลขซ้ำ" :error="error" @complete="onNext" />
        <PinPad v-else title="ยืนยัน PIN ใหม่" :error="error" :busy="busy" @complete="onConfirm" />
      </div>
    </v-dialog>
  </div>
</template>

<style scoped>
.wrap { max-width: 620px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
.card { padding: 16px; }
.me { display: flex; align-items: center; gap: 14px; }
.avatar { width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; font-size: 26px; font-weight: 700; background: var(--grad); }
.name { font-size: 20px; font-weight: 700; }
.st { font-weight: 700; color: var(--secondary); margin-bottom: 6px; }
.hrow { width: 100%; display: flex; align-items: center; gap: 12px; padding: 12px 8px; min-height: 56px; border-radius: 14px; background: transparent; border: 0; color: var(--text); font: inherit; text-align: left; cursor: pointer; }
.hrow:hover, .hrow.on { background: rgba(var(--text-rgb), 0.07); }
.hrow:disabled { opacity: .55; cursor: default; }
.card > * { position: relative; z-index: 1; }
.pill { font-size: 12px; padding: 3px 10px; border-radius: 999px; white-space: nowrap; }
.pill.ok { background: rgba(127, 224, 176, 0.16); color: var(--ok-text); }
.pill.bad { background: rgba(255, 122, 138, 0.16); color: var(--bad-text); }
.pill.warn { background: rgba(255, 179, 107, 0.18); color: var(--warn-text); }
.dlg-t { font-size: 19px; font-weight: 800; margin-bottom: 8px; }
.glass-strong > * { position: relative; z-index: 1; }
.hrow.danger { color: var(--bad-text); }
.hrow.static { cursor: default; }
.hrow.static:hover { background: transparent; }
.grow { flex: 1; min-width: 0; }
</style>
