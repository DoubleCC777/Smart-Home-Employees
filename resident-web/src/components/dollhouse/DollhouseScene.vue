<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Dollhouse } from './scene';
import { deviceIcon } from '@/utils/format';
import type { Device, Room } from '@/types';
import type { FloorView } from '@/stores/house';
import type { FurnitureItem } from './furniture';
import type { AvatarStyle } from './avatar';

const props = defineProps<{
  rooms: Room[];
  devices: Device[];
  footprint: { w: number; d: number; floors: number };
  floor: FloorView;
  roof: boolean;
  selectedRoomId: string;
  selectedDeviceId: string;
  furniture?: FurnitureItem[] | null;
  showMarkers?: boolean;
  avatar?: AvatarStyle | null;
}>();
const emit = defineEmits<{ 'select-room': [id: string | null]; 'select-device': [id: string] }>();

const host = ref<HTMLElement>();
const markerEls = new Map<string, HTMLElement>();
const hoverName = ref('');
let house: Dollhouse | null = null;
const failed = ref(false);

function setMarkerRef(id: string, el: unknown) {
  if (el instanceof HTMLElement) markerEls.set(id, el); else markerEls.delete(id);
}
function syncMarkers() {
  house?.setMarkers(props.devices.filter((d) => markerEls.has(d.id)).map((d) => ({ el: markerEls.get(d.id)!, device: d })));
}

onMounted(async () => {
  try {
    house = new Dollhouse(host.value!, {
      onSelectRoom: (id) => emit('select-room', id),
      onHoverRoom: (id) => { hoverName.value = props.rooms.find((r) => r.id === id)?.name || ''; },
    });
  } catch (e) {
    console.error(e);
    failed.value = true; // เครื่องที่ไม่รองรับ WebGL
    return;
  }
  house.setData(props.rooms, props.devices, props.footprint, props.furniture ?? null);
  house.setRoof(props.roof);
  house.setFloor(props.floor);
  house.setAvatar(props.avatar ?? null);
  await nextTick();
  syncMarkers();
});

// สถานะอุปกรณ์เปลี่ยน (สั่งงาน/เรียลไทม์) → วาดใหม่ให้ไฟ/สถานะในบ้าน 3D ตรงกับของจริง
const deviceSig = () => props.devices.map((d) => `${d.id}:${d.active ? 1 : 0}:${d.online ? 1 : 0}:${JSON.stringify(d.state)}`).join('|');
watch(() => [props.rooms, props.devices, props.footprint, deviceSig(), JSON.stringify(props.furniture ?? null)], async () => {
  if (!house) return;
  house.setData(props.rooms, props.devices, props.footprint, props.furniture ?? null);
  house.setSelected(props.selectedRoomId || null, false);
  await nextTick();
  syncMarkers();
});
watch(() => props.floor, (f) => house?.setFloor(f));
watch(() => props.roof, (r) => house?.setRoof(r));
watch(() => JSON.stringify(props.avatar ?? null), () => house?.setAvatar(props.avatar ?? null));
// รอให้ชั้นเลื่อนออกก่อนแล้วค่อยซูมเข้าห้อง
watch(() => props.selectedRoomId, (id) => { window.setTimeout(() => house?.setSelected(id || null, !!id), 60); });

onBeforeUnmount(() => { house?.dispose(); house = null; });

defineExpose({
  resetView: () => house?.resetView(),
  zoomIn: () => house?.zoom(0.8),
  zoomOut: () => house?.zoom(1.25),
  walkToRoom: (id: string, interact = false, onArrive?: () => void) => house?.walkToRoom(id, interact, onArrive),
  avatarInteract: () => house?.avatarInteract(),
});
</script>

<template>
  <div class="dollhouse">
    <div ref="host" class="canvas-host" />
    <div v-if="failed" class="fallback">
      <v-icon size="48" color="secondary">mdi-home-alert-outline</v-icon>
      <div>อุปกรณ์นี้แสดงบ้าน 3D ไม่ได้ (ไม่รองรับ WebGL)</div>
      <div class="muted text-caption">ยังดูห้องและอุปกรณ์ได้จากรายการด้านข้าง</div>
    </div>
    <transition name="fade">
      <div v-if="hoverName" class="hover-chip glass">{{ hoverName }}</div>
    </transition>
    <template v-if="showMarkers !== false">
    <button
      v-for="d in devices"
      :key="d.id"
      :ref="(el) => setMarkerRef(d.id, el)"
      class="marker"
      :class="{ active: d.active, offline: !d.online, selected: d.id === selectedDeviceId, cam: d.kind === 'camera' }"
      :aria-label="d.name"
      :title="d.name"
      @click.stop="emit('select-device', d.id)"
    >
      <v-icon size="16">{{ deviceIcon[d.kind] }}</v-icon>
      <span v-if="!d.online" class="dot" />
    </button>
    </template>
  </div>
</template>

<style scoped>
.dollhouse { position: relative; width: 100%; height: 100%; overflow: hidden; }
.canvas-host { position: absolute; inset: 0; }
.canvas-host :deep(canvas) { display: block; cursor: grab; }
.canvas-host :deep(canvas:active) { cursor: grabbing; }
.fallback { position: absolute; inset: 0; display: grid; place-content: center; gap: 8px; text-align: center; padding: 24px; }
.hover-chip { position: absolute; left: 16px; top: 16px; padding: 6px 14px; font-weight: 600; font-size: 14px; border-radius: 999px; pointer-events: none; }
.marker {
  position: absolute; left: 0; top: 0; width: 34px; height: 34px; border-radius: 50%;
  display: grid; place-items: center; color: var(--text); cursor: pointer; opacity: 0;
  background: rgba(36, 32, 68, 0.78); border: 1px solid rgba(var(--brand2-rgb), 0.45);
  backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
  box-shadow: 0 6px 16px -6px rgba(0, 0, 0, 0.6);
  transition: opacity 0.2s, box-shadow 0.2s, background 0.2s, width 0.2s, height 0.2s;
  will-change: transform;
}
.marker.active { background: rgba(var(--brand-rgb), 0.92); border-color: var(--brand-2); box-shadow: 0 0 14px rgba(var(--brand2-rgb), 0.8); }
.marker.cam { border-color: rgba(141, 216, 232, 0.7); }
.marker.offline { background: rgba(60, 40, 60, 0.9); color: rgba(var(--text-rgb), 0.6); }
.marker.selected { width: 42px; height: 42px; background: #8dd8e8; color: #141416; animation: pulse-glow 1.6s infinite; }
.marker:hover { box-shadow: 0 0 0 3px rgba(141, 216, 232, 0.45); }
.dot { position: absolute; right: -1px; top: -1px; width: 10px; height: 10px; border-radius: 50%; background: #ff7a8a; border: 2px solid #141416; }
@media (max-width: 599px) { .marker { width: 30px; height: 30px; } .marker :deep(.v-icon) { font-size: 14px !important; } .marker.selected { width: 40px; height: 40px; } }
</style>
