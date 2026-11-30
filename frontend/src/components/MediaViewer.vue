<script setup>
// ดูรูป/คลิปจากเหตุการณ์ (ลิงก์หมดอายุใน 10 นาที)
const model = defineModel({ type: Object, default: null });
</script>
<template>
  <v-dialog :model-value="!!model" max-width="980" @update:model-value="model = null">
    <v-card v-if="model" class="pa-3">
      <div class="d-flex align-center mb-2 ga-2">
        <div class="font-weight-bold mr-auto">{{ model.title }}</div>
        <span class="text-caption" style="opacity:.6">{{ model.sub }}</span>
        <v-btn icon="mdi-close" variant="text" density="comfortable" @click="model = null" />
      </div>
      <img v-if="model.type === 'image'" :src="model.url" style="width:100%;border-radius:12px;display:block" alt="ภาพจากกล้อง" />
      <video v-else :src="model.url" controls autoplay playsinline style="width:100%;border-radius:12px;background:#000" />
      <div class="d-flex mt-2 ga-2 align-center">
        <span class="text-caption mr-auto" style="opacity:.55">ลิงก์หมดอายุอัตโนมัติเพื่อความเป็นส่วนตัว</span>
        <v-btn :href="model.url" :download="model.type === 'image' ? 'snapshot.jpg' : 'clip.mp4'" size="small" variant="tonal" prepend-icon="mdi-download">ดาวน์โหลด</v-btn>
      </div>
    </v-card>
  </v-dialog>
</template>
