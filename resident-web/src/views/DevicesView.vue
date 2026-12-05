<script setup lang="ts">
import { computed, ref } from 'vue';
import { useHouseStore } from '@/stores/house';
import DeviceRow from '@/components/devices/DeviceRow.vue';
import DeviceDetail from '@/components/devices/DeviceDetail.vue';
import { deviceKindLabel } from '@/utils/format';
import type { DeviceKind } from '@/types';

const house = useHouseStore();
const kind = ref<DeviceKind | 'all'>('all');
const open = ref('');
const kinds = computed(() => [...new Set(house.devices.map((d) => d.kind))]);
const list = computed(() => house.devices.filter((d) => kind.value === 'all' || d.kind === kind.value));
const roomName = (id: string | null) => house.rooms.find((r) => r.id === id)?.name || 'รอบบ้าน';
const groups = computed(() => {
  const m = new Map<string, typeof list.value>();
  for (const d of list.value) { const k = roomName(d.room_id); m.set(k, [...(m.get(k) || []), d]); }
  return [...m.entries()];
});
const selected = computed(() => house.devices.find((d) => d.id === open.value));
</script>

<template>
  <div class="wrap">
    <div class="d-flex align-center justify-space-between ga-2 mb-1">
      <h1 class="h">อุปกรณ์ทั้งหมด</h1>
      <v-btn v-if="house.current?.role === 'owner'" color="primary" prepend-icon="mdi-connection" to="/connect">เชื่อมอุปกรณ์</v-btn>
    </div>
    <v-chip-group v-model="kind" mandatory selected-class="chip-on" class="mb-2">
      <v-chip value="all" variant="tonal">ทั้งหมด {{ house.devices.length }}</v-chip>
      <v-chip v-for="k in kinds" :key="k" :value="k" variant="tonal">{{ deviceKindLabel[k] }}</v-chip>
    </v-chip-group>
    <div v-for="[room, items] in groups" :key="room" class="group glass">
      <div class="gtitle">{{ room }}</div>
      <DeviceRow v-for="d in items" :key="d.id" :device="d" @click="open = d.id" />
    </div>
    <v-dialog :model-value="!!selected" max-width="460" @update:model-value="open = ''">
      <div v-if="selected" class="glass glass-strong pa-5"><DeviceDetail :device="selected" @back="open = ''" /></div>
    </v-dialog>
  </div>
</template>

<style scoped>
.wrap { max-width: 900px; margin: 0 auto; }
.h { font-size: 24px; margin: 0 0 8px; }
.group { padding: 10px; margin-bottom: 12px; }
.gtitle { padding: 6px 10px; font-weight: 700; color: var(--secondary); }
:deep(.chip-on) { background: linear-gradient(135deg, var(--brand-2), var(--brand)) !important; color: #141416 !important; }
</style>
