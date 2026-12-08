<script setup>
// กราฟ chart.js ปรับสีตามธีมสว่าง/มืด ใช้ได้ทั้ง bar line doughnut
import { computed } from 'vue';
import { useTheme } from 'vuetify';
import { Bar, Line, Doughnut } from 'vue-chartjs';
import { Chart as C, BarElement, LineElement, PointElement, ArcElement, CategoryScale, LinearScale, Tooltip, Legend, Filler } from 'chart.js';
C.register(BarElement, LineElement, PointElement, ArcElement, CategoryScale, LinearScale, Tooltip, Legend, Filler);
C.defaults.font.family = "'Inter', 'Noto Sans Thai', system-ui, sans-serif";
// แก้ทีละค่า ห้ามแทนทั้งออบเจ็กต์ — chart.js ใช้คีย์ของ defaults.animation (type, fn, ...) เป็นรายการตัวเลือกที่จะคัดลอก
// ถ้าแทนทั้งก้อน แอนิเมชันสีจะไม่มี type:'color' แล้วพังด้วย "this._fn is not a function" ตอนชี้เมาส์บนกราฟ
C.defaults.animation.duration = 900;
C.defaults.animation.easing = 'easeOutQuart';

const props = defineProps({
  type: { type: String, default: 'bar' }, labels: Array, datasets: Array, height: { type: Number, default: 260 },
  stacked: Boolean, unit: { type: String, default: '' }, legend: { type: Boolean, default: true }, horizontal: Boolean,
});
const PALETTE = ['#ff4d2e', '#18181b', '#ff9a6b', '#a1a1aa', '#3b82f6', '#22c55e', '#f59e0b'];
const vt = useTheme();
const dark = computed(() => vt.global.current.value.dark);
const pal = computed(() => (dark.value ? PALETTE.map((c) => (c === '#18181b' ? '#e4e4e7' : c)) : PALETTE));
const data = computed(() => ({
  labels: props.labels,
  datasets: props.datasets.map((d, i) => {
    const color = (dark.value && d.color === '#18181b') ? '#e4e4e7' : (d.color || pal.value[i % pal.value.length]);
    if (props.type === 'doughnut') return { borderWidth: 0, backgroundColor: d.colors || pal.value, borderRadius: 6, spacing: 2, ...d };
    return {
      backgroundColor: props.type === 'line' ? `${color}33` : color, borderColor: color, borderWidth: props.type === 'line' ? 2 : 0,
      borderRadius: props.type === 'bar' ? 8 : 0, pointRadius: props.type === 'line' ? 0 : undefined, tension: 0.35, fill: props.type === 'line' && d.fill !== false,
      maxBarThickness: 26, borderSkipped: false, ...d, ...(d.color ? { backgroundColor: d.backgroundColor || (props.type === 'line' ? `${color}22` : color), borderColor: color } : {}),
    };
  }),
}));
const ink = computed(() => (dark.value ? 'rgba(244,244,245,.62)' : 'rgba(17,17,20,.55)'));
const grid = computed(() => (dark.value ? 'rgba(255,255,255,.06)' : 'rgba(17,17,26,.06)'));
const options = computed(() => ({
  color: ink.value,
  responsive: true, maintainAspectRatio: false, indexAxis: props.horizontal ? 'y' : 'x',
  interaction: { mode: 'index', intersect: false },
  plugins: {
    legend: { display: props.legend, position: props.type === 'doughnut' ? 'right' : 'top', labels: { boxWidth: 8, boxHeight: 8, usePointStyle: true, pointStyle: 'circle', color: ink.value, padding: 14 } },
    tooltip: { backgroundColor: dark.value ? '#f4f4f5' : '#111114', titleColor: dark.value ? '#111114' : '#fff', bodyColor: dark.value ? '#111114' : '#fff', padding: 12, cornerRadius: 12, boxPadding: 4, usePointStyle: true, callbacks: { label: (c) => `${c.dataset.label || c.label}: ${Number(c.raw).toLocaleString('th-TH')} ${props.unit}` } },
  },
  ...(props.type === 'doughnut' ? { cutout: '68%' } : {
    scales: {
      x: { stacked: props.stacked, grid: { display: false }, border: { display: false }, ticks: { color: ink.value } },
      y: { stacked: props.stacked, beginAtZero: true, grid: { color: grid.value }, border: { display: false }, ticks: { color: ink.value, callback: (v) => Number(v).toLocaleString('th-TH') } },
    },
  }),
}));
const comp = computed(() => ({ bar: Bar, line: Line, doughnut: Doughnut })[props.type]);
</script>
<template>
  <div :style="{ height: `${height}px`, position: 'relative' }">
    <component :is="comp" :key="dark" :data="data" :options="options" />
  </div>
</template>
