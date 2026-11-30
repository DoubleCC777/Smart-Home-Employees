<script setup>
// การ์ดตัวเลข: ป้าย + ไอคอนวงกลม + ตัวเลขนับขึ้น · accent = การ์ดไล่สีแดงส้มเด่น · progress = แถบสัดส่วน 0–100
import CountUp from './CountUp.vue';
defineProps({ icon: String, label: String, value: [String, Number], sub: String, color: { type: String, default: '' }, to: [String, Object], accent: Boolean, progress: Number });
</script>
<template>
  <v-card class="stat h-100" :class="{ 'accent-card': accent }" :to="to" :ripple="false">
    <div class="top">
      <div class="lbl text-truncate">{{ label }}</div>
      <div class="ico" :style="!accent && color ? `color:${color}` : ''"><v-icon :icon="icon || 'mdi-chart-box-outline'" /></div>
    </div>
    <div class="num"><CountUp :value="value" /></div>
    <div v-if="sub" class="sub">{{ sub }}</div>
    <div v-if="progress !== undefined && progress !== null" class="bar"><i :style="{ width: `${Math.max(0, Math.min(100, progress))}%`, '--c': color || undefined }" /></div>
    <slot />
  </v-card>
</template>
