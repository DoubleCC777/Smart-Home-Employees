<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

// แป้นกด PIN 6 หลัก: ปุ่มใหญ่สำหรับนิ้ว · พิมพ์จากคีย์บอร์ดได้ · สั่นเมื่อผิด
const props = withDefaults(defineProps<{
  title: string;
  subtitle?: string;
  error?: string;
  busy?: boolean;
  length?: number;
  showForgot?: boolean;
}>(), { subtitle: '', error: '', busy: false, length: 6, showForgot: false });
const emit = defineEmits<{ complete: [pin: string]; forgot: [] }>();

const pin = ref('');
const shaking = ref(false);
const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
const filled = computed(() => pin.value.length);

function press(k: string) {
  if (props.busy || pin.value.length >= props.length) return;
  pin.value += k;
  if (navigator.vibrate) navigator.vibrate(8);
  if (pin.value.length === props.length) {
    const v = pin.value;
    setTimeout(() => emit('complete', v), 120);
  }
}
function back() { if (!props.busy) pin.value = pin.value.slice(0, -1); }
function onKey(e: KeyboardEvent) {
  if (/^\d$/.test(e.key)) press(e.key);
  else if (e.key === 'Backspace') back();
}

// ผิด → สั่นแล้วล้าง
watch(() => props.error, (e) => {
  if (!e) return;
  shaking.value = true;
  if (navigator.vibrate) navigator.vibrate([40, 40, 40]);
  setTimeout(() => { shaking.value = false; pin.value = ''; }, 450);
});
defineExpose({ reset: () => { pin.value = ''; } });

onMounted(() => window.addEventListener('keydown', onKey));
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="pinpad">
    <div class="title">{{ title }}</div>
    <div v-if="subtitle" class="muted subtitle">{{ subtitle }}</div>
    <div class="dots" :class="{ shake: shaking }" role="status" :aria-label="`ใส่แล้ว ${filled} จาก ${length} หลัก`">
      <span v-for="i in length" :key="i" class="dot" :class="{ on: i <= filled, err: shaking }" />
    </div>
    <div class="err" aria-live="polite">{{ error }}</div>
    <div class="keys">
      <button v-for="k in keys" :key="k" class="key" :disabled="busy" @click="press(k)">{{ k }}</button>
      <button class="key ghost" :disabled="busy || !showForgot" @click="emit('forgot')">
        <span v-if="showForgot" class="forgot">ลืม PIN</span>
      </button>
      <button class="key" :disabled="busy" @click="press('0')">0</button>
      <button class="key ghost" :disabled="busy" aria-label="ลบ" @click="back">
        <v-progress-circular v-if="busy" indeterminate size="22" width="2" color="secondary" />
        <v-icon v-else>mdi-backspace-outline</v-icon>
      </button>
    </div>
  </div>
</template>

<style scoped>
.pinpad { display: flex; flex-direction: column; align-items: center; width: 100%; max-width: 340px; margin: 0 auto; }
.title { font-size: 22px; font-weight: 700; text-align: center; }
.subtitle { margin-top: 4px; text-align: center; font-size: 14px; }
.dots { display: flex; gap: 16px; margin: 26px 0 8px; }
.dot { width: 15px; height: 15px; border-radius: 50%; border: 1.5px solid rgba(var(--text-rgb), 0.45); transition: all 0.15s; }
.dot.on { background: var(--grad); border-color: transparent; box-shadow: 0 0 14px rgba(var(--brand-rgb), 0.7); transform: scale(1.12); }
.dot.err { border-color: #ff7a8a; background: #ff7a8a; }
.err { min-height: 22px; color: var(--bad-text); font-size: 14px; text-align: center; margin-bottom: 10px; }
.keys { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px 22px; width: 100%; }
.key {
  height: 68px; border-radius: 50%; aspect-ratio: 1; justify-self: center; font-size: 28px; font-weight: 500; color: var(--text);
  background: rgba(255, 255, 255, 0.09); border: 1px solid rgba(255, 255, 255, 0.16); cursor: pointer;
  backdrop-filter: blur(14px); box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14);
  transition: background 0.15s, transform 0.1s; display: grid; place-items: center; font-family: inherit;
}
.key:active:not(:disabled) { transform: scale(0.94); background: rgba(var(--brand-rgb), 0.55); }
.key:hover:not(:disabled) { background: rgba(var(--brand-rgb), 0.28); border-color: rgba(var(--brand2-rgb), .5); }
:global([data-theme='light']) .key { background: rgba(255, 255, 255, 0.6); border-color: rgba(160, 90, 50, 0.15); }
.key.ghost { background: transparent; border-color: transparent; }
.key:disabled { opacity: 0.55; cursor: default; }
.forgot { font-size: 14px; color: var(--info-text); }
</style>
