<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import PinPad from '@/components/auth/PinPad.vue';
import ConsentForm from '@/components/pdpa/ConsentForm.vue';
import { useAuthStore } from '@/stores/auth';
import { ApiError, USE_MOCK } from '@/services/api';
import { consentService } from '@/services/consent.service';
import { api } from '@/services/features.service';
import type { ActivationRequest, ActivationState, ConsentChoice, Legal } from '@/types';

// ขั้นตอน:
//   เบอร์โทร → (ยังไม่ยอมรับเงื่อนไข) ขอความยินยอม PDPA →
//     มี PIN: ใส่ PIN
//     ยังไม่มี PIN / ลืม PIN: ส่งคำขอ → รอนิติบุคคลอนุมัติในหลังบ้าน (บอกรหัส 4 หลัก) → ตั้ง PIN → ยืนยัน PIN
//     (ถ้าหลังบ้านตั้งเป็นโหมด SMS: OTP → ตั้ง PIN)
type Step = 'phone' | 'register' | 'consent' | 'pin' | 'otp' | 'waiting' | 'closed' | 'setpin' | 'confirmpin';
type After = 'pin' | 'otp' | 'activate' | 'register';

const auth = useAuthStore();
const router = useRouter();
const route = useRoute();

const step = ref<Step>('phone');
const phone = ref(auth.phone ? formatPhone(auth.phone) : '');
const masked = ref('');
const otp = ref('');
const devCode = ref('');
const setupToken = ref('');
const firstPin = ref('');
const welcomeName = ref('');
const busy = ref(false);
const error = ref('');
const cooldown = ref(0);
const resetting = ref(route.query.forgot === '1');
const recovery = ref<'approval' | 'otp'>('approval');
let timer: number | undefined;

// PDPA: ความยินยอมที่ผู้ใช้เลือก จะส่งไปพร้อมคำขอ/PIN และบันทึกที่หลังบ้านเมื่อยืนยันตัวตนสำเร็จ
const legal = ref<Legal | null>(null);
const consents = ref<ConsentChoice | undefined>();
const afterConsent = ref<After>('pin');

const digits = computed(() => phone.value.replace(/\D/g, ''));
const phoneValid = computed(() => /^0\d{9}$/.test(digits.value) || /^0\d{8}$/.test(digits.value));

function formatPhone(v: string) {
  const d = v.replace(/\D/g, '').slice(0, 10);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
}
function onPhoneInput(v: string) { phone.value = formatPhone(v); error.value = ''; }

function startCooldown(sec: number) {
  cooldown.value = sec;
  window.clearInterval(timer);
  timer = window.setInterval(() => { cooldown.value -= 1; if (cooldown.value <= 0) window.clearInterval(timer); }, 1000);
}

async function run<T>(fn: () => Promise<T>) {
  busy.value = true;
  error.value = '';
  try { return await fn(); } catch (e) {
    error.value = (e as Error).message;
    // หลังบ้านแจ้ง 428 = ต้องยอมรับเงื่อนไขก่อน (เช่น เงื่อนไขเพิ่งเปลี่ยนเวอร์ชัน)
    if (e instanceof ApiError && e.status === 428) { consents.value = undefined; void openConsent(step.value === 'pin' ? 'pin' : afterConsent.value); }
    return undefined;
  } finally { busy.value = false; }
}

async function openConsent(next: After) {
  afterConsent.value = next;
  if (!legal.value) {
    busy.value = true;
    try { legal.value = await consentService.legal(); } catch (e) { error.value = (e as Error).message; return; } finally { busy.value = false; }
  }
  step.value = 'consent';
}

function go(next: After) {
  if (next === 'pin') step.value = 'pin';
  else if (next === 'register') return sendRegistration();
  else if (next === 'otp') return sendOtp(resetting.value ? 'reset' : 'login');
  else return sendRequest();
}

async function onConsent(c: ConsentChoice) {
  consents.value = c;
  error.value = '';
  await go(afterConsent.value);
}

async function submitPhone() {
  if (!phoneValid.value) { error.value = 'กรอกเบอร์มือถือ 10 หลัก เช่น 081-234-5678'; return; }
  const r = await run(() => auth.start(digits.value));
  if (!r) return;
  masked.value = r.phone;
  recovery.value = r.recovery === 'otp' || r.next === 'otp' ? 'otp' : 'approval';
  auth.rememberPhone(digits.value);
  consents.value = undefined;
  if (r.next === 'register') { await openRegister(); return; }
  const next: After = r.next === 'pin' && !resetting.value ? 'pin' : recovery.value === 'otp' ? 'otp' : 'activate';
  if (r.consentRequired) { await openConsent(next); return; }
  await go(next);
}

// ---------- โหมด SMS (สำรอง) ----------
async function sendOtp(purpose: 'login' | 'reset' = 'login') {
  const r = await run(() => auth.requestOtp(digits.value, purpose));
  if (!r) return;
  masked.value = r.phone;
  devCode.value = r.devCode || '';
  otp.value = '';
  step.value = 'otp';
  startCooldown(r.cooldown);
}
async function submitOtp(code = otp.value) {
  if (code.length !== 6) return;
  const r = await run(() => auth.verifyOtp(digits.value, code, consents.value));
  if (!r) { otp.value = ''; return; }
  setupToken.value = r.setupToken;
  welcomeName.value = r.name;
  firstPin.value = '';
  step.value = 'setpin';
}

// ---------- คำขอเปิดใช้งาน รอหลังบ้านอนุมัติ ----------
// เก็บคำขอไว้ในเครื่อง ปิดแอปแล้วกลับมาดูสถานะต่อได้ (รหัสลับใช้ได้เฉพาะคำขอนี้ และตั้ง PIN ได้หลังอนุมัติเท่านั้น)
const ACT_KEY = 'rh_activation';
type Saved = ActivationRequest & { digits: string };
const act = ref<Saved | null>(readSaved());
const actState = ref<ActivationState>('pending');
const actReason = ref('');
const lastCheck = ref(0);
let poll: number | undefined;

function readSaved(): Saved | null {
  try {
    const v = JSON.parse(localStorage.getItem(ACT_KEY) || 'null') as Saved | null;
    return v && new Date(v.expiresAt) > new Date() ? v : null;
  } catch { return null; }
}
function save(v: Saved | null) {
  act.value = v;
  if (v) localStorage.setItem(ACT_KEY, JSON.stringify(v)); else localStorage.removeItem(ACT_KEY);
}

// ---------- ลงทะเบียนเอง (เบอร์ที่ยังไม่มีในระบบ) ----------
const projects = ref<{ id: string; name: string }[]>([]);
const reg = ref({ name: '', project_id: '', unit_no: '', relation: 'family' });
const RELATIONS = [['owner', 'เจ้าของบ้าน'], ['family', 'สมาชิกครอบครัว'], ['tenant', 'ผู้เช่า']];
const regValid = computed(() => reg.value.name.trim().length >= 2 && !!reg.value.project_id && !!reg.value.unit_no.trim());
async function openRegister() {
  step.value = 'register';
  if (!projects.value.length) {
    try { projects.value = await api.projects(); if (projects.value.length === 1) reg.value.project_id = projects.value[0].id; } catch (e) { error.value = (e as Error).message; }
  }
}
async function submitRegister() {
  if (!regValid.value) return;
  error.value = '';
  await openConsent('register');
}
async function sendRegistration() {
  const r = await run(() => auth.register({ phone: digits.value, ...reg.value, consents: consents.value }));
  if (!r) { if (error.value && step.value === 'consent') step.value = 'register'; return; }
  save({ ...r, digits: digits.value });
  masked.value = r.phone;
  actState.value = 'pending';
  actReason.value = '';
  step.value = 'waiting';
  startPolling();
}

async function sendRequest() {
  const purpose = resetting.value ? 'reset' : 'activate';
  const r = await run(() => auth.requestActivation(digits.value, purpose, consents.value));
  if (!r) return;
  save({ ...r, digits: digits.value });
  masked.value = r.phone;
  actState.value = 'pending';
  actReason.value = '';
  step.value = 'waiting';
  startPolling();
}

async function checkStatus(manual = false) {
  if (!act.value) return;
  try {
    const r = await auth.activationStatus(act.value.requestId, act.value.secret);
    lastCheck.value = Date.now();
    actState.value = r.status;
    actReason.value = r.reason || '';
    if (manual) error.value = '';
    if (r.status === 'approved') {
      stopPolling();
      firstPin.value = '';
      error.value = '';
      step.value = 'setpin';
    } else if (r.status !== 'pending') {
      stopPolling();
      save(null);
      step.value = 'closed';
    }
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) { stopPolling(); save(null); actState.value = 'cancelled'; step.value = 'closed'; }
    else if (manual) error.value = (e as Error).message;
  }
}
function startPolling() {
  stopPolling();
  poll = window.setInterval(() => { if (!document.hidden) void checkStatus(); }, 5000);
}
function stopPolling() { window.clearInterval(poll); poll = undefined; }
const onVisible = () => { if (!document.hidden && step.value === 'waiting') void checkStatus(); };

async function cancelRequest() {
  if (act.value) await run(() => auth.cancelActivation(act.value!.requestId, act.value!.secret));
  stopPolling();
  save(null);
  step.value = 'phone';
}
function newRequest() {
  error.value = '';
  step.value = 'phone';
}

const closedText = computed(() => ({
  rejected: { icon: 'mdi-close-circle-outline', color: 'warning', t: 'คำขอไม่ได้รับการอนุมัติ', d: actReason.value || 'กรุณาติดต่อนิติบุคคลของโครงการ' },
  expired: { icon: 'mdi-timer-sand-complete', color: 'secondary', t: 'คำขอหมดอายุ', d: 'ไม่ได้รับการอนุมัติภายในเวลาที่กำหนด กรุณาส่งคำขอใหม่' },
  cancelled: { icon: 'mdi-cancel', color: 'secondary', t: 'คำขอถูกยกเลิก', d: 'อาจมีการส่งคำขอใหม่จากเบอร์นี้ กรุณาส่งคำขอใหม่' },
  completed: { icon: 'mdi-check-circle-outline', color: 'success', t: 'เปิดใช้งานแล้ว', d: 'เข้าสู่ระบบด้วยเบอร์และ PIN ได้เลย' },
  pending: { icon: '', color: '', t: '', d: '' },
  approved: { icon: '', color: '', t: '', d: '' },
}[actState.value]));
const codeDigits = computed(() => (act.value?.code || '').split(''));
const checkedAgo = computed(() => (lastCheck.value ? new Date(lastCheck.value).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : ''));

// ---------- ตั้ง PIN ----------
function onSetPin(pin: string) {
  firstPin.value = pin;
  error.value = '';
  step.value = 'confirmpin';
}
async function onConfirmPin(pin: string) {
  if (pin !== firstPin.value) { error.value = 'PIN ไม่ตรงกัน กรุณาตั้งใหม่'; setTimeout(() => { step.value = 'setpin'; }, 700); return; }
  const a = act.value;
  const ok = await run(async () => {
    if (a && recovery.value === 'approval') await auth.completeActivation(a.requestId, a.secret, pin);
    else await auth.setupPin(setupToken.value, pin);
    return true;
  });
  if (ok) { save(null); done(); }
  else setTimeout(() => { step.value = 'setpin'; }, 900);
}

async function onPin(pin: string) {
  const ok = await run(async () => { await auth.loginPin(digits.value, pin, consents.value); return true; });
  if (ok) done();
}

function forgotPin() {
  resetting.value = true;
  error.value = '';
  if (recovery.value === 'otp') void sendOtp('reset');
  else void sendRequest();
}

function done() {
  const next = typeof route.query.next === 'string' ? route.query.next : '/';
  router.replace(next);
}

function back() {
  error.value = '';
  if (step.value === 'confirmpin') step.value = 'setpin';
  else if (step.value === 'waiting' || step.value === 'setpin') { stopPolling(); step.value = 'phone'; }
  else { step.value = 'phone'; consents.value = undefined; }
}

onMounted(() => {
  if (auth.loggedIn && !auth.locked) { router.replace('/'); return; }
  document.addEventListener('visibilitychange', onVisible);
  // มีคำขอค้างอยู่ในเครื่อง → กลับไปหน้ารออนุมัติ
  if (act.value) {
    phone.value = formatPhone(act.value.digits);
    masked.value = act.value.phone;
    recovery.value = 'approval';
    step.value = 'waiting';
    void checkStatus();
    startPolling();
  }
});
onBeforeUnmount(() => { window.clearInterval(timer); stopPolling(); document.removeEventListener('visibilitychange', onVisible); });
</script>

<template>
  <div class="login">
    <div class="app-bg" />
    <div class="wrap">
      <div class="brand">
        <div class="logo"><v-icon size="30">mdi-home-variant</v-icon></div>
        <div>
          <div class="brand-name">Smart Home</div>
          <div class="muted text-body-2">บ้านของฉัน · สำหรับลูกบ้าน</div>
        </div>
      </div>

      <div class="card glass glass-strong">
        <v-btn v-if="step !== 'phone'" icon="mdi-arrow-left" variant="text" class="back" aria-label="ย้อนกลับ" @click="back" />

        <transition name="fade-up" mode="out-in">
          <!-- 1) เบอร์โทร -->
          <form v-if="step === 'phone'" key="phone" class="step" @submit.prevent="submitPhone">
            <div class="hero">
              <svg viewBox="0 0 120 90" class="house-art" aria-hidden="true">
                <defs><linearGradient id="g1" x1="0" x2="1"><stop offset="0" stop-color="#ffa45c" /><stop offset="1" stop-color="#ff6b35" /></linearGradient></defs>
                <path d="M20 46 60 18l40 28v34a4 4 0 0 1-4 4H24a4 4 0 0 1-4-4Z" fill="url(#g1)" opacity=".9" />
                <rect x="50" y="56" width="20" height="28" rx="3" fill="#141416" />
                <rect x="30" y="52" width="13" height="12" rx="2" fill="#ffb36b" />
                <rect x="77" y="52" width="13" height="12" rx="2" fill="#8dd8e8" />
                <circle cx="66" cy="70" r="1.6" fill="#ffb36b" />
              </svg>
            </div>
            <h1 class="h">{{ resetting ? 'ตั้ง PIN ใหม่' : 'เข้าสู่ระบบ' }}</h1>
            <p class="muted mb-5">กรอกเบอร์มือถือที่ลงทะเบียนไว้กับนิติบุคคลหรือเจ้าของบ้าน</p>
            <v-text-field
              :model-value="phone"
              label="เบอร์มือถือ"
              placeholder="081-234-5678"
              type="tel"
              inputmode="numeric"
              autocomplete="tel"
              prepend-inner-icon="mdi-cellphone"
              class="phone"
              hide-details
              autofocus
              @update:model-value="onPhoneInput"
            />
            <div class="err">{{ error }}</div>
            <v-btn type="submit" color="primary" size="x-large" block :loading="busy" :disabled="!phoneValid">ถัดไป</v-btn>
            <p class="muted text-caption mt-4 text-center">
              ใช้ครั้งแรก: ระบบจะส่งคำขอให้นิติบุคคลอนุมัติก่อน · ยังไม่มีเบอร์ในระบบ? ติดต่อนิติบุคคลของโครงการเพื่อลงทะเบียน
            </p>
          </form>

          <!-- 1.2) ลงทะเบียนเอง: เบอร์ยังไม่มีในระบบ -->
          <div v-else-if="step === 'register'" key="register" class="step">
            <div class="icon-circle"><v-icon size="30">mdi-account-plus-outline</v-icon></div>
            <h1 class="h">ลงทะเบียนลูกบ้าน</h1>
            <p class="muted mb-4">เบอร์ {{ phone }} ยังไม่มีในระบบ · กรอกข้อมูลแล้วรอนิติบุคคลตรวจสอบ</p>
            <form class="reg" @submit.prevent="submitRegister">
              <v-text-field v-model="reg.name" label="ชื่อ-นามสกุล" autocomplete="name" />
              <v-select v-model="reg.project_id" :items="projects" item-title="name" item-value="id" label="โครงการ" no-data-text="ไม่พบโครงการ" />
              <v-text-field v-model="reg.unit_no" label="บ้านเลขที่ / เลขแปลง" placeholder="เช่น A-12" autocomplete="off" />
              <div class="rel">
                <button v-for="[k, l] in RELATIONS" :key="k" type="button" class="relb" :class="{ on: reg.relation === k }" @click="reg.relation = k">{{ l }}</button>
              </div>
              <div class="err">{{ error }}</div>
              <v-btn type="submit" color="primary" size="x-large" block :loading="busy" :disabled="!regValid">ถัดไป</v-btn>
            </form>
            <div class="muted text-caption mt-2">นิติบุคคลจะตรวจว่าเป็นลูกบ้านจริง แล้วกำหนดสิทธิ์ในบ้านให้</div>
          </div>

          <!-- 1.5) ขอความยินยอม PDPA (ก่อนส่ง OTP / ใส่ PIN) -->
          <div v-else-if="step === 'consent' && legal" key="consent" class="step">
            <ConsentForm :legal="legal" :busy="busy" :error="error" @submit="onConsent" @decline="back" />
          </div>

          <!-- 2) รอนิติบุคคลอนุมัติ -->
          <div v-else-if="step === 'waiting' && act" key="waiting" class="step">
            <div class="icon-circle pulse"><v-icon size="30">mdi-account-clock-outline</v-icon></div>
            <h1 class="h">รอนิติบุคคลอนุมัติ</h1>
            <p class="muted">
              ส่งคำขอ{{ act.purpose === 'reset' ? 'ตั้ง PIN ใหม่' : act.purpose === 'register' ? 'ลงทะเบียน' : 'เปิดใช้งาน' }}ของเบอร์ {{ act.phone }} แล้ว
            </p>
            <div class="code-box">
              <div class="muted text-body-2">รหัสยืนยันตัวตน</div>
              <div class="code" aria-label="รหัสยืนยัน">
                <span v-for="(c, i) in codeDigits" :key="i">{{ c }}</span>
              </div>
              <div class="text-body-2">แจ้งรหัสนี้กับนิติบุคคล เมื่อโทรสอบถาม หรือแสดงหน้าจอนี้ที่สำนักงานนิติบุคคล</div>
            </div>
            <div v-if="USE_MOCK" class="dev-box">
              <v-icon size="18" class="mr-1">mdi-flask-outline</v-icon>
              โหมดข้อมูลจำลอง: จะอนุมัติให้อัตโนมัติภายในไม่กี่วินาที
            </div>
            <ul class="steps-hint">
              <li><v-icon size="18" color="accent">mdi-numeric-1-circle</v-icon> นิติบุคคลตรวจว่าเป็นเจ้าของเบอร์จริง</li>
              <li><v-icon size="18" color="accent">mdi-numeric-2-circle</v-icon> เมื่ออนุมัติ หน้านี้จะไปขั้นตั้ง PIN ให้เอง</li>
              <li><v-icon size="18" color="accent">mdi-numeric-3-circle</v-icon> ปิดแอปได้ กลับมาเปิดหน้านี้อีกครั้งภายหลัง</li>
            </ul>
            <div class="err">{{ error }}</div>
            <v-btn color="primary" size="x-large" block variant="tonal" :loading="busy" @click="checkStatus(true)">
              <v-icon start>mdi-refresh</v-icon>ตรวจสอบสถานะ
            </v-btn>
            <div class="muted text-caption mt-2">{{ checkedAgo ? `ตรวจล่าสุด ${checkedAgo} · ` : '' }}ตรวจให้อัตโนมัติทุก 5 วินาที</div>
            <v-btn variant="text" class="mt-1" :disabled="busy" @click="cancelRequest">ยกเลิกคำขอ</v-btn>
          </div>

          <!-- 2.1) คำขอปิดแล้ว (ไม่อนุมัติ / หมดอายุ / ยกเลิก) -->
          <div v-else-if="step === 'closed'" key="closed" class="step">
            <div class="icon-circle"><v-icon size="32" :color="closedText.color">{{ closedText.icon }}</v-icon></div>
            <h1 class="h">{{ closedText.t }}</h1>
            <p class="muted mb-5">{{ closedText.d }}</p>
            <v-btn color="primary" size="x-large" block @click="newRequest">{{ actState === 'completed' ? 'เข้าสู่ระบบ' : 'ส่งคำขอใหม่' }}</v-btn>
          </div>

          <!-- 2.2) OTP (โหมด SMS สำรอง) -->
          <div v-else-if="step === 'otp'" key="otp" class="step">
            <div class="icon-circle"><v-icon size="30">mdi-message-lock-outline</v-icon></div>
            <h1 class="h">ใส่รหัสจาก SMS</h1>
            <p class="muted">ส่งรหัส 6 หลักไปที่ {{ masked }} แล้ว</p>
            <div v-if="devCode" class="dev-box">
              <v-icon size="18" class="mr-1">mdi-flask-outline</v-icon>
              โหมดทดสอบ{{ USE_MOCK ? ' (ข้อมูลจำลอง)' : '' }}: ยังไม่ได้ต่อผู้ให้บริการ SMS รหัสคือ <b>{{ devCode }}</b>
            </div>
            <v-otp-input v-model="otp" length="6" type="number" class="my-3" :disabled="busy" autofocus @finish="submitOtp" />
            <div class="err">{{ error }}</div>
            <v-btn color="primary" size="x-large" block :loading="busy" :disabled="otp.length !== 6" @click="submitOtp()">ยืนยัน</v-btn>
            <v-btn variant="text" color="secondary" class="mt-2" :disabled="cooldown > 0 || busy" @click="sendOtp(resetting ? 'reset' : 'login')">
              {{ cooldown > 0 ? `ส่งรหัสใหม่ได้ใน ${cooldown} วินาที` : 'ส่งรหัสใหม่' }}
            </v-btn>
          </div>

          <!-- 3) ตั้ง PIN -->
          <div v-else-if="step === 'setpin'" key="setpin" class="step">
            <div v-if="act && recovery === 'approval'" class="approved"><v-icon size="18" color="success" class="mr-1">mdi-check-decagram</v-icon>นิติบุคคลอนุมัติแล้ว</div>
            <PinPad :title="welcomeName ? `สวัสดีคุณ${welcomeName}` : act?.purpose === 'reset' ? 'ตั้ง PIN ใหม่' : 'ตั้ง PIN'" subtitle="ตั้ง PIN 6 หลัก ไว้ใช้เข้าแอปครั้งต่อไป (ห้ามเลขเรียงหรือเลขซ้ำ)" :error="error" @complete="onSetPin" />
          </div>
          <div v-else-if="step === 'confirmpin'" key="confirmpin" class="step">
            <PinPad title="ยืนยัน PIN อีกครั้ง" subtitle="กด PIN เดิมอีกครั้ง" :error="error" :busy="busy" @complete="onConfirmPin" />
          </div>

          <!-- 4) ใส่ PIN -->
          <div v-else key="pin" class="step">
            <PinPad title="ใส่ PIN" :subtitle="`เบอร์ ${masked}`" :error="error" :busy="busy" show-forgot @complete="onPin" @forgot="forgotPin" />
          </div>
        </transition>
      </div>
      <div class="muted text-caption text-center mt-4"><v-icon size="14">mdi-shield-lock-outline</v-icon> ข้อมูลของบ้านคุณเห็นได้เฉพาะสมาชิกในบ้านเท่านั้น</div>
    </div>
  </div>
</template>

<style scoped>
.login { min-height: 100dvh; display: grid; place-items: center; padding: 20px 16px calc(20px + var(--safe-bottom)); }
.wrap { position: relative; z-index: 1; width: 100%; max-width: 440px; }
.brand { display: flex; align-items: center; gap: 12px; margin-bottom: 18px; }
.logo { width: 52px; height: 52px; border-radius: 16px; display: grid; place-items: center; background: linear-gradient(135deg, var(--brand-2), var(--brand)); box-shadow: 0 10px 30px -8px rgba(var(--brand-rgb), 0.9); }
.brand-name { font-size: 22px; font-weight: 700; }
.card { position: relative; padding: 28px 22px 24px; }
.back { position: absolute; left: 8px; top: 8px; }
.step { display: flex; flex-direction: column; align-items: stretch; text-align: center; }
.hero { display: grid; place-items: center; margin: -6px 0 6px; }
.house-art { width: 120px; filter: drop-shadow(0 10px 24px rgba(var(--brand-rgb), 0.6)); animation: float 5s ease-in-out infinite; }
.h { font-size: 26px; font-weight: 700; margin: 6px 0 4px; }
.phone :deep(input) { font-size: 22px; letter-spacing: 1px; text-align: center; }
.phone :deep(.v-field) { border-radius: 16px; background: rgba(var(--brand-rgb), 0.16); }
.err { min-height: 26px; padding-top: 6px; color: var(--bad-text); font-size: 14px; }
.icon-circle { width: 64px; height: 64px; margin: 0 auto 6px; border-radius: 50%; display: grid; place-items: center; background: rgba(var(--brand-rgb), 0.3); box-shadow: 0 0 24px rgba(var(--brand2-rgb), 0.4); }
.dev-box { margin-top: 12px; padding: 10px 12px; border-radius: 14px; font-size: 14px; background: rgba(255, 179, 107, 0.14); border: 1px dashed rgba(255, 179, 107, 0.6); color: var(--warn-text); }
.reg { text-align: left; }
.rel { display: flex; gap: 8px; margin: 2px 0 6px; }
.relb { flex: 1; min-height: 44px; border-radius: 12px; border: 1px solid rgba(var(--brand2-rgb), 0.35); background: transparent; color: var(--text); font: inherit; font-size: 14px; cursor: pointer; }
.relb.on { background: linear-gradient(135deg, var(--brand-2), var(--brand)); color: #141416; font-weight: 600; border-color: transparent; }
.pulse { animation: pulse 2.2s ease-in-out infinite; }
@keyframes pulse { 0%, 100% { box-shadow: 0 0 0 0 rgba(var(--brand2-rgb), 0.55); } 50% { box-shadow: 0 0 0 14px rgba(var(--brand2-rgb), 0); } }
.code-box { margin: 14px 0 6px; padding: 14px; border-radius: 18px; background: rgba(var(--panel-rgb), 0.5); border: 1px solid rgba(141, 216, 232, 0.35); display: flex; flex-direction: column; gap: 8px; }
.code { display: flex; justify-content: center; gap: 10px; }
.code span { width: 52px; height: 62px; display: grid; place-items: center; border-radius: 14px; font-size: 32px; font-weight: 700; background: rgba(var(--brand-rgb), 0.28); color: var(--accent); letter-spacing: 0; }
.steps-hint { list-style: none; padding: 0; margin: 10px 0 0; text-align: left; display: flex; flex-direction: column; gap: 6px; font-size: 14px; }
.steps-hint li { display: flex; gap: 8px; align-items: center; }
.approved { display: inline-flex; align-self: center; align-items: center; padding: 4px 12px; border-radius: 999px; background: rgba(76, 175, 80, 0.16); color: var(--ok-text); font-size: 14px; margin-bottom: 6px; }
:deep(.v-otp-input__content) { gap: 8px; padding: 0; max-width: 100%; }
:deep(.v-otp-input .v-field) { border-radius: 14px; background: rgba(var(--brand-rgb), 0.18); font-size: 22px; }
</style>
