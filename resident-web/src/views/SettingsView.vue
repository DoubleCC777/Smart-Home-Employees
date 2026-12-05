<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useHouseStore } from '@/stores/house';
import { useThemeStore } from '@/stores/theme';
import { useTheme } from 'vuetify';
import { api } from '@/services/features.service';
import type { NotifPrefs } from '@/types';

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
watch(() => house.currentId, load);
onMounted(load);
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

    <div class="glass pa-4">
      <div class="st"><v-icon>mdi-bell-cog-outline</v-icon> การแจ้งเตือนของฉัน</div>
      <div v-if="loading" class="text-center py-6"><v-progress-circular indeterminate color="secondary" /></div>
      <template v-else-if="prefs">
        <div class="lbl">ช่องทาง</div>
        <div class="row"><span><v-icon size="18">mdi-bell-outline</v-icon> ในแอป</span><v-switch v-model="prefs.channels.inapp" color="primary" inset hide-details density="compact" aria-label="แจ้งในแอป" /></div>
        <div class="row"><span><v-icon size="18">mdi-cellphone-message</v-icon> แจ้งเตือนบนมือถือ (Push)</span><v-switch v-model="prefs.channels.push" color="primary" inset hide-details density="compact" aria-label="Push" /></div>
        <div class="row"><span><v-icon size="18">mdi-chat-outline</v-icon> LINE</span><v-switch v-model="prefs.channels.line" color="primary" inset hide-details density="compact" aria-label="LINE" /></div>
        <div class="muted text-caption mb-2">Push และ LINE ต้องเชื่อมบัญชีไว้ก่อนในแอปหลัก</div>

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
.row { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 48px; border-bottom: 1px solid rgba(var(--brand2-rgb), 0.1); }
.crit { font-size: 11px; padding: 1px 6px; border-radius: 6px; background: rgba(255, 122, 138, 0.2); color: var(--bad-text); }
.time { background: rgba(var(--panel-rgb), 0.6); color: var(--text); color-scheme: dark; border: 1px solid rgba(var(--brand2-rgb), 0.35); border-radius: 10px; padding: 8px 10px; font: inherit; }
.err { color: var(--bad-text); }
</style>
