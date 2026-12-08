<script setup lang="ts">
import { useDisplay } from 'vuetify';
import type { LegalDoc } from '@/types';

/** แสดงข้อกำหนด/ประกาศความเป็นส่วนตัวฉบับเต็ม (เต็มจอบนมือถือ) */
defineProps<{ doc: LegalDoc | null; version?: string }>();
const open = defineModel<boolean>({ default: false });
const { xs } = useDisplay();
</script>

<template>
  <v-dialog v-model="open" :fullscreen="xs" max-width="640" scrollable>
    <div class="legal glass glass-strong">
      <div class="head">
        <div>
          <div class="t">{{ doc?.title }}</div>
          <div v-if="version" class="muted text-caption">ฉบับ {{ version }}</div>
        </div>
        <v-btn icon="mdi-close" variant="text" aria-label="ปิด" @click="open = false" />
      </div>
      <div class="body">
        <section v-for="(s, i) in doc?.sections || []" :key="i">
          <h3>{{ s.h }}</h3>
          <p v-for="(p, j) in s.p" :key="j">{{ p }}</p>
        </section>
      </div>
      <div class="foot">
        <v-btn color="primary" size="large" block @click="open = false">อ่านแล้ว</v-btn>
      </div>
    </div>
  </v-dialog>
</template>

<style scoped>
.legal { display: flex; flex-direction: column; max-height: 100%; height: 100%; border-radius: inherit; }
.head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; padding: 18px 12px 10px 20px; border-bottom: 1px solid rgba(var(--brand2-rgb), 0.2); }
.t { font-size: 19px; font-weight: 700; }
.body { flex: 1; overflow-y: auto; padding: 8px 20px 16px; line-height: 1.75; }
.body h3 { font-size: 16px; color: var(--secondary); margin: 16px 0 6px; }
.body p { margin: 0 0 8px; color: rgba(var(--text-rgb), 0.88); font-size: 15px; }
.foot { padding: 12px 20px calc(16px + var(--safe-bottom)); border-top: 1px solid rgba(var(--brand2-rgb), 0.2); }
</style>
