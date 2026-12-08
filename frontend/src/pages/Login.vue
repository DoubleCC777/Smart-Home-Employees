<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { api, session } from '../api.js';
import PinPad from '../components/PinPad.vue';

const router = useRouter();
const route = useRoute();

// อุปกรณ์นี้จำอีเมลไว้หลังตั้ง PIN แล้ว → ครั้งต่อไปเข้าด้วย PIN
const KEY = 'sh-pin-user';
const readRemembered = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
const remembered = ref(readRemembered());

// mode: pin = กรอก PIN · password = อีเมล+รหัสผ่าน (ครั้งแรก) · setpin = ตั้ง PIN หลังเข้าด้วยรหัสผ่าน
const mode = ref(remembered.value?.email ? 'pin' : 'password');
const form = ref({ email: '', password: '' });
const pin = ref('');
const firstPin = ref('');
const pending = ref(null); // ผลล็อกอินที่รอตั้ง PIN
const error = ref('');
const loading = ref(false);
const meta = ref(null);

// เบราว์เซอร์ชอบกรอกอีเมล/รหัสที่บันทึกไว้ให้เองตอนเปิดหน้า → ล้างทิ้ง (ถ้าผู้ใช้ยังไม่ได้แตะหน้าเว็บ)
// ส่วนตอนคลิกช่อง เบราว์เซอร์จะขึ้นรายการที่บันทึกไว้ให้เลือกตามปกติ — เลือกแล้วไม่ถูกล้าง
let touched = false;
const markTouched = () => { touched = true; };
function onAutofill(e) {
  if (e.animationName !== 'sh-autofill') return;
  const el = e.target;
  if (touched) { setTimeout(() => { if (el.name === 'email' && el.value) form.value.email = el.value; if (el.name === 'password' && el.value) form.value.password = el.value; }, 0); return; }
  if (el?.closest?.('.login-form')) { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); }
}
onMounted(async () => {
  document.addEventListener('animationstart', onAutofill, true);
  for (const t of ['pointerdown', 'keydown']) window.addEventListener(t, markTouched, { capture: true, once: true });
  try { meta.value = await api('/meta'); } catch (e) { error.value = e.message; }
});
onBeforeUnmount(() => {
  document.removeEventListener('animationstart', onAutofill, true);
  for (const t of ['pointerdown', 'keydown']) window.removeEventListener(t, markTouched, { capture: true });
});

const home = (u) => (u.platform_role === 'admin' ? '/admin' : u.platform_role === 'developer' ? '/manage/projects' : '/');
function enter(r) { session.set(r.token, r.user); router.push(route.query.next || home(r.user)); }

let lastPw = ''; // รหัสผ่านที่เพิ่งใช้เข้า — ใช้ยืนยันตอนตั้ง PIN
// ค่าที่เบราว์เซอร์กรอกให้ (เลือกจากรหัสที่บันทึกไว้) บางทียังไม่เข้าตัวแปรของหน้า → อ่านจากช่องจริงด้วย
const fromField = (name) => document.querySelector('.login-form input[name="' + name + '"]')?.value || '';
async function submitPassword(cred) {
  if (!cred) {
    form.value = { email: form.value.email || fromField('email'), password: form.value.password || fromField('password') };
    cred = form.value;
  }
  if (!cred.email || !cred.password) { error.value = 'กรอกอีเมลและรหัสผ่าน'; return; }
  error.value = ''; loading.value = true;
  try {
    const r = await api('/auth/login', 'POST', cred); lastPw = cred.password;
    session.set(r.token, r.user); // ต้องมี token ก่อนเรียกตั้ง PIN
    pending.value = r; pin.value = ''; firstPin.value = '';
    // มี PIN แล้ว → ต้องกรอก PIN ให้ถูกก่อนเข้า (ตรวจกับเซิร์ฟเวอร์) · ยังไม่มี → ตั้ง PIN
    if (r.user.has_pin) { session.clear(); mode.value = 'verify'; } else mode.value = 'setpin';
  } catch (e) { error.value = e.message; session.clear(); } finally { loading.value = false; }
}
async function submitPin() {
  error.value = ''; loading.value = true;
  try { enter(await api('/auth/pin-login', 'POST', { email: remembered.value.email, pin: pin.value })); }
  catch (e) {
    const msg = e.message; pin.value = '';
    if (e.status === 403) { switchToPassword(); } // ถูกล็อก → ต้องใช้รหัสผ่าน
    error.value = msg;
  } finally { loading.value = false; }
}
async function submitSetPin() {
  // กรอกครั้งเดียวพอ (ลืม PIN ก็เข้าด้วยรหัสผ่านแล้วตั้งใหม่ได้)
  error.value = ''; loading.value = true;
  try {
    await api('/me/pin', 'POST', { pin: pin.value, password: lastPw });
    remember(pending.value.user);
    enter(pending.value);
  } catch (e) { error.value = e.message; firstPin.value = ''; pin.value = ''; } finally { loading.value = false; }
}
function remember(u) { localStorage.setItem(KEY, JSON.stringify({ email: u.email, name: u.name })); }
// ตรวจ PIN เดิมหลังเข้าด้วยรหัสผ่าน — ผิดแจ้งทันที (ผิดครบกำหนดถูกล็อก ต้องเข้าด้วยรหัสผ่านใหม่)
async function submitVerify() {
  error.value = ''; loading.value = true;
  try {
    const r = await api('/auth/pin-login', 'POST', { email: pending.value.user.email, pin: pin.value });
    remember(r.user); enter(r);
  } catch (e) {
    const msg = e.message; pin.value = '';
    if (e.status === 403) { mode.value = 'password'; form.value.password = ''; }
    error.value = msg;
  } finally { loading.value = false; }
}
// ลืม PIN → ตั้งใหม่ได้เลย เพราะเพิ่งยืนยันรหัสผ่านมาแล้ว
function resetPin() { session.set(pending.value.token, pending.value.user); pin.value = ''; error.value = ''; mode.value = 'setpin'; }
const skipPin = () => enter(pending.value);

function switchToPassword() {
  error.value = '';
  form.value = { email: remembered.value?.email || '', password: '' };
  pin.value = ''; mode.value = 'password';
}
function forgetDevice() { localStorage.removeItem(KEY); remembered.value = null; form.value = { email: '', password: '' }; pin.value = ''; error.value = ''; mode.value = 'password'; }

// แป้นตัวเลขอยู่ใน PinPad (กดบนจอหรือพิมพ์จากคีย์บอร์ดก็ได้) — ครบ 6 หลักแล้วส่งทันที
const onPinComplete = () => (mode.value === 'pin' ? submitPin() : mode.value === 'verify' ? submitVerify() : submitSetPin());
const title = computed(() => (mode.value !== 'setpin' ? 'กรอก PIN' : 'ตั้ง PIN 6 หลัก'));

// บัญชีเดโม: เข้าระบบเลยโดยไม่เอาอีเมล/รหัสผ่านไปแสดงในช่อง
function fill(a) { submitPassword({ email: a.email, password: a.password }); }
</script>

<template>
  <div class="login-wrap pa-4">
    <v-card class="glass login-card">
      <div class="login-hero">
        <div class="brand-ico" style="width:56px;height:56px"><v-icon icon="mdi-home-lightning-bolt" size="30" /></div>
        <div class="text-h4 font-weight-black">Smart Home<br />3 in 1</div>
        <div style="opacity:.8">ระบบบ้านอัจฉริยะสำหรับโครงการบ้าน: ความปลอดภัย พลังงาน และการเชื่อมต่อบ้าน ในแอปเดียว</div>
        <div class="pill"><span class="dot"><v-icon icon="mdi-cctv" /></span>แจ้งเตือนคนยืนหน้าบ้านเกิน 3 นาที พร้อมภาพและคลิป</div>
        <div class="pill"><span class="dot"><v-icon icon="mdi-solar-power" /></span>วิเคราะห์ไฟฟ้า/โซลาร์ และพยากรณ์ค่าไฟตามอัตราการไฟฟ้า</div>
        <div class="pill"><span class="dot"><v-icon icon="mdi-map-marker-radius" /></span>Geofence เปิด-ปิดโหมดรักษาความปลอดภัยอัตโนมัติ</div>
        <div class="pill"><span class="dot"><v-icon icon="mdi-chat" /></span>แจ้งเตือนผ่าน LINE และ Push</div>
      </div>

      <div class="login-form">
        <!-- ครั้งแรก: อีเมล + รหัสผ่าน -->
        <template v-if="mode === 'password'">
          <div class="text-h6 font-weight-bold mb-1">เข้าสู่ระบบ</div>
          <div class="text-caption mb-5" style="opacity:.65">ครั้งแรกใช้อีเมลและรหัสผ่าน จากนั้นจะให้ตั้ง PIN 6 หลักไว้ใช้เข้าครั้งต่อไป</div>
          <div class="d-flex flex-column ga-3">
            <v-text-field v-model="form.email" persistent-placeholder label="อีเมล" type="email" prepend-inner-icon="mdi-email" name="email" autocomplete="username" />
            <v-text-field v-model="form.password" persistent-placeholder label="รหัสผ่าน" type="password" prepend-inner-icon="mdi-lock" name="password" autocomplete="current-password" @keyup.enter="submitPassword()" />
          </div>
          <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mt-3">{{ error }}</v-alert>
          <v-btn block size="large" color="primary" variant="elevated" class="mt-4" :loading="loading" @click="submitPassword()">เข้าสู่ระบบ</v-btn>
          <v-btn v-if="remembered" block variant="text" class="mt-2" @click="mode = 'pin'; error = ''">กลับไปใช้ PIN</v-btn>

          <div v-if="meta && (meta.demoAdmin || meta.demoAccounts?.length)" class="mt-6">
            <div class="text-caption mb-2" style="opacity:.6">บัญชีเดโม (เฉพาะโหมดพัฒนา) — กดเพื่อเข้าสู่ระบบ</div>
            <div class="d-flex flex-wrap ga-2">
              <v-chip v-if="meta.demoAdmin" class="demo-chip" prepend-icon="mdi-shield-crown" color="primary" variant="tonal" @click="fill(meta.demoAdmin)">แอดมิน</v-chip>
              <v-chip v-for="a in meta.demoAccounts" :key="a.email" class="demo-chip" variant="tonal" prepend-icon="mdi-account" @click="fill(a)">{{ a.role }}</v-chip>
            </div>
          </div>
        </template>

        <!-- ครั้งต่อไป: PIN / ตั้ง PIN -->
        <template v-else>
          <div class="text-center">
            <div class="text-h6 font-weight-bold">{{ title }}</div>
            <div class="text-caption mt-1" style="opacity:.7">
              <template v-if="mode === 'pin'">{{ remembered?.name || remembered?.email }}</template>
              <template v-else-if="mode === 'verify'">{{ pending?.user?.name || pending?.user?.email }} — กรอก PIN 6 หลักของคุณ</template>
              <template v-else>ใช้เข้าสู่ระบบแทนรหัสผ่านในครั้งต่อไป</template>
            </div>
            <PinPad v-model="pin" :disabled="loading" @complete="onPinComplete">
              <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-3 text-left">{{ error }}</v-alert>
            </PinPad>
            <v-progress-linear v-if="loading" indeterminate rounded class="mt-4" />
          </div>
          <div class="d-flex flex-column align-center mt-4 ga-1">
            <template v-if="mode === 'pin'">
              <v-btn variant="text" size="small" @click="switchToPassword()">ลืม PIN / ใช้รหัสผ่านแทน</v-btn>
              <v-btn variant="text" size="small" style="opacity:.7" @click="forgetDevice">ไม่ใช่คุณ? เปลี่ยนบัญชี</v-btn>
            </template>
            <template v-else-if="mode === 'verify'">
              <v-btn variant="text" size="small" @click="resetPin">ลืม PIN? ตั้ง PIN ใหม่</v-btn>
              <v-btn variant="text" size="small" style="opacity:.7" @click="mode = 'password'; error = ''">กลับ</v-btn>
            </template>
            <v-btn v-else variant="text" size="small" style="opacity:.7" @click="skipPin">ข้ามไปก่อน (ครั้งต่อไปต้องใช้รหัสผ่าน)</v-btn>
          </div>
        </template>
        <div class="text-center mt-6"><a href="/privacy" target="_blank" class="text-caption" style="opacity:.7">นโยบายความเป็นส่วนตัว</a></div>
      </div>
    </v-card>
  </div>
</template>

