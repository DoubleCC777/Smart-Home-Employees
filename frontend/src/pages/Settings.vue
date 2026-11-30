<script setup>
import { ref, onMounted } from 'vue';
import { api } from '../api.js';

const n = ref({ push_enabled: true, line_enabled: false, line_user_id: '' });
const saved = ref(false);
onMounted(async () => { n.value = await api('/me/notifications'); });
async function save() { await api('/me/notifications', 'PUT', n.value); saved.value = true; setTimeout(() => (saved.value = false), 2500); }
</script>

<template>
  <div class="page-title">ตั้งค่าการแจ้งเตือน</div>
  <div class="page-sub">เลือกช่องทางรับแจ้งเตือนเมื่อมีเหตุการณ์ เช่น คนยืนหน้าบ้านนานเกินกำหนด</div>
  <v-card class="pa-5" max-width="560">
    <v-switch v-model="n.push_enabled" label="Push ในแอป" color="primary" hide-details />
    <v-switch v-model="n.line_enabled" label="แจ้งเตือนผ่าน LINE" color="primary" hide-details />
    <v-text-field v-if="n.line_enabled" v-model="n.line_user_id" label="LINE User ID" class="mt-3" prepend-inner-icon="mdi-chat" />
    <v-btn color="primary" class="mt-3" @click="save">บันทึก</v-btn>
    <v-alert v-if="saved" type="success" variant="tonal" density="compact" class="mt-3">บันทึกแล้ว</v-alert>
    <p class="text-caption mt-4" style="opacity:.6">เก็บการตั้งค่าไว้แล้ว การส่ง Push/LINE จริงจะเชื่อมในขั้นถัดไป</p>
  </v-card>
</template>
