<script setup lang="ts">
import { computed } from 'vue';
import type { Device } from '@/types';
import { useHouseStore } from '@/stores/house';
import { mediaUrl } from '@/services/api';
import { deviceIcon, deviceKindLabel, deviceStateText, timeAgo } from '@/utils/format';
import DeviceControls from './DeviceControls.vue';

// รายละเอียดอุปกรณ์ + สั่งงาน (ไฟ แอร์ ม่าน ปลั๊ก) — สถานะที่แสดงคือค่าที่หลังบ้านยืนยันแล้ว
const props = defineProps<{ device: Device }>();
defineEmits<{ back: [] }>();
const house = useHouseStore();
const room = computed(() => house.rooms.find((r) => r.id === props.device.room_id));
const camera = computed(() => house.dashboard?.cameras.find((c) => c.id === props.device.camera_id) || null);
const s = computed(() => props.device.state);
const acMode: Record<string, string> = { cool: 'เย็น', dry: 'ลดความชื้น', fan: 'พัดลม', auto: 'อัตโนมัติ' };
const fan: Record<string, string> = { auto: 'อัตโนมัติ', low: 'เบา', mid: 'กลาง', high: 'แรง' };
const controllable = computed(() => ['light', 'ac', 'curtain', 'plug'].includes(props.device.kind));
</script>

<template>
  <div>
    <div class="head">
      <v-btn icon="mdi-arrow-left" variant="text" size="small" aria-label="ย้อนกลับ" @click="$emit('back')" />
      <div class="big-ic" :class="{ on: device.active }"><v-icon size="28">{{ deviceIcon[device.kind] }}</v-icon></div>
      <div class="min-w-0">
        <div class="title">{{ device.name }}</div>
        <div class="muted text-body-2">{{ deviceKindLabel[device.kind] }}{{ room ? ` · ${room.name}` : '' }}</div>
      </div>
    </div>

    <div class="status" :class="{ off: !device.online }">
      <v-icon size="18">{{ device.online ? 'mdi-check-circle' : 'mdi-wifi-off' }}</v-icon>
      <span>{{ device.online ? 'ออนไลน์' : 'ออฟไลน์' }} · อัปเดต {{ timeAgo(device.reported_at) }}</span>
    </div>

    <!-- กล้อง -->
    <template v-if="device.kind === 'camera'">
      <div class="snap">
        <img v-if="camera?.snapshot" :src="mediaUrl(camera.snapshot.url)" alt="ภาพล่าสุดจากกล้อง" />
        <div v-else class="muted no-snap"><v-icon>mdi-image-off-outline</v-icon> ยังไม่มีภาพล่าสุด</div>
      </div>
      <div v-if="camera?.snapshot" class="muted text-caption mt-1">ภาพล่าสุด {{ timeAgo(camera.snapshot.at) }}</div>
      <v-btn block variant="tonal" color="accent" class="mt-3" to="/security">ดูกล้องและเหตุการณ์</v-btn>
    </template>

    <template v-else>
      <div class="big-state">{{ deviceStateText(device) }}</div>
      <DeviceControls v-if="controllable" :device="device" />
      <div v-else class="props">
        <template v-if="device.kind === 'light'">
          <div class="prop"><span class="muted">ความสว่าง</span><b>{{ s.brightness ?? 100 }}%</b></div>
          <div class="prop"><span class="muted">สี</span><b class="d-flex align-center ga-2"><span class="swatch" :style="{ background: String(s.color || '#FFD8A8') }" />{{ s.color || '-' }}</b></div>
        </template>
        <template v-else-if="device.kind === 'ac'">
          <div class="prop"><span class="muted">อุณหภูมิที่ตั้ง</span><b>{{ s.temp }}°C</b></div>
          <div class="prop"><span class="muted">โหมด</span><b>{{ acMode[String(s.mode)] || s.mode }}</b></div>
          <div class="prop"><span class="muted">ความแรงลม</span><b>{{ fan[String(s.fan)] || s.fan }}</b></div>
        </template>
        <template v-else-if="device.kind === 'curtain'">
          <div class="prop"><span class="muted">ตำแหน่งม่าน</span><b>เปิด {{ s.position ?? 0 }}%</b></div>
          <v-progress-linear :model-value="Number(s.position || 0)" color="secondary" rounded height="8" class="mt-1" />
        </template>
        <template v-else-if="device.kind === 'plug'">
          <div class="prop"><span class="muted">กำลังไฟ</span><b>{{ s.on ? s.power_w : 0 }} W</b></div>
        </template>
        <template v-else-if="device.kind === 'temperature'">
          <div class="prop"><span class="muted">อุณหภูมิ</span><b>{{ s.celsius }}°C</b></div>
          <div class="prop"><span class="muted">ความชื้น</span><b>{{ s.humidity }}%</b></div>
        </template>
        <template v-else-if="device.kind === 'motion'">
          <div class="prop"><span class="muted">สถานะ</span><b>{{ s.detected ? 'ตรวจพบ' : 'ไม่พบความเคลื่อนไหว' }}</b></div>
        </template>
      </div>
      <div v-if="device.simulated && !controllable" class="note"><v-icon size="18">mdi-flask-outline</v-icon><span>อุปกรณ์ทดลอง ยังไม่ได้ต่อกับของจริง</span></div>
    </template>
  </div>
</template>

<style scoped>
.head { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
.title { font-size: 20px; font-weight: 700; line-height: 1.25; }
.big-ic { width: 52px; height: 52px; flex: none; border-radius: 16px; display: grid; place-items: center; background: rgba(var(--brand-rgb), 0.3); }
.big-ic.on { background: linear-gradient(135deg, var(--brand-2), var(--brand)); color: #17152e; box-shadow: 0 0 20px rgba(var(--brand2-rgb), 0.6); }
.status { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px; background: rgba(127, 224, 176, 0.14); color: var(--ok-text); font-size: 13px; }
.status.off { background: rgba(255, 122, 138, 0.14); color: var(--bad-text); }
.big-state { font-size: 28px; font-weight: 700; margin: 16px 0 8px; }
.props { display: flex; flex-direction: column; gap: 10px; padding: 14px; border-radius: 16px; background: rgba(var(--brand-rgb), 0.14); }
.prop { display: flex; justify-content: space-between; align-items: center; }
.swatch { width: 16px; height: 16px; border-radius: 50%; border: 1px solid rgba(var(--text-rgb), 0.4); }
.note { display: flex; gap: 8px; margin-top: 14px; padding: 10px 12px; border-radius: 14px; font-size: 13px; background: rgba(141, 216, 232, 0.1); color: var(--info-text); }
.snap { margin-top: 14px; border-radius: 16px; overflow: hidden; aspect-ratio: 16 / 10; background: #0f0d22; display: grid; place-items: center; }
.snap img { width: 100%; height: 100%; object-fit: cover; }
.no-snap { display: flex; gap: 6px; align-items: center; }
.min-w-0 { min-width: 0; }
</style>
