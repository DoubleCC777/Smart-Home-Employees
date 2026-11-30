<script setup>
defineProps({ title: String, sub: String, back: [String, Object] });
</script>
<template>
  <div class="page-head d-flex align-center flex-wrap ga-3">
    <v-btn v-if="back" :to="back" icon="mdi-arrow-left" variant="outlined" density="comfortable" style="border-color:var(--line-2)" />
    <div class="mr-auto" style="min-width:0">
      <h1 class="page-title">{{ title }}</h1>
      <div v-if="sub" class="page-sub mb-0">{{ sub }}</div>
    </div>
    <slot />
  </div>
</template>
