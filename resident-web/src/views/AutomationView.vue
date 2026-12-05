<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useHouseStore } from '@/stores/house';
import { useDevicesStore } from '@/stores/devices';
import { api } from '@/services/features.service';
import { deviceIcon, timeAgo } from '@/utils/format';
import type { Device, DevicePatch, Scene, SceneAction } from '@/types';

// ฉากสำเร็จรูป: กดครั้งเดียวสั่งหลายอุปกรณ์ + เปลี่ยนโหมดบ้าน · แก้รายการอุปกรณ์ · ตั้งเวลาอัตโนมัติ (เวลาไทย)
const house = useHouseStore();
const devStore = useDevicesStore();
const scenes = ref<Scene[]>([]);
const loading = ref(false);
const error = ref('');
const running = ref('');
const canUse = computed(() => house.current?.role !== 'guest');
const ctlDevices = computed(() => house.devices.filter((d) => !!OPTS[d.kind]));
const roomName = (id: string | null) => house.rooms.find((r) => r.id === id)?.name || 'รอบบ้าน';
const MODE_TXT: Record<string, string> = { home: 'โหมดอยู่บ้าน', away: 'โหมดไม่อยู่บ้าน', off: 'ปิดแจ้งเตือน' };
const DAYS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];

async function load() {
  if (!house.currentId) return;
  loading.value = true; error.value = '';
  try { scenes.value = await api.scenes(house.currentId); } catch (e) { error.value = (e as Error).message; } finally { loading.value = false; }
}
async function run(s: Scene) {
  running.value = s.key; error.value = '';
  try {
    const r = await api.runScene(house.currentId, s.key);
    const skipped = r.results.filter((x) => x.status === 'skipped').length;
    devStore.toast = { text: `เริ่มฉาก "${s.name}" · สั่ง ${r.results.length - skipped} อุปกรณ์${skipped ? ` (ข้าม ${skipped})` : ''}${r.modeChanged ? ` · ${MODE_TXT[r.mode || ''] || ''}` : ''}`, color: 'success', at: Date.now() };
    if (r.modeChanged && house.current && r.mode) house.current.security_mode = r.mode as 'home' | 'away' | 'off';
    s.last_run_at = new Date().toISOString();
  } catch (e) { error.value = (e as Error).message; } finally { running.value = ''; }
}
watch(() => house.currentId, load);
onMounted(load);

// ---------- แก้ไขฉาก
type Choice = 'skip' | 'on' | 'off' | 'dim' | 'open' | 'close' | 'cool' | 'lock' | 'unlock' | 'start' | 'dock';
const editing = ref<Scene | null>(null);
const choices = ref<Record<string, Choice>>({});
const mode = ref<string>('');
const schOn = ref(false);
const schTime = ref('22:00');
const schDays = ref<number[]>([]);
const saving = ref(false);
const OPTS: Record<string, [Choice, string][]> = {
  light: [['skip', 'ไม่เปลี่ยน'], ['on', 'เปิด'], ['dim', 'หรี่ 20%'], ['off', 'ปิด']],
  plug: [['skip', 'ไม่เปลี่ยน'], ['on', 'เปิด'], ['off', 'ปิด']],
  ac: [['skip', 'ไม่เปลี่ยน'], ['cool', 'เปิด 25°C'], ['on', 'เปิด 26°C'], ['off', 'ปิด']],
  curtain: [['skip', 'ไม่เปลี่ยน'], ['open', 'เปิด'], ['close', 'ปิด']],
  garage_door: [['skip', 'ไม่เปลี่ยน'], ['open', 'เปิด'], ['close', 'ปิด']],
  lock: [['skip', 'ไม่เปลี่ยน'], ['lock', 'ล็อก'], ['unlock', 'ปลดล็อก']],
  vacuum: [['skip', 'ไม่เปลี่ยน'], ['start', 'เริ่มดูดฝุ่น'], ['dock', 'กลับแท่น']],
};
for (const k of ['switch', 'fan', 'tv', 'speaker', 'heater', 'humidifier', 'air_purifier', 'valve', 'siren', 'other']) OPTS[k] = OPTS.plug;
function toChoice(d: Device, a?: SceneAction): Choice {
  if (!a) return 'skip';
  const p = a.patch;
  if (d.kind === 'curtain' || d.kind === 'garage_door') return Number(p.position) > 0 ? 'open' : 'close';
  if (d.kind === 'lock') return p.locked === false ? 'unlock' : 'lock';
  if (d.kind === 'vacuum') return p.action === 'dock' ? 'dock' : 'start';
  if (p.on === false) return 'off';
  if (d.kind === 'light' && Number(p.brightness) <= 30) return 'dim';
  if (d.kind === 'ac') return Number(p.temp) === 25 ? 'cool' : 'on';
  return 'on';
}
function toPatch(d: Device, c: Choice): DevicePatch | null {
  switch (c) {
    case 'on': return d.kind === 'ac' ? { on: true, temp: 26, mode: 'cool' } : d.kind === 'light' ? { on: true, brightness: 80 } : { on: true };
    case 'dim': return { on: true, brightness: 20 };
    case 'cool': return { on: true, temp: 25, mode: 'cool' };
    case 'off': return { on: false };
    case 'open': return { position: 100 };
    case 'close': return { position: 0 };
    case 'lock': return { locked: true };
    case 'unlock': return { locked: false };
    case 'start': return { action: 'start' };
    case 'dock': return { action: 'dock' };
    default: return null;
  }
}
function edit(s: Scene) {
  editing.value = s;
  const byId = new Map(s.actions.map((a) => [a.device_id, a]));
  choices.value = Object.fromEntries(ctlDevices.value.map((d) => [d.id, toChoice(d, byId.get(d.id))]));
  mode.value = s.mode || '';
  schOn.value = s.schedule.on;
  schTime.value = s.schedule.time || '22:00';
  schDays.value = [...s.schedule.days];
}
async function save() {
  if (!editing.value) return;
  saving.value = true; error.value = '';
  try {
    const actions = ctlDevices.value.map((d) => ({ device_id: d.id, patch: toPatch(d, choices.value[d.id]) })).filter((a) => a.patch) as SceneAction[];
    const r = await api.saveScene(house.currentId, editing.value.key, { actions, mode: (mode.value || null) as Scene['mode'], schedule: { on: schOn.value, time: schTime.value, days: schDays.value } });
    scenes.value = scenes.value.map((s) => (s.key === r.key ? r : s));
    editing.value = null;
  } catch (e) { error.value = (e as Error).message; } finally { saving.value = false; }
}
const schText = (s: Scene) => (s.schedule.on && s.schedule.time
  ? `ทุก${s.schedule.days.length && s.schedule.days.length < 7 ? s.schedule.days.map((d) => DAYS[d]).join(' ') : 'วัน'} ${s.schedule.time} น.` : '');
</script>

<template>
  <div class="wrap">
    <h1 class="h">ฉากและระบบอัตโนมัติ</h1>
    <p class="muted mb-3">กดครั้งเดียว สั่งหลายอุปกรณ์พร้อมกัน · ตั้งเวลาให้ทำงานเองได้ (เวลาไทย)</p>
    <div v-if="error" class="err">{{ error }}</div>
    <div v-if="loading && !scenes.length" class="text-center py-8"><v-progress-circular indeterminate color="secondary" /></div>
    <div class="grid">
      <div v-for="s in scenes" :key="s.key" class="scene glass" :class="s.key">
        <div class="top">
          <span class="ic"><v-icon size="28">{{ s.icon }}</v-icon></span>
          <div class="grow">
            <div class="name">{{ s.name }}</div>
            <div class="muted text-body-2">{{ s.desc }}</div>
          </div>
        </div>
        <div class="meta">
          <span><v-icon size="15">mdi-devices</v-icon> {{ s.actions.length }} อุปกรณ์</span>
          <span v-if="s.mode"><v-icon size="15">mdi-shield-home</v-icon> {{ MODE_TXT[s.mode] }}</span>
          <span v-if="schText(s)" class="sch"><v-icon size="15">mdi-clock-outline</v-icon> {{ schText(s) }}</span>
          <span v-if="s.last_run_at"><v-icon size="15">mdi-history</v-icon> ใช้ล่าสุด {{ timeAgo(s.last_run_at) }}</span>
        </div>
        <div class="acts">
          <v-btn color="primary" :loading="running === s.key" :disabled="!canUse || !!running" prepend-icon="mdi-play" @click="run(s)">เริ่มฉากนี้</v-btn>
          <v-btn variant="text" :disabled="!canUse" prepend-icon="mdi-pencil-outline" @click="edit(s)">แก้ไข/ตั้งเวลา</v-btn>
        </div>
      </div>
    </div>
    <div v-if="!canUse" class="muted text-body-2 mt-3"><v-icon size="16">mdi-eye-outline</v-icon> ผู้เข้าชั่วคราวดูได้อย่างเดียว</div>

    <v-dialog :model-value="!!editing" max-width="560" scrollable @update:model-value="editing = null">
      <div v-if="editing" class="glass glass-strong dlg">
        <div class="dh"><v-icon>{{ editing.icon }}</v-icon> แก้ฉาก “{{ editing.name }}”</div>
        <div class="body">
          <div class="lbl">โหมดบ้านเมื่อเริ่มฉาก</div>
          <v-btn-toggle v-model="mode" mandatory density="comfortable" divided class="mb-3" color="secondary">
            <v-btn value="">ไม่เปลี่ยน</v-btn><v-btn value="home">อยู่บ้าน</v-btn><v-btn value="away">ไม่อยู่บ้าน</v-btn>
          </v-btn-toggle>
          <div class="lbl">อุปกรณ์</div>
          <div v-for="d in ctlDevices" :key="d.id" class="drow">
            <v-icon size="20">{{ deviceIcon[d.kind] }}</v-icon>
            <div class="grow"><div class="dn">{{ d.name }}</div><div class="muted text-caption">{{ roomName(d.room_id) }}</div></div>
            <select v-model="choices[d.id]" class="sel" :aria-label="`การทำงานของ ${d.name}`">
              <option v-for="[v, l] in OPTS[d.kind]" :key="v" :value="v">{{ l }}</option>
            </select>
          </div>
          <div class="lbl mt-3">ตั้งเวลา</div>
          <div class="d-flex align-center ga-3 flex-wrap">
            <v-switch v-model="schOn" color="primary" inset hide-details label="ทำงานอัตโนมัติ" />
            <input v-model="schTime" type="time" class="time" :disabled="!schOn" aria-label="เวลา" />
          </div>
          <div class="days">
            <button v-for="(d, i) in DAYS" :key="i" class="day" :class="{ on: schDays.includes(i) }" :disabled="!schOn"
              @click="schDays = schDays.includes(i) ? schDays.filter((x) => x !== i) : [...schDays, i]">{{ d }}</button>
          </div>
          <div class="muted text-caption">ไม่เลือกวัน = ทุกวัน</div>
        </div>
        <div class="foot">
          <v-btn variant="text" @click="editing = null">ยกเลิก</v-btn>
          <v-btn color="primary" :loading="saving" @click="save">บันทึก</v-btn>
        </div>
      </div>
    </v-dialog>
  </div>
</template>

<style scoped>
.wrap { max-width: 1100px; margin: 0 auto; }
.h { font-size: 24px; margin: 0 0 4px; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 12px; }
.scene { padding: 16px; display: flex; flex-direction: column; gap: 10px; }
.top { display: flex; gap: 12px; align-items: flex-start; }
.ic { width: 52px; height: 52px; flex: none; border-radius: 16px; display: grid; place-items: center; background: linear-gradient(135deg, var(--brand-2), var(--brand)); color: #141416; }
.away .ic, .vacation .ic { background: linear-gradient(135deg, #ffd2a6, #ffb36b); }
.good_night .ic { background: linear-gradient(135deg, #c9b6a6, #4b4185); color: var(--text); }
.morning .ic { background: linear-gradient(135deg, #bdf0f8, #8dd8e8); }
.grow { flex: 1; min-width: 0; }
.name { font-size: 18px; font-weight: 700; }
.meta { display: flex; flex-wrap: wrap; gap: 6px 12px; font-size: 13px; color: rgba(var(--text-rgb), 0.75); }
.sch { color: var(--info-text); }
.acts { display: flex; gap: 8px; flex-wrap: wrap; }
.err { color: var(--bad-text); margin-bottom: 8px; }
.dlg { display: flex; flex-direction: column; max-height: 88dvh; }
.dh { padding: 16px 18px 8px; font-size: 18px; font-weight: 700; display: flex; gap: 8px; align-items: center; }
.body { overflow-y: auto; padding: 4px 18px 10px; }
.foot { display: flex; justify-content: flex-end; gap: 8px; padding: 10px 18px 16px; border-top: 1px solid rgba(var(--brand2-rgb), 0.2); }
.lbl { font-size: 13px; color: var(--secondary); font-weight: 600; margin: 6px 0; }
.drow { display: flex; align-items: center; gap: 10px; padding: 6px 0; }
.dn { font-size: 14px; font-weight: 600; }
.sel, .time { background: rgba(var(--panel-rgb), 0.6); color: var(--text); border: 1px solid rgba(var(--brand2-rgb), 0.35); border-radius: 10px; padding: 8px 10px; font: inherit; font-size: 14px; min-height: 40px; }
.time { color-scheme: dark; }
.days { display: flex; gap: 6px; flex-wrap: wrap; margin: 8px 0 4px; }
.day { width: 40px; height: 40px; border-radius: 50%; border: 1px solid rgba(var(--brand2-rgb), 0.35); background: transparent; color: var(--text); font: inherit; cursor: pointer; }
.day.on { background: #8dd8e8; color: #141416; border-color: transparent; font-weight: 700; }
.day:disabled { opacity: 0.4; }
</style>
