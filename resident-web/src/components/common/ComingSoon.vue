<script setup lang="ts">
defineProps<{ title: string; icon: string; phase: number; items: string[] }>();
</script>

<template>
  <div class="soon glass">
    <div class="ic"><v-icon size="38">{{ icon }}</v-icon></div>
    <h1>{{ title }}</h1>
    <div class="phase">จะเปิดใช้ในส่วนที่ {{ phase }}</div>
    <ul>
      <li v-for="i in items" :key="i"><v-icon size="16" color="secondary">mdi-check-circle-outline</v-icon> {{ i }}</li>
    </ul>
    <v-btn to="/" color="primary" class="mt-4" prepend-icon="mdi-home-variant-outline">กลับหน้าหลัก</v-btn>
  </div>
</template>

<style scoped>
.soon { max-width: 560px; margin: 4vh auto; padding: 32px 24px; text-align: center; }
.ic { width: 76px; height: 76px; margin: 0 auto 12px; border-radius: 22px; display: grid; place-items: center; background: linear-gradient(135deg, var(--brand-2), var(--brand)); color: #141416; box-shadow: 0 12px 30px -10px rgba(var(--brand-rgb), 0.9); }
h1 { font-size: 24px; margin: 0; }
.phase { display: inline-block; margin: 8px 0 16px; padding: 4px 12px; border-radius: 999px; background: rgba(141, 216, 232, 0.14); color: var(--info-text); font-size: 13px; }
ul { list-style: none; padding: 0; margin: 0; text-align: left; display: inline-flex; flex-direction: column; gap: 8px; }
</style>
