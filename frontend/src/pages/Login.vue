<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { api, session } from '../api.js';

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

onMounted(async () => {
  window.addEventListener('keydown', onKey);
  try { meta.value = await api('/meta'); } catch (e) { error.value = e.message; }
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));

const home = (u) => (u.platform_role === 'admin' ? '/admin' : u.platform_role === 'developer' ? '/manage/projects' : '/');
function enter(r) { session.set(r.token, r.user); router.push(route.query.next || home(r.user)); }

async function submitPassword() {
  error.value = ''; loading.value = true;
  try {
    const r = await api('/auth/login', 'POST', form.value);
    session.set(r.token, r.user); // ต้องมี token ก่อนเรียกตั้ง PIN
    pending.value = r; pin.value = ''; firstPin.value = ''; mode.value = 'setpin';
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
  if (!firstPin.value) { firstPin.value = pin.value; pin.value = ''; return; }
  if (firstPin.value !== pin.value) { error.value = 'PIN ทั้งสองครั้งไม่ตรงกัน ลองใหม่'; firstPin.value = ''; pin.value = ''; return; }
  error.value = ''; loading.value = true;
  try {
    await api('/me/pin', 'POST', { pin: pin.value, password: form.value.password });
    localStorage.setItem(KEY, JSON.stringify({ email: pending.value.user.email, name: pending.value.user.name }));
    enter(pending.value);
  } catch (e) { error.value = e.message; firstPin.value = ''; pin.value = ''; } finally { loading.value = false; }
}
const skipPin = () => enter(pending.value);

function switchToPassword() {
  error.value = '';
  form.value = { email: remembered.value?.email || '', password: '' };
  pin.value = ''; mode.value = 'password';
}
function forgetDevice() { localStorage.removeItem(KEY); remembered.value = null; form.value = { email: '', password: '' }; pin.value = ''; error.value = ''; mode.value = 'password'; }

// แป้นตัวเลข (กดบนจอหรือพิมพ์จากคีย์บอร์ดก็ได้)
function press(d) {
  if (loading.value || pin.value.length >= 6) return;
  pin.value += d;
  if (pin.value.length === 6) setTimeout(() => (mode.value === 'pin' ? submitPin() : submitSetPin()), 120);
}
const back = () => { pin.value = pin.value.slice(0, -1); };
function onKey(e) {
  if (mode.value === 'password') return;
  if (/^[0-9]$/.test(e.key)) press(e.key);
  else if (e.key === 'Backspace') back();
}
const title = computed(() => (mode.value === 'pin' ? 'กรอก PIN' : firstPin.value ? 'ยืนยัน PIN อีกครั้ง' : 'ตั้ง PIN 6 หลัก'));

function fill(a) { form.value = { email: a.email, password: a.password }; submitPassword(); }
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
            <v-text-field v-model="form.email" label="อีเมล" type="email" prepend-inner-icon="mdi-email" autocomplete="username" />
            <v-text-field v-model="form.password" label="รหัสผ่าน" type="password" prepend-inner-icon="mdi-lock" autocomplete="current-password" @keyup.enter="submitPassword" />
          </div>
          <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mt-3">{{ error }}</v-alert>
          <v-btn block size="large" color="primary" variant="elevated" class="mt-4" :loading="loading" :disabled="!form.email || !form.password" @click="submitPassword">เข้าสู่ระบบ</v-btn>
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
              <template v-else>ใช้เข้าสู่ระบบแทนรหัสผ่านในครั้งต่อไป</template>
            </div>
            <div class="pin-dots my-5" aria-label="PIN 6 หลัก">
              <span v-for="i in 6" :key="i" :class="{ on: i <= pin.length }" />
            </div>
            <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-3 text-left">{{ error }}</v-alert>
            <div class="pin-pad">
              <v-btn v-for="d in ['1','2','3','4','5','6','7','8','9']" :key="d" variant="tonal" class="pin-key" :disabled="loading" @click="press(d)">{{ d }}</v-btn>
              <span />
              <v-btn variant="tonal" class="pin-key" :disabled="loading" @click="press('0')">0</v-btn>
              <v-btn variant="text" class="pin-key" icon="mdi-backspace-outline" aria-label="ลบ" :disabled="loading || !pin" @click="back" />
            </div>
            <v-progress-linear v-if="loading" indeterminate rounded class="mt-4" />
          </div>
          <div class="d-flex flex-column align-center mt-4 ga-1">
            <template v-if="mode === 'pin'">
              <v-btn variant="text" size="small" @click="switchToPassword()">ลืม PIN / ใช้รหัสผ่านแทน</v-btn>
              <v-btn variant="text" size="small" style="opacity:.7" @click="forgetDevice">ไม่ใช่คุณ? เปลี่ยนบัญชี</v-btn>
            </template>
            <v-btn v-else variant="text" size="small" style="opacity:.7" @click="skipPin">ข้ามไปก่อน (ครั้งต่อไปต้องใช้รหัสผ่าน)</v-btn>
          </div>
        </template>
        <div class="text-center mt-6"><a href="/privacy" target="_blank" class="text-caption" style="opacity:.7">นโยบายความเป็นส่วนตัว</a></div>
      </div>
    </v-card>
  </div>
</template>

<style scoped>
.pin-dots { display: flex; justify-content: center; gap: 14px; }
.pin-dots span { width: 16px; height: 16px; border-radius: 50%; border: 2px solid var(--line-2); transition: background .15s, transform .15s; }
.pin-dots span.on { background: rgb(var(--v-theme-primary)); border-color: rgb(var(--v-theme-primary)); transform: scale(1.1); }
.pin-pad { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; max-width: 280px; margin: 0 auto; }
.pin-key { height: 56px !important; font-size: 1.35rem; font-weight: 600; border-radius: 16px !important; }
</style>
