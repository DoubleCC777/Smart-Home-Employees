<script setup>
// นับตัวเลขขึ้นแบบนุ่มๆ โดยคงรูปแบบเดิม เช่น "฿12,345" หรือ "8/10"
import { ref, watch, onMounted, onBeforeUnmount } from 'vue';
const props = defineProps({ value: [String, Number], duration: { type: Number, default: 900 } });
const shown = ref('');
let raf;
function run() {
  cancelAnimationFrame(raf);
  const str = String(props.value ?? '');
  const m = str.match(/-?[\d,]+(\.\d+)?/);
  if (!m) { shown.value = str; return; }
  const target = Number(m[0].replace(/,/g, ''));
  const dec = m[1] ? m[1].length - 1 : 0;
  const pre = str.slice(0, m.index); const post = str.slice(m.index + m[0].length);
  const fmt = new Intl.NumberFormat('th-TH', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const useComma = m[0].includes(',') || Math.abs(target) >= 1000;
  const t0 = performance.now();
  const step = (t) => {
    const p = Math.min(1, (t - t0) / props.duration);
    const e = 1 - (1 - p) ** 4;
    const v = target * e;
    shown.value = pre + (useComma ? fmt.format(v) : v.toFixed(dec)) + post;
    if (p < 1) raf = requestAnimationFrame(step); else shown.value = str;
  };
  raf = requestAnimationFrame(step);
}
onMounted(run);
watch(() => props.value, run);
onBeforeUnmount(() => cancelAnimationFrame(raf));
</script>
<template><span>{{ shown }}</span></template>
