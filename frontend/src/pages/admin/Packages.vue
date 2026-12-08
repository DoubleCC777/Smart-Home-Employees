<script setup>
import { ref, onMounted } from 'vue';
import { get, postWithPin } from '../../api.js';
import { baht } from '../../lib/format.js';
import { toast } from '../../lib/toast.js';
import PageHead from '../../components/PageHead.vue';
import Confirm from '../../components/Confirm.vue';
import PinDialog from '../../components/PinDialog.vue';

const list = ref([]); const dlg = ref(false); const f = ref({});
async function load() { list.value = await get('/admin/packages'); }
function edit(p) { f.value = p ? { ...p, features: (p.features || []).join('\n') } : { name: '', price_month: 199, camera_limit: 2, video_days: 7, member_limit: 4, description: '', features: '', active: true, sort: list.value.length + 1 }; dlg.value = true; }
// บันทึก 3 ขั้น: กด "บันทึก" -> กล่องยืนยัน -> กรอก PIN (หลังบ้านตรวจ PIN) แล้วจึงบันทึกจริง
const askDlg = ref(false); const pinDlg = ref(false);
const toPin = () => { askDlg.value = false; pinDlg.value = true; };
async function saveWithPin(pin) { await postWithPin('/packages', f.value, pin); }
async function saved() { toast.ok('บันทึกแพ็กเกจแล้ว'); dlg.value = false; await load(); }
onMounted(load);
</script>
<template>
  <PageHead title="แพ็กเกจ" sub="ราคาและสิทธิ์ของแต่ละแพ็กเกจ — จำนวนกล้อง จำนวนสมาชิกในบ้าน และอายุเก็บคลิปถูกบังคับใช้จริงในระบบ"><v-btn color="primary" variant="elevated" prepend-icon="mdi-plus" @click="edit()">เพิ่มแพ็กเกจ</v-btn></PageHead>
  <v-row>
    <v-col v-for="p in list" :key="p.id" cols="12" sm="6" lg="4">
      <v-card class="pa-6 h-100 d-flex flex-column" :style="p.active ? '' : 'opacity:.55'">
        <div class="d-flex align-center"><div class="text-h5 font-weight-black mr-auto">{{ p.name }}</div><v-chip v-if="!p.active" size="small">ปิดขาย</v-chip><v-btn icon="mdi-pencil" variant="text" size="small" @click="edit(p)" /></div>
        <div class="text-body-2" style="opacity:.7">{{ p.description }}</div>
        <div class="my-4"><span class="text-h4 font-weight-black">{{ baht(p.price_month).replace('.00', '') }}</span><span style="opacity:.6"> / เดือน</span></div>
        <div class="d-flex ga-2 mb-3"><v-chip size="small" prepend-icon="mdi-cctv" variant="tonal">{{ p.camera_limit }} กล้อง</v-chip><v-chip size="small" prepend-icon="mdi-account-group" variant="tonal">{{ p.member_limit }} คน</v-chip><v-chip size="small" prepend-icon="mdi-filmstrip" variant="tonal">เก็บ {{ p.video_days }} วัน</v-chip></div>
        <v-list density="compact" bg-color="transparent" class="flex-grow-1"><v-list-item v-for="x in p.features" :key="x" prepend-icon="mdi-check" :title="x" base-color="success" /></v-list>
        <v-divider class="my-3" /><div class="text-body-2"><b>{{ p.subscribers }}</b> บ้านใช้งานอยู่ · รายได้ {{ baht(p.subscribers * p.price_month) }}/เดือน</div>
      </v-card>
    </v-col>
  </v-row>
  <v-dialog v-model="dlg" max-width="560">
    <v-card class="pa-5">
      <div class="text-h6 font-weight-bold mb-4">{{ f.id ? 'แก้ไขแพ็กเกจ' : 'เพิ่มแพ็กเกจ' }}</div>
      <v-row dense>
        <v-col cols="8"><v-text-field v-model="f.name" label="ชื่อแพ็กเกจ *" /></v-col>
        <v-col cols="4"><v-text-field v-model.number="f.price_month" type="number" label="ราคา/เดือน (บาท)" /></v-col>
        <v-col cols="6" sm="3"><v-text-field v-model.number="f.camera_limit" type="number" min="1" label="จำนวนกล้อง" /></v-col>
        <v-col cols="6" sm="3"><v-text-field v-model.number="f.member_limit" type="number" min="1" label="สมาชิกในบ้าน (คน)" /></v-col>
        <v-col cols="6" sm="3"><v-text-field v-model.number="f.video_days" type="number" min="1" label="เก็บคลิป (วัน)" /></v-col>
        <v-col cols="6" sm="3"><v-text-field v-model.number="f.sort" type="number" label="ลำดับ" /></v-col>
        <v-col cols="12"><v-text-field v-model="f.description" label="คำอธิบายสั้น" /></v-col>
        <v-col cols="12"><v-textarea v-model="f.features" label="จุดเด่น (บรรทัดละ 1 ข้อ)" rows="4" /></v-col>
        <v-col cols="12"><v-switch v-model="f.active" label="เปิดขาย" color="primary" hide-details /></v-col>
      </v-row>
      <div class="d-flex justify-end ga-2 mt-4"><v-btn variant="text" @click="dlg = false">ยกเลิก</v-btn><v-btn color="primary" variant="elevated" :disabled="!f.name" @click="askDlg = true">บันทึก</v-btn></div>
    </v-card>
  </v-dialog>
  <Confirm v-model="askDlg" :title="f.id ? 'บันทึกการแก้ไขแพ็กเกจ?' : 'เพิ่มแพ็กเกจใหม่?'" confirm-text="ยืนยัน" color="primary" @confirm="toPin">
    <b>{{ f.name }}</b> · {{ baht(f.price_month || 0) }}/เดือน
    <div class="mt-1 text-body-2">มีผลกับบ้านที่ใช้แพ็กเกจนี้ทันที</div>
  </Confirm>
  <PinDialog v-model="pinDlg" :subtitle="`ยืนยันสิทธิ์บันทึกแพ็กเกจ ${f.name || ''}`" :action="saveWithPin" @done="saved" />
</template>
