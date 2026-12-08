<script setup>
import { ref, watch, computed } from 'vue';
import { post, put } from '../api.js';
import { HOUSE_STATUS, HOUSE_TYPE } from '../lib/format.js';
import { kindOf, UNIT_TYPES } from '../lib/places.js';
import { toast } from '../lib/toast.js';

const model = defineModel({ type: Boolean });
// kind: ประเภทสถานที่ -> คำเรียก (บ้าน/ห้องพัก/พื้นที่) และประเภทยูนิตที่เลือกได้
const props = defineProps({ house: Object, projectId: String, kind: { type: String, default: 'village' } });
const K = computed(() => kindOf(props.kind));
const types = computed(() => UNIT_TYPES[props.kind] || UNIT_TYPES.village);
const emit = defineEmits(['saved']);
const f = ref({}); const saving = ref(false);
watch(model, (v) => { if (v) f.value = props.house ? { ...props.house } : { house_type: types.value[0], status: 'vacant', tariff: 'normal', solar_kwp: 0 }; });
async function save() {
  saving.value = true;
  try {
    const r = f.value.id ? await put(`/manage/houses/${f.value.id}`, f.value) : await post(`/projects/${props.projectId}/houses`, f.value);
    toast.ok(`บันทึกข้อมูล${K.value.unit}แล้ว`); model.value = false; emit('saved', r);
  } catch (e) { toast.err(e); } finally { saving.value = false; }
}
const opts = (m) => Object.entries(m).map(([k, v]) => ({ title: Array.isArray(v) ? v[0] : v, value: k }));
</script>
<template>
  <v-dialog v-model="model" max-width="680">
    <v-card class="pa-5">
      <div class="text-h6 font-weight-bold mb-4">{{ f.id ? `แก้ไข${K.unit} ${f.unit_no}` : `เพิ่ม${K.unit}` }}</div>
      <v-row dense>
        <v-col cols="6" sm="4"><v-text-field v-model="f.unit_no" :label="kind === 'village' ? 'เลขยูนิต *' : kind === 'hotel' || kind === 'condo' ? 'เลขห้อง *' : 'ชื่อ/รหัสพื้นที่ *'" /></v-col>
        <v-col cols="6" sm="4"><v-text-field v-model="f.house_no" :label="kind === 'village' ? 'บ้านเลขที่' : 'ชั้น / อาคาร'" /></v-col>
        <v-col cols="6" sm="4"><v-text-field v-model="f.zone" label="โซน" /></v-col>
        <v-col cols="6" sm="4"><v-select v-model="f.house_type" :items="types.map((k) => ({ title: HOUSE_TYPE[k], value: k }))" label="ประเภท" /></v-col>
        <v-col cols="6" sm="4"><v-text-field v-model.number="f.area_sqm" type="number" label="พื้นที่ใช้สอย (ตร.ม.)" /></v-col>
        <v-col cols="6" sm="4"><v-select v-model="f.status" :items="opts(HOUSE_STATUS)" label="สถานะ" /></v-col>
        <v-col cols="6" sm="4"><v-text-field v-model="f.meter_no" label="เลขมิเตอร์การไฟฟ้า" /></v-col>
        <v-col cols="6" sm="4"><v-select v-model="f.tariff" :items="[{ title: 'อัตราปกติ', value: 'normal' }, { title: 'TOU', value: 'tou' }]" label="อัตราค่าไฟ" /></v-col>
        <v-col cols="6" sm="4"><v-text-field v-model.number="f.solar_kwp" type="number" label="โซลาร์ (kWp)" /></v-col>
        <v-col cols="12"><v-textarea v-model="f.note" label="หมายเหตุ" rows="2" auto-grow /></v-col>
      </v-row>
      <div class="d-flex justify-end ga-2 mt-5"><v-btn variant="text" @click="model = false">ยกเลิก</v-btn><v-btn color="primary" variant="elevated" :loading="saving" :disabled="!f.unit_no" @click="save">บันทึก</v-btn></div>
    </v-card>
  </v-dialog>
</template>
