<script setup>
defineProps({ icon: { type: String, default: 'mdi-inbox-outline' }, title: String, text: String });
</script>
<template>
  <div class="text-center pa-8" style="opacity:.8">
    <v-icon :icon="icon" size="48" color="primary" class="mb-3" />
    <div class="font-weight-bold">{{ title }}</div>
    <div class="text-body-2" style="opacity:.7">{{ text }}</div>
    <div class="mt-3"><slot /></div>
  </div>
</template>
