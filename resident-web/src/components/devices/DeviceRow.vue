<script setup lang="ts">
import { computed } from 'vue';
import type { Device } from '@/types';
import { deviceIcon, deviceStateText } from '@/utils/format';
import { useDevicesStore } from '@/stores/devices';
import { useHouseStore } from '@/stores/house';
import { ON_OFF_KINDS } from '@/utils/deviceTypes';

const props = defineProps<{ device: Device }>();
const store = useDevicesStore();
const house = useHouseStore();
// สวิตช์ลัด เปิด/ปิด (อุปกรณ์ที่มีสถานะเปิด/ปิด) — ม่าน กลอน ดูดฝุ่น เปิดหน้ารายละเอียด
const quick = computed(() => ON_OFF_KINDS.includes(props.device.kind));
const canControl = computed(() => house.current?.role !== 'guest' && props.device.online);
const pending = computed(() => !!store.pendingOf(props.device.id));
function toggle(v: boolean | null) { store.control(props.device, { on: !!v }).catch(() => {}); }
defineEmits<{ click: [] }>();
</script>

<template>
  <div class="row" role="button" tabindex="0" @click="$emit('click')" @keydown.enter="$emit('click')">
    <span class="ic" :class="{ on: device.active, off: !device.online }"><v-icon size="22">{{ deviceIcon[device.kind] }}</v-icon></span>
    <span class="grow">
      <span class="name">{{ device.name }}</span>
      <span class="muted state">
        {{ deviceStateText(device) }}
        <span v-if="device.simulated" class="sim">ทดลอง</span>
      </span>
    </span>
    <v-progress-circular v-if="pending" indeterminate size="18" width="2" color="accent" aria-label="กำลังสั่ง" />
    <span v-if="quick && canControl" class="qs" @click.stop>
      <v-switch :model-value="!!device.state.on" :disabled="pending" color="primary" inset hide-details density="compact" :aria-label="`เปิดปิด ${device.name}`" @update:model-value="toggle" />
    </span>
    <span v-else class="dot" :class="{ off: !device.online }" :title="device.online ? 'ออนไลน์' : 'ออฟไลน์'" />
    <v-icon class="muted">mdi-chevron-right</v-icon>
  </div>
</template>

<style scoped>
.row { width: 100%; display: flex; align-items: center; gap: 12px; padding: 10px; min-height: 62px; border-radius: 16px; background: transparent; border: 0; color: var(--text); font: inherit; text-align: left; cursor: pointer; transition: background 0.2s; }
.row:hover { background: rgba(var(--brand-rgb), 0.18); }
.ic { width: 42px; height: 42px; flex: none; border-radius: 13px; display: grid; place-items: center; background: rgba(var(--brand-rgb), 0.2); }
.ic.on { background: linear-gradient(135deg, var(--brand-2), var(--brand)); color: #141416; box-shadow: 0 0 16px rgba(var(--brand2-rgb), 0.5); }
.ic.off { opacity: 0.5; }
.grow { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.name { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.state { font-size: 13px; display: flex; align-items: center; gap: 6px; }
.sim { font-size: 10px; padding: 1px 6px; border-radius: 6px; background: rgba(255, 179, 107, 0.18); color: var(--warn-text); }
.dot { width: 8px; height: 8px; border-radius: 50%; background: #7fe0b0; flex: none; }
.dot.off { background: #ff7a8a; }
.qs { display: flex; align-items: center; }
</style>
