<script setup>
import { ref, onMounted } from 'vue';
import { api } from '../api.js';
import { useLiveDevices } from '../lib/realtime.js';

const s = ref(null);
const storage = ref(null);
const cards = [
  ['users', 'ผู้ใช้ทั้งหมด', 'mdi-account-multiple'],
  ['projects', 'โครงการ', 'mdi-office-building'],
  ['houses', 'บ้านทั้งหมด', 'mdi-home-variant'],
  ['activeMembers', 'สมาชิกที่ใช้งาน', 'mdi-account-check'],
  ['pendingRequests', 'คำขอรออนุมัติ', 'mdi-account-clock'],
  ['activeSubscriptions', 'บ้านที่มีแพ็กเกจ', 'mdi-credit-card-check'],
  ['devicesOnline', 'อุปกรณ์ออนไลน์', 'mdi-lan-connect'],
  ['devicesOffline', 'อุปกรณ์ออฟไลน์', 'mdi-lan-disconnect'],
  ['events24h', 'เหตุการณ์ใน 24 ชม.', 'mdi-bell-alert'],
  ['mrr', 'รายได้ประจำ (บาท/เดือน)', 'mdi-cash-multiple'],
];
useLiveDevices(async () => { s.value = await api('/admin/stats'); });
onMounted(async () => { s.value = await api('/admin/stats'); storage.value = (await api('/meta')).storage; });
</script>

<template>
  <div class="page-title">ภาพรวมระบบ</div>
  <div class="page-sub">ตัวเลขรวมทั้งแพลตฟอร์ม</div>
  <v-row v-if="s">
    <v-col v-for="[k, label, icon] in cards" :key="k" cols="12" sm="6" md="4" lg="3">
      <v-card class="stat">
        <div class="ico"><v-icon :icon="icon" /></div>
        <div class="num">{{ Number(s[k]).toLocaleString('th-TH') }}</div>
        <div class="lbl">{{ label }}</div>
      </v-card>
    </v-col>
  </v-row>
  <div v-if="storage" class="stor">
    <v-chip prepend-icon="mdi-database" :color="storage.postgres === 'postgres' ? 'success' : 'warning'" variant="tonal">Postgres: {{ storage.postgres === 'postgres' ? 'เซิร์ฟเวอร์จริง' : 'ในตัว (ทดลอง)' }}</v-chip>
    <v-chip prepend-icon="mdi-leaf" :color="storage.events === 'mongodb' ? 'success' : 'warning'" variant="tonal">เหตุการณ์: {{ storage.events === 'mongodb' ? 'MongoDB' : 'ไฟล์ในเครื่อง (ไม่ใช่ MongoDB)' }}</v-chip>
    <v-chip prepend-icon="mdi-filmstrip" :color="storage.media === 'mongodb-gridfs' ? 'success' : 'warning'" variant="tonal">รูป/วิดีโอ: {{ storage.media === 'mongodb-gridfs' ? 'MongoDB GridFS' : 'ไฟล์ในเครื่อง (ไม่ใช่ MongoDB)' }}</v-chip>
  </div>
  <v-alert variant="tonal" type="info" density="compact" class="mt-6" icon="mdi-shield-lock">
    แอดมินเห็นเฉพาะตัวเลขรวม ไม่เห็นวิดีโอหรือเนื้อหาเหตุการณ์ของลูกบ้าน
  </v-alert>
</template>
