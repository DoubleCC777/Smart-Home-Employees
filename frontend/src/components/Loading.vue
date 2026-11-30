<script setup>
defineProps({
  loading: { type: Boolean, default: true },
  message: { type: String, default: 'กำลังโหลด...' },
  color: { type: String, default: 'primary' },
});
</script>
<template>
  <div v-if="loading" class="d-flex align-center justify-center pa-8" style="min-height: 200px">
    <div class="d-flex flex-column align-center ga-4">
      <v-progress-circular :indeterminate="true" :size="48" :width="4" :color="color" />
      <div class="text-body-2 font-weight-medium" style="opacity: 0.85">{{ message }}</div>
    </div>
  </div>
</template>