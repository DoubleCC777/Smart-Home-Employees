<script setup lang="ts">
import { computed, ref } from 'vue';
import { useHouseStore } from '@/stores/house';
import { api } from '@/services/features.service';

/** โหมดบ้าน: อยู่บ้าน / ไม่อยู่บ้าน (แจ้งเตือนคน รถ สัตว์) / ปิดแจ้งเตือน */
const house = useHouseStore();
const busy = ref('');
const error = ref('');
const mode = computed(() => house.current?.security_mode || 'home');
const canSet = computed(() => house.current && house.current.role !== 'guest');
const MODES = [
  { k: 'home', l: 'อยู่บ้าน', ic: 'mdi-home-account', d: 'แจ้งเฉพาะเหตุสำคัญ' },
  { k: 'away', l: 'ไม่อยู่บ้าน', ic: 'mdi-shield-lock', d: 'แจ้งเมื่อพบคน/รถ/สัตว์' },
  { k: 'off', l: 'ปิดแจ้งเตือน', ic: 'mdi-bell-off', d: 'ไม่แจ้งจากกล้อง' },
] as const;
async function set(k: 'home' | 'away' | 'off') {
  if (!house.current || k === mode.value) return;
  busy.value = k; error.value = '';
  try { await api.setMode(house.current.id, k); house.current.security_mode = k; }
  catch (e) { error.value = (e as Error).message; } finally { busy.value = ''; }
}
</script>

<template>
  <div>
    <div class="modes">
      <button v-for="m in MODES" :key="m.k" class="m" :class="[m.k, { on: mode === m.k }]" :disabled="!canSet || !!busy" @click="set(m.k)">
        <v-progress-circular v-if="busy === m.k" indeterminate size="22" width="2" />
        <v-icon v-else size="24">{{ m.ic }}</v-icon>
        <b>{{ m.l }}</b><span>{{ m.d }}</span>
      </button>
    </div>
    <div v-if="error" class="err">{{ error }}</div>
  </div>
</template>

<style scoped>
.modes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.m { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 12px 6px; min-height: 92px; border-radius: 16px; border: 1px solid rgba(var(--brand2-rgb), 0.3); background: rgba(var(--panel-rgb), 0.35); color: var(--text); font: inherit; cursor: pointer; text-align: center; }
.m b { font-size: 14px; }
.m span { font-size: 11px; color: rgba(var(--text-rgb), 0.65); }
.m.on.home { background: rgba(127, 224, 176, 0.2); border-color: #7fe0b0; }
.m.on.away { background: rgba(255, 179, 107, 0.22); border-color: #ffb36b; }
.m.on.off { background: rgba(var(--text-rgb), 0.1); border-color: rgba(var(--text-rgb), 0.5); }
.m:disabled { cursor: default; }
.err { color: var(--bad-text); font-size: 13px; margin-top: 6px; }
</style>
