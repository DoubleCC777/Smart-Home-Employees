<script setup>
import { ref, onMounted } from 'vue';
import { api } from '../api.js';

const list = ref([]);
const f = ref({ name: '', price_month: 299, camera_limit: 4, video_days: 14 });
const load = async () => { list.value = await api('/packages'); };
async function save() { await api('/packages', 'POST', f.value); f.value.name = ''; await load(); }
const edit = (p) => { f.value = { name: p.name, price_month: Number(p.price_month), camera_limit: p.camera_limit, video_days: p.video_days }; };
onMounted(load);
</script>

<template>
  <div class="page-title">แพ็กเกจ</div>
  <div class="page-sub">กำหนดราคา จำนวนกล้อง และระยะเวลาเก็บวิดีโอ</div>
  <v-row>
    <v-col v-for="p in list" :key="p.id" cols="12" md="4">
      <v-card class="pa-5 house-card" @click="edit(p)">
        <div class="text-overline" style="opacity:.7">{{ p.name }}</div>
        <div class="text-h4 font-weight-black">{{ Number(p.price_month).toLocaleString('th-TH') }} <span class="text-body-2">บาท/เดือน</span></div>
        <v-divider class="my-3" />
        <div><v-icon icon="mdi-cctv" size="small" class="mr-2" />กล้องสูงสุด {{ p.camera_limit }} ตัว</div>
        <div><v-icon icon="mdi-history" size="small" class="mr-2" />เก็บวิดีโอ {{ p.video_days }} วัน</div>
      </v-card>
    </v-col>
  </v-row>
  <v-card class="pa-5 mt-6" max-width="520">
    <div class="text-h6 font-weight-bold mb-3">เพิ่ม / แก้ไขแพ็กเกจ <span class="text-caption" style="opacity:.6">(ใช้ชื่อเดิมเพื่อแก้ไข หรือกดการ์ดด้านบน)</span></div>
    <v-text-field v-model="f.name" label="ชื่อ" />
    <v-text-field v-model.number="f.price_month" label="ราคาต่อเดือน (บาท)" type="number" />
    <v-text-field v-model.number="f.camera_limit" label="จำนวนกล้องสูงสุด" type="number" />
    <v-text-field v-model.number="f.video_days" label="เก็บวิดีโอ (วัน)" type="number" />
    <v-btn color="primary" :disabled="!f.name" @click="save">บันทึก</v-btn>
  </v-card>
</template>
