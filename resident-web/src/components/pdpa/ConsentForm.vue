<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import LegalDialog from './LegalDialog.vue';
import type { ConsentChoice, Legal, LegalDoc } from '@/types';

/**
 * ขอความยินยอมตาม PDPA
 * - ข้อกำหนด + ประกาศความเป็นส่วนตัว: จำเป็น (ต้องติ๊กเอง ไม่ติ๊กไว้ให้ก่อน)
 * - ตำแหน่งที่ตั้ง / ข่าวสาร: ไม่บังคับ ปิดไว้เป็นค่าเริ่มต้น ถอนได้ภายหลังในหน้าโปรไฟล์
 */
const props = defineProps<{ legal: Legal; busy?: boolean; error?: string; initial?: ConsentChoice; submitLabel?: string; updated?: boolean }>();
const emit = defineEmits<{ submit: [ConsentChoice]; decline: [] }>();

const choice = reactive<Required<ConsentChoice>>({
  terms: false,
  privacy: false,
  location: !!props.initial?.location,
  marketing: !!props.initial?.marketing,
});
const ready = computed(() => choice.terms && choice.privacy);
const reading = ref(false);
const readingDoc = ref<LegalDoc | null>(null);
function read(k: 'terms' | 'privacy') { readingDoc.value = props.legal.documents[k]; reading.value = true; }
</script>

<template>
  <div class="consent">
    <div class="icon-circle"><v-icon size="30">mdi-shield-account-outline</v-icon></div>
    <h1 class="h">{{ updated ? 'เงื่อนไขมีการปรับปรุง' : 'ก่อนเริ่มใช้งาน' }}</h1>
    <p class="muted mb-3">
      {{ updated ? 'กรุณาอ่านและยอมรับเงื่อนไขฉบับใหม่เพื่อใช้งานต่อ' : 'กรุณาอ่านและยอมรับเงื่อนไขการใช้งานและการคุ้มครองข้อมูลส่วนบุคคล (PDPA)' }}
    </p>

    <div class="summary">
      <div v-for="(s, i) in legal.summary" :key="i" class="sum">
        <v-icon size="20" color="accent">{{ s.icon }}</v-icon>
        <div><div class="st">{{ s.title }}</div><div class="muted sd">{{ s.text }}</div></div>
      </div>
    </div>

    <div class="group-t">จำเป็นต้องยอมรับ</div>
    <label v-for="k in (['terms', 'privacy'] as const)" :key="k" class="row" :class="{ on: choice[k] }">
      <v-checkbox-btn v-model="choice[k]" color="primary" :aria-label="legal.purposes[k].title" />
      <div class="grow">
        <div class="rt">{{ legal.purposes[k].title }}</div>
        <button type="button" class="link" @click.prevent="read(k)">อ่าน{{ k === 'terms' ? 'ข้อกำหนด' : 'ประกาศ' }}ฉบับเต็ม</button>
      </div>
    </label>

    <div class="group-t">ไม่บังคับ · เปลี่ยนได้ภายหลังที่หน้าโปรไฟล์</div>
    <label v-for="k in (['location', 'marketing'] as const)" :key="k" class="row" :class="{ on: choice[k] }">
      <div class="grow">
        <div class="rt">{{ legal.purposes[k].title }}</div>
        <div class="muted sd">{{ legal.purposes[k].desc }}</div>
      </div>
      <v-switch v-model="choice[k]" color="primary" hide-details inset density="compact" :aria-label="legal.purposes[k].title" />
    </label>

    <div class="err">{{ error }}</div>
    <v-btn color="primary" size="x-large" block :loading="busy" :disabled="!ready" @click="emit('submit', { ...choice })">
      {{ submitLabel || 'ยอมรับและดำเนินการต่อ' }}
    </v-btn>
    <v-btn variant="text" class="mt-1" :disabled="busy" @click="emit('decline')">ไม่ยอมรับ</v-btn>
    <div class="muted text-caption mt-1">ฉบับ {{ legal.version }} · หากไม่ยอมรับ จะยังใช้งานแอปไม่ได้</div>

    <LegalDialog v-model="reading" :doc="readingDoc" :version="legal.version" />
  </div>
</template>

<style scoped>
.consent { display: flex; flex-direction: column; text-align: center; }
.icon-circle { width: 64px; height: 64px; margin: 0 auto 6px; border-radius: 50%; display: grid; place-items: center; background: rgba(var(--brand-rgb), 0.3); box-shadow: 0 0 24px rgba(var(--brand2-rgb), 0.4); }
.h { font-size: 24px; font-weight: 700; margin: 6px 0 4px; }
.summary { text-align: left; display: flex; flex-direction: column; gap: 10px; padding: 12px; border-radius: 16px; background: rgba(var(--panel-rgb), 0.45); max-height: 220px; overflow-y: auto; mask-image: linear-gradient(#000 85%, transparent); }
.sum { display: flex; gap: 10px; align-items: flex-start; }
.st { font-weight: 600; font-size: 14px; }
.sd { font-size: 13px; line-height: 1.5; }
.group-t { text-align: left; font-size: 13px; color: var(--secondary); font-weight: 600; margin: 14px 2px 6px; }
.row { display: flex; align-items: center; gap: 8px; text-align: left; padding: 8px 10px; min-height: 56px; border-radius: 14px; background: rgba(var(--brand-rgb), 0.12); margin-bottom: 8px; cursor: pointer; border: 1px solid transparent; }
.row.on { border-color: rgba(var(--brand2-rgb), 0.5); background: rgba(var(--brand-rgb), 0.22); }
.rt { font-weight: 600; font-size: 15px; }
.grow { flex: 1; min-width: 0; }
.row :deep(.v-selection-control) { flex: 0 0 auto; }
.row :deep(.v-switch) { flex: 0 0 auto; }
.link { background: none; border: 0; padding: 2px 0; color: var(--accent); font: inherit; font-size: 13px; text-decoration: underline; cursor: pointer; }
.err { min-height: 26px; padding-top: 6px; color: var(--bad-text); font-size: 14px; }
</style>
