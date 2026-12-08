<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useHouseStore } from '@/stores/house';
import { useThemeStore } from '@/stores/theme';
import { useTheme } from 'vuetify';
import { api, channelsApi, type Channels } from '@/services/features.service';
import { currentSubscription, disablePush, enablePush, isIos, isStandalone, pushSupported } from '@/utils/push';
import type { NotifPrefs } from '@/types';
import { appInfo, changeServer, copyText, isNative, setAppLock, type AppInfo } from '@/utils/native';

// ตั้งค่าการแจ้งเตือนของฉันในบ้านนี้ (ใช้ API เดิมของระบบ — ตั้งแยกได้ทีละคน)
const house = useHouseStore();
const themeStore = useThemeStore();
const vTheme = useTheme();
const setTheme = (light: boolean | null) => { if (!!light !== themeStore.light) themeStore.toggle(vTheme as unknown as { global: { name: { value: string } } }); };
const prefs = ref<NotifPrefs | null>(null);
const off = ref<string[]>([]);
const quiet = ref(false);
const qFrom = ref('22:00');
const qTo = ref('06:00');
const loading = ref(false);
const saving = ref(false);
const msg = ref('');
const error = ref('');
const CAT: Record<string, string> = { security: 'กล้องและความปลอดภัย', presence: 'เข้า-ออกบ้าน', energy: 'พลังงาน', system: 'ระบบ' };
const groups = computed(() => {
  const m = new Map<string, NotifPrefs['types']>();
  for (const t of prefs.value?.types || []) m.set(t.category, [...(m.get(t.category) || []), t]);
  return [...m.entries()];
});

async function load() {
  if (!house.currentId) return;
  loading.value = true; error.value = '';
  try {
    const p = await api.prefs(house.currentId);
    prefs.value = p;
    off.value = [...(p.event_types || [])];
    quiet.value = !!(p.quiet_from && p.quiet_to);
    qFrom.value = p.quiet_from || '22:00';
    qTo.value = p.quiet_to || '06:00';
  } catch (e) { error.value = (e as Error).message; } finally { loading.value = false; }
}
function toggle(type: string, on: boolean | null) { off.value = on ? off.value.filter((t) => t !== type) : [...new Set([...off.value, type])]; }
async function save() {
  if (!prefs.value) return;
  saving.value = true; msg.value = ''; error.value = '';
  try {
    await api.savePrefs(house.currentId, {
      event_types: off.value, channels: prefs.value.channels, away_only: prefs.value.away_only,
      quiet_from: quiet.value ? qFrom.value : null, quiet_to: quiet.value ? qTo.value : null,
    });
    msg.value = 'บันทึกแล้ว';
  } catch (e) { error.value = (e as Error).message; } finally { saving.value = false; }
}
// ---------- ช่องทาง: Push บนเครื่องนี้ · LINE
const ch = ref<Channels | null>(null);
const pushHere = ref(false);
const chBusy = ref('');
const chMsg = ref('');
const chErr = ref('');
const lineCode = ref<{ code: string; expiresAt: string; basicId: string | null; addFriendUrl: string | null } | null>(null);
const iosHint = computed(() => isIos() && !isStandalone());
async function loadChannels() {
  try {
    ch.value = await channelsApi.get();
    const sub = await currentSubscription().catch(() => null);
    pushHere.value = !!sub && !!ch.value.push.devices.some((d) => d.endpoint === sub.endpoint);
  } catch (e) { chErr.value = (e as Error).message; }
}
async function togglePush(on: boolean | null) {
  chBusy.value = 'push'; chErr.value = ''; chMsg.value = '';
  try {
    if (on) { await enablePush(ch.value?.push.publicKey || ''); chMsg.value = 'เปิดแจ้งเตือนบนเครื่องนี้แล้ว'; if (prefs.value && !prefs.value.channels.push) { prefs.value.channels.push = true; await save(); } }
    else { await disablePush(); chMsg.value = 'ปิดแจ้งเตือนบนเครื่องนี้แล้ว'; }
  } catch (e) { chErr.value = (e as Error).message; }
  finally { chBusy.value = ''; await loadChannels(); }
}
async function getLineCode() {
  chBusy.value = 'line'; chErr.value = '';
  try { lineCode.value = await channelsApi.lineCode(); pollLine(); } catch (e) { chErr.value = (e as Error).message; } finally { chBusy.value = ''; }
}
let lineTimer: number | undefined;
function pollLine() {
  clearInterval(lineTimer);
  let n = 0;
  lineTimer = window.setInterval(async () => {
    n += 1;
    await loadChannels();
    if (ch.value?.line.linked || n > 90) {
      clearInterval(lineTimer);
      if (ch.value?.line.linked) { lineCode.value = null; chMsg.value = 'ผูก LINE สำเร็จ'; if (prefs.value && !prefs.value.channels.line) { prefs.value.channels.line = true; await save(); } }
    }
  }, 4000);
}
async function unlinkLine() {
  chBusy.value = 'unline';
  try { await channelsApi.lineUnlink(); chMsg.value = 'ยกเลิกการผูก LINE แล้ว'; await loadChannels(); } catch (e) { chErr.value = (e as Error).message; } finally { chBusy.value = ''; }
}
async function testSend() {
  chBusy.value = 'test'; chErr.value = ''; chMsg.value = '';
  try {
    const r = await channelsApi.test();
    const NAME: Record<string, string> = { push: 'Push', line: 'LINE' };
    chMsg.value = r.deliveries.map((d) => `${NAME[d.channel] || d.channel}: ${d.ok ? 'ส่งแล้ว' : d.error || 'ไม่สำเร็จ'}`).join(' · ') || 'ส่งในแอปแล้ว';
  } catch (e) { chErr.value = (e as Error).message; } finally { chBusy.value = ''; }
}
async function copyCode() { if (await copyText(lineCode.value?.code || '')) chMsg.value = 'คัดลอกรหัสแล้ว'; }
onBeforeUnmount(() => clearInterval(lineTimer));

// ---------- แอปมือถือ: ล็อกด้วยลายนิ้วมือ/ใบหน้า · ที่อยู่เซิร์ฟเวอร์
const inApp = isNative();
const app = ref<AppInfo | null>(null);
const appBusy = ref(false);
const appErr = ref('');
async function loadApp() { if (inApp) { try { app.value = await appInfo(); } catch (e) { appErr.value = (e as Error).message; } } }
async function toggleLock(on: boolean | null) {
  appBusy.value = true; appErr.value = '';
  try { const r = await setAppLock(!!on); if (app.value) app.value.lock = r.lock; } catch (e) { appErr.value = (e as Error).message; } finally { appBusy.value = false; }
}
async function switchServer() { try { await changeServer(); } catch (e) { appErr.value = (e as Error).message; } }

watch(() => house.currentId, load);
onMounted(() => { load(); loadChannels(); loadApp(); });
</script>

<template>
  <div class="wrap">
    <h1 class="h">ตั้งค่า</h1>
    <div class="links">
      <v-btn to="/members" variant="tonal" prepend-icon="mdi-account-group-outline">สมาชิกในบ้าน</v-btn>
      <v-btn to="/map" variant="tonal" prepend-icon="mdi-map-marker-radius-outline">แผนที่และพื้นที่บ้าน</v-btn>
      <v-btn to="/profile" variant="tonal" prepend-icon="mdi-shield-account-outline">PIN และความเป็นส่วนตัว</v-btn>
    </div>

    <div class="glass pa-4 mb-3">
      <div class="row">
        <span><v-icon class="mr-1">{{ themeStore.light ? 'mdi-white-balance-sunny' : 'mdi-weather-night' }}</v-icon> ธีมสว่าง</span>
        <v-switch :model-value="themeStore.light" color="primary" inset hide-details density="compact" aria-label="ธีมสว่าง" @update:model-value="setTheme" />
      </div>
    </div>

    <!-- แอปมือถือ -->
    <div v-if="inApp" class="glass pa-4 mb-3">
      <div class="st"><v-icon>mdi-cellphone-cog</v-icon> แอปมือถือ</div>
      <div class="row">
        <span>
          <v-icon size="18" class="mr-1">mdi-fingerprint</v-icon> ล็อกแอปด้วยลายนิ้วมือ/ใบหน้า
          <div class="muted text-caption">{{ app && !app.lockAvailable ? 'มือถือนี้ยังไม่ได้ตั้งลายนิ้วมือ ใบหน้า หรือรหัสหน้าจอ' : 'ถามทุกครั้งที่เปิดแอปหรือกลับมาหลังพักไว้นาน' }}</div>
        </span>
        <v-switch :model-value="!!app?.lock" :disabled="!app?.lockAvailable" :loading="appBusy" color="primary" inset hide-details density="compact" aria-label="ล็อกแอปด้วยลายนิ้วมือ/ใบหน้า" @update:model-value="toggleLock" />
      </div>
      <div class="row">
        <span class="min-w-0">
          <v-icon size="18" class="mr-1">mdi-server-network</v-icon> เซิร์ฟเวอร์
          <div class="muted text-caption text-truncate">{{ app?.server }}</div>
        </span>
        <v-btn size="small" variant="tonal" @click="switchServer">เปลี่ยน</v-btn>
      </div>
      <div class="muted text-caption mt-2" @click="app && copyText(`${app.platform} ${app.version}`)">แอปเวอร์ชัน {{ app?.version || '-' }} ({{ app?.platform === 'ios' ? 'iPhone' : 'Android' }})</div>
      <div v-if="appErr" class="err text-body-2 mt-1">{{ appErr }}</div>
    </div>

    <!-- เชื่อมช่องทางแจ้งเตือน -->
    <div class="glass pa-4 mb-3">
      <div class="st"><v-icon>mdi-cellphone-link</v-icon> รับแจ้งเตือนนอกแอป</div>
      <div class="chan">
        <span class="ch-ic push"><v-icon color="white">mdi-cellphone-message</v-icon></span>
        <div class="grow">
          <div class="font-weight-bold">แจ้งเตือนบนเครื่องนี้ (Push)</div>
          <div class="muted text-body-2">
            <template v-if="!ch?.push.available">ผู้ดูแลระบบยังไม่ได้เปิดใช้</template>
            <template v-else-if="iosHint">iPhone: กด <v-icon size="14">mdi-export-variant</v-icon> แชร์ › "เพิ่มไปยังหน้าจอโฮม" แล้วเปิดจากไอคอนก่อน</template>
            <template v-else-if="inApp && !pushSupported()">แอปมือถือรุ่นนี้ยังไม่รองรับ — ใช้ LINE ด้านล่างแทน</template>
            <template v-else-if="!pushSupported()">เบราว์เซอร์นี้ไม่รองรับ</template>
            <template v-else>{{ pushHere ? 'เปิดอยู่' : 'ปิดอยู่' }} · เครื่องที่รับแจ้งเตือน {{ ch.push.devices.length }} เครื่อง</template>
          </div>
        </div>
        <v-switch :model-value="pushHere" :disabled="!ch?.push.available || (!pushSupported() && !pushHere)" :loading="chBusy === 'push'" color="primary" inset hide-details density="compact" aria-label="แจ้งเตือนบนเครื่องนี้" @update:model-value="togglePush" />
      </div>
      <div class="chan">
        <span class="ch-ic line"><v-icon color="white">mdi-chat-processing-outline</v-icon></span>
        <div class="grow">
          <div class="font-weight-bold">LINE</div>
          <div class="muted text-body-2">
            <template v-if="!ch?.line.available">ผู้ดูแลระบบยังไม่ได้ตั้งค่า LINE Official Account</template>
            <template v-else-if="ch.line.linked">ผูกกับ {{ ch.line.displayName || 'บัญชี LINE' }} แล้ว</template>
            <template v-else>ยังไม่ได้ผูก — รับแจ้งเตือนผ่านแชต LINE</template>
          </div>
        </div>
        <v-btn v-if="ch?.line.linked" variant="text" size="small" :loading="chBusy === 'unline'" @click="unlinkLine">ยกเลิก</v-btn>
        <v-btn v-else-if="ch?.line.available" color="primary" size="small" :loading="chBusy === 'line'" @click="getLineCode">ผูก LINE</v-btn>
      </div>
      <div v-if="lineCode" class="linebox">
        <ol class="steps">
          <li>เพิ่มเพื่อน LINE ของโครงการ <a v-if="lineCode.addFriendUrl" :href="lineCode.addFriendUrl" target="_blank" rel="noopener">{{ lineCode.basicId }}</a></li>
          <li>พิมพ์รหัสนี้ในแชต (ภายใน 15 นาที)</li>
        </ol>
        <button class="lcode" aria-label="คัดลอกรหัส" @click="copyCode">{{ lineCode.code }} <v-icon size="18">mdi-content-copy</v-icon></button>
        <div class="muted text-caption mt-1"><v-progress-circular indeterminate size="12" width="2" class="mr-1" /> รอการยืนยันจาก LINE…</div>
        <v-btn v-if="lineCode.addFriendUrl" :href="lineCode.addFriendUrl" target="_blank" rel="noopener" color="success" variant="tonal" prepend-icon="mdi-account-plus" class="mt-2">เปิด LINE</v-btn>
      </div>
      <div class="d-flex align-center flex-wrap ga-2 mt-3">
        <v-btn variant="tonal" size="small" prepend-icon="mdi-send-outline" :loading="chBusy === 'test'" @click="testSend">ส่งทดสอบถึงฉัน</v-btn>
        <span v-if="chMsg" class="text-body-2 ok-t">{{ chMsg }}</span>
        <span v-if="chErr" class="text-body-2 err">{{ chErr }}</span>
      </div>
    </div>

    <div class="glass pa-4">
      <div class="st"><v-icon>mdi-bell-cog-outline</v-icon> การแจ้งเตือนของฉัน</div>
      <div v-if="loading" class="text-center py-6"><v-progress-circular indeterminate color="secondary" /></div>
      <template v-else-if="prefs">
        <div class="lbl">ช่องทาง</div>
        <div class="row"><span><v-icon size="18">mdi-bell-outline</v-icon> ในแอป</span><v-switch v-model="prefs.channels.inapp" color="primary" inset hide-details density="compact" aria-label="แจ้งในแอป" /></div>
        <div class="row"><span><v-icon size="18">mdi-cellphone-message</v-icon> แจ้งเตือนบนมือถือ (Push)</span><v-switch v-model="prefs.channels.push" color="primary" inset hide-details density="compact" aria-label="Push" /></div>
        <div class="row"><span><v-icon size="18">mdi-chat-outline</v-icon> LINE</span><v-switch v-model="prefs.channels.line" color="primary" inset hide-details density="compact" aria-label="LINE" /></div>
        <div class="muted text-caption mb-2">Push และ LINE ต้องเชื่อมไว้ก่อนในหัวข้อ "รับแจ้งเตือนนอกแอป" ด้านบน</div>

        <div class="lbl">เงื่อนไข</div>
        <div class="row"><span>แจ้ง "พบคน/รถ/สัตว์" เฉพาะตอนไม่อยู่บ้าน</span><v-switch v-model="prefs.away_only" color="primary" inset hide-details density="compact" aria-label="เฉพาะไม่อยู่บ้าน" /></div>
        <div class="row"><span>ช่วงเวลาห้ามรบกวน</span><v-switch v-model="quiet" color="primary" inset hide-details density="compact" aria-label="ห้ามรบกวน" /></div>
        <div v-if="quiet" class="d-flex align-center ga-2 mb-2">
          <input v-model="qFrom" type="time" class="time" aria-label="เริ่ม" /> ถึง <input v-model="qTo" type="time" class="time" aria-label="สิ้นสุด" />
          <span class="muted text-caption">(ยกเว้นเหตุฉุกเฉิน)</span>
        </div>

        <div v-for="[cat, types] in groups" :key="cat">
          <div class="lbl">{{ CAT[cat] || cat }}</div>
          <div v-for="t in types" :key="t.type" class="row">
            <span>{{ t.label }} <span v-if="t.severity === 'critical'" class="crit">สำคัญ</span></span>
            <v-switch :model-value="!off.includes(t.type)" color="primary" inset hide-details density="compact" :aria-label="t.label" @update:model-value="toggle(t.type, $event)" />
          </div>
        </div>

        <div class="d-flex align-center ga-3 mt-3">
          <v-btn color="primary" :loading="saving" @click="save">บันทึก</v-btn>
          <span v-if="msg" class="text-success">{{ msg }}</span>
          <span v-if="error" class="err">{{ error }}</span>
        </div>
      </template>
      <div v-else-if="error" class="err">{{ error }}</div>
    </div>
  </div>
</template>

<style scoped>
.wrap { max-width: 760px; margin: 0 auto; }
.h { font-size: 24px; margin: 0 0 10px; }
.links { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
.st { font-weight: 700; font-size: 17px; display: flex; gap: 8px; align-items: center; margin-bottom: 6px; }
.lbl { font-size: 13px; color: var(--secondary); font-weight: 600; margin: 14px 0 4px; }
.row { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 48px; border-bottom: 1px solid var(--glass-border); }
.crit { font-size: 11px; padding: 1px 6px; border-radius: 6px; background: rgba(255, 122, 138, 0.2); color: var(--bad-text); }
.time { background: var(--field); color: var(--text); color-scheme: dark; border: 1px solid var(--field-border); border-radius: 10px; padding: 8px 10px; font: inherit; }
.err { color: var(--bad-text); }
.ok-t { color: var(--ok-text); }
.glass > * { position: relative; z-index: 1; }
.chan { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--glass-border); }
.grow { flex: 1; min-width: 0; }
.ch-ic { width: 42px; height: 42px; flex: none; border-radius: 14px; display: grid; place-items: center; }
.ch-ic.push { background: var(--grad); }
.ch-ic.line { background: linear-gradient(145deg, #3ad16b, #06b347); }
.linebox { margin-top: 10px; padding: 14px; border-radius: 18px; background: rgba(var(--text-rgb), 0.05); border: 1px solid var(--glass-border); }
.steps { margin: 0 0 8px 18px; padding: 0; font-size: 14px; line-height: 1.7; }
.steps a { color: var(--brand-2); }
.lcode { font: inherit; font-size: 30px; font-weight: 800; letter-spacing: 6px; color: var(--text); background: var(--field); border: 1px solid var(--field-border); border-radius: 16px; padding: 8px 16px; cursor: pointer; display: inline-flex; align-items: center; gap: 10px; }
</style>
