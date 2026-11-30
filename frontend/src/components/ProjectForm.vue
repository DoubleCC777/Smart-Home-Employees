<script setup>
import { ref, watch } from 'vue';
import { post, put } from '../api.js';
import { PROJECT_STATUS } from '../lib/format.js';
import { toast } from '../lib/toast.js';

const model = defineModel({ type: Boolean });
const props = defineProps({ project: Object });
const emit = defineEmits(['saved']);
const f = ref({}); const saving = ref(false);
watch(model, (v) => { if (v) f.value = props.project ? { ...props.project } : { status: 'selling' }; });
async function save() {
  saving.value = true;
  try { const r = f.value.id ? await put(`/projects/${f.value.id}`, f.value) : await post('/projects', f.value); toast.ok('บันทึกโครงการแล้ว'); model.value = false; emit('saved', r); }
  catch (e) { toast.err(e); } finally { saving.value = false; }
}
</script>
<template>
  <v-dialog v-model="model" max-width="720">
    <v-card class="pa-5">
      <div class="text-h6 font-weight-bold mb-4">{{ f.id ? 'แก้ไขโครงการ' : 'สร้างโครงการ' }}</div>
      <v-row dense>
        <v-col cols="12" sm="8"><v-text-field v-model="f.name" label="ชื่อโครงการ *" /></v-col>
        <v-col cols="12" sm="4"><v-text-field v-model="f.code" label="รหัสโครงการ" placeholder="เช่น GRN" /></v-col>
        <v-col cols="12" sm="8"><v-text-field v-model="f.company" label="บริษัทผู้พัฒนา" /></v-col>
        <v-col cols="12" sm="4"><v-select v-model="f.status" :items="Object.entries(PROJECT_STATUS).map(([k, v]) => ({ title: v[0], value: k }))" label="สถานะ" /></v-col>
        <v-col cols="12"><v-text-field v-model="f.address" label="ที่อยู่" /></v-col>
        <v-col cols="12" sm="4"><v-text-field v-model="f.province" label="จังหวัด" /></v-col>
        <v-col cols="12" sm="4"><v-text-field v-model="f.phone" label="เบอร์นิติบุคคล" /></v-col>
        <v-col cols="12" sm="4"><v-text-field v-model.number="f.planned_units" type="number" label="จำนวนยูนิตตามแผน" /></v-col>
        <v-col cols="6"><v-text-field v-model.number="f.lat" type="number" label="ละติจูด" hint="ใช้เป็นจุดเริ่มต้น Geofence ของบ้าน" persistent-hint /></v-col>
        <v-col cols="6"><v-text-field v-model.number="f.lng" type="number" label="ลองจิจูด" /></v-col>
      </v-row>
      <div class="d-flex justify-end ga-2 mt-5"><v-btn variant="text" @click="model = false">ยกเลิก</v-btn><v-btn color="primary" variant="elevated" :loading="saving" :disabled="!f.name" @click="save">บันทึก</v-btn></div>
    </v-card>
  </v-dialog>
</template>
