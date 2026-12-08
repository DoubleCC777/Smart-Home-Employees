<script setup>
// กล่องยืนยันก่อนทำรายการที่ย้อนกลับไม่ได้ (ปุ่มลบใช้แดงเข้ม #c62828 ให้เด่นและอ่านตัวขาวชัด)
const model = defineModel({ type: Boolean, default: false });
defineProps({ title: String, text: String, confirmText: { type: String, default: 'ยืนยัน' }, color: { type: String, default: 'error' }, loading: Boolean, disabled: Boolean });
const emit = defineEmits(['confirm']);
</script>
<template>
  <v-dialog v-model="model" max-width="440">
    <v-card class="pa-5">
      <div class="text-h6 font-weight-bold mb-2">{{ title }}</div>
      <div style="opacity:.8">{{ text }}<slot /></div>
      <div class="d-flex justify-end ga-2 mt-5">
        <v-btn variant="text" @click="model = false">ยกเลิก</v-btn>
        <v-btn :color="color === 'error' ? '#c62828' : color" variant="flat" :loading="loading" :disabled="disabled" @click="emit('confirm')">{{ confirmText }}</v-btn>
      </div>
    </v-card>
  </v-dialog>
</template>
