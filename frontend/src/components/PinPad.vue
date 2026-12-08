<script setup>
// แป้นกรอก PIN 6 หลัก (จุดแสดงจำนวนหลัก + ปุ่มตัวเลข) — ใช้ร่วมกันระหว่างหน้าเข้าสู่ระบบและการยืนยันสิทธิ์ด้วย PIN
// กดบนจอหรือพิมพ์ตัวเลข/Backspace จากคีย์บอร์ดก็ได้ · ครบ 6 หลักจะส่ง event "complete"
import { ref, watch, onMounted, onBeforeUnmount } from 'vue';
import { keyDigit } from '../lib/pinDigits.js';

const pin = defineModel({ type: String, default: '' });
const props = defineProps({ disabled: Boolean, length: { type: Number, default: 6 } });
const emit = defineEmits(['complete']);
// buf = ค่าที่กดล่าสุด (อัปเดตทันที) — pin จาก v-model ของหน้าแม่จะเปลี่ยนในรอบเรนเดอร์ถัดไป
// ถ้าอ่าน pin ตรงๆ ตอนกดเร็วๆ หรือตอนเช็คครบ 6 หลัก จะได้ค่าเก่า แล้วไม่ส่ง "complete"
const buf = ref(pin.value);
watch(pin, (v) => { buf.value = v; }); // หน้าแม่ล้างค่า (เช่น PIN ผิด) -> เริ่มใหม่

function press(d) {
  if (props.disabled || buf.value.length >= props.length) return;
  const next = buf.value + d;
  buf.value = next;
  pin.value = next;
  if (next.length === props.length) setTimeout(() => emit('complete', next), 120); // ให้เห็นจุดครบก่อนส่ง
}
const back = () => { if (props.disabled) return; buf.value = buf.value.slice(0, -1); pin.value = buf.value; };
function onKey(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const d = keyDigit(e); // ดูตำแหน่งปุ่ม — กดได้แม้คีย์บอร์ดเป็นภาษาไทย
  if (d) { e.preventDefault(); press(d); } else if (e.key === 'Backspace') { e.preventDefault(); back(); }
}
onMounted(() => window.addEventListener('keydown', onKey));
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <div>
    <div class="pin-dots my-5" :aria-label="`PIN ${length} หลัก`">
      <span v-for="i in length" :key="i" :class="{ on: i <= pin.length }" />
    </div>
    <slot />
    <div class="pin-pad">
      <v-btn v-for="d in ['1', '2', '3', '4', '5', '6', '7', '8', '9']" :key="d" variant="tonal" class="pin-key" :disabled="disabled" @click="press(d)">{{ d }}</v-btn>
      <span />
      <v-btn variant="tonal" class="pin-key" :disabled="disabled" @click="press('0')">0</v-btn>
      <v-btn variant="text" class="pin-key" icon="mdi-backspace-outline" aria-label="ลบตัวเลข" :disabled="disabled || !pin" @click="back" />
    </div>
  </div>
</template>

<style scoped>
.pin-dots { display: flex; justify-content: center; gap: 14px; }
.pin-dots span { width: 16px; height: 16px; border-radius: 50%; border: 2px solid var(--line-2); transition: background .15s, transform .15s; }
.pin-dots span.on { background: rgb(var(--v-theme-primary)); border-color: rgb(var(--v-theme-primary)); transform: scale(1.1); }
.pin-pad { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; max-width: 280px; margin: 0 auto; }
.pin-key { height: 56px !important; font-size: 1.35rem; font-weight: 600; border-radius: 16px !important; }
</style>
