<script setup>
// ป้ายสถานะจากแผนที่ { key: [ข้อความ, สี] }
const props = defineProps({ map: Object, value: String, size: { type: String, default: 'small' } });
</script>
<template>
  <v-chip :size="size" :color="(map[value] || [])[1] || 'grey'" variant="tonal" label>{{ (map[value] || [value])[0] }}</v-chip>
</template>
