<script setup>
// กล่องกรอก PIN ยืนยันสิทธิ์ก่อนทำรายการสำคัญ (แป้นเดียวกับหน้าเข้าสู่ระบบ)
// ใช้: <PinDialog v-model="open" :subtitle="'ลบ ...'" :action="(pin) => doSomething(pin)" />
//  - action รับ PIN แล้วส่งไปหลังบ้าน (หลังบ้านตรวจ PIN จริง) · สำเร็จ = ปิดกล่อง · ผิด = ขึ้นข้อความแล้วให้กรอกใหม่
import { ref, watch } from 'vue';
import PinPad from './PinPad.vue';

const open = defineModel({ type: Boolean, default: false });
const props = defineProps({
  title: { type: String, default: 'กรอก PIN' },
  subtitle: { type: String, default: '' },
  action: { type: Function, required: true },
});
const emit = defineEmits(['done']);
const pin = ref('');
const err = ref('');
const busy = ref(false);
watch(open, (v) => { if (v) { pin.value = ''; err.value = ''; } });

async function submit(value) {
  if (busy.value || !/^[0-9]{6}$/.test(value || '')) return;
  busy.value = true;
  err.value = '';
  try {
    await props.action(value);
    open.value = false;
    emit('done');
  } catch (e) {
    err.value = e.message; // PIN ผิด / ถูกล็อก / ข้อผิดพลาดอื่น — ค้างกล่องไว้
    pin.value = '';
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <v-dialog v-model="open" max-width="380" :persistent="busy">
    <v-card class="pa-6 text-center">
      <div class="text-h6 font-weight-bold">{{ title }}</div>
      <div v-if="subtitle" class="text-caption mt-1" style="opacity: 0.7">{{ subtitle }}</div>
      <PinPad v-if="open" v-model="pin" :disabled="busy" @complete="submit">
        <v-alert v-if="err" type="error" variant="tonal" density="compact" class="mb-3 text-left">{{ err }}</v-alert>
      </PinPad>
      <v-progress-linear v-if="busy" indeterminate rounded class="mt-4" />
      <v-btn variant="text" class="mt-4" :disabled="busy" @click="open = false">ยกเลิก</v-btn>
    </v-card>
  </v-dialog>
</template>
