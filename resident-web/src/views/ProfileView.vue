<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import PinPad from '@/components/auth/PinPad.vue';
import { useAuthStore } from '@/stores/auth';
import { useHouseStore } from '@/stores/house';
import { authService } from '@/services/auth.service';
import { initialOf } from '@/utils/format';
import LegalDialog from '@/components/pdpa/LegalDialog.vue';
import { consentService } from '@/services/consent.service';
import type { ConsentPurpose, Legal, LegalDoc } from '@/types';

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
      <div class="muted text-caption px-2 pt-2">
        ต้องการขอสำเนา แก้ไข หรือลบข้อมูลส่วนบุคคล หรือยกเลิกการใช้งานทั้งหมด กรุณาติดต่อนิติบุคคลของโครงการ
      </div>
    </div>

    <div class="card glass muted text-body-2">
      <v-icon size="18">mdi-account-cog-outline</v-icon> เลือกตัวละคร (Avatar) ประจำบ้านจะเปิดในส่วนที่ 3
    </div>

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
.avatar { width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; font-size: 26px; font-weight: 700; background: linear-gradient(135deg, var(--brand-2), var(--brand)); }
.name { font-size: 20px; font-weight: 700; }
.st { font-weight: 700; color: var(--secondary); margin-bottom: 6px; }
.hrow { width: 100%; display: flex; align-items: center; gap: 12px; padding: 12px 8px; min-height: 56px; border-radius: 14px; background: transparent; border: 0; color: var(--text); font: inherit; text-align: left; cursor: pointer; }
.hrow:hover, .hrow.on { background: rgba(var(--brand-rgb), 0.2); }
.hrow.danger { color: var(--bad-text); }
.hrow.static { cursor: default; }
.hrow.static:hover { background: transparent; }
.grow { flex: 1; min-width: 0; }
</style>
