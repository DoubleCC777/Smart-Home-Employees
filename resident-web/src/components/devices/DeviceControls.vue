<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Device, DevicePatch } from '@/types';
import { useDevicesStore } from '@/stores/devices';
import { useHouseStore } from '@/stores/house';
import { timeAgo } from '@/utils/format';

/**
 * แผงสั่งงานอุปกรณ์ (ไฟ แอร์ ม่าน ปลั๊ก)
 * ค่าที่แสดงคือสถานะที่หลังบ้านยืนยันแล้ว · ระหว่างรอผลแสดง "กำลังสั่ง…" · ผู้เข้าชั่วคราวดูได้อย่างเดียว
 */
const props = defineProps<{ device: Device }>();
const store = useDevicesStore();
const house = useHouseStore();
const s = computed(() => props.device.state as Record<string, any>); // eslint-disable-line @typescript-eslint/no-explicit-any
const pending = computed(() => store.pendingOf(props.device.id));
const last = computed(() => store.last[props.device.id]);
const canControl = computed(() => house.current?.role !== 'guest' && props.device.online);
const busy = computed(() => !!pending.value);

// ค่าชั่วคราวของแถบเลื่อน (ส่งคำสั่งเมื่อปล่อยนิ้ว) — กลับเป็นค่าจริงเมื่อหลังบ้านยืนยัน
const bright = ref(Number(s.value.brightness ?? 100));
const pos = ref(Number(s.value.position ?? 0));
watch(() => [s.value.brightness, s.value.position], () => { bright.value = Number(s.value.brightness ?? 100); pos.value = Number(s.value.position ?? 0); });

async function send(patch: DevicePatch) {
  if (!canControl.value) return;
  try { await store.control(props.device, patch); } catch { bright.value = Number(s.value.brightness ?? 100); pos.value = Number(s.value.position ?? 0); }
}
const COLORS = ['#ffd8a8', '#fff4e0', '#ffffff', '#a99be8', '#8dd8e8', '#ffb36b', '#ff8fa3', '#9be8b0'];
const MODES = [['cool', 'เย็น', 'mdi-snowflake'], ['dry', 'แห้ง', 'mdi-water-percent'], ['fan', 'พัดลม', 'mdi-fan'], ['auto', 'อัตโนมัติ', 'mdi-autorenew']];
const FANS = [['auto', 'อัตโนมัติ'], ['low', 'เบา'], ['mid', 'กลาง'], ['high', 'แรง']];
const statusText: Record<string, string> = { confirmed: 'สำเร็จ', failed: 'ไม่สำเร็จ', unconfirmed: 'อุปกรณ์ไม่ตอบ' };
</script>

<template>
  <div class="ctl" :class="{ locked: !canControl }">
    <!-- สถานะคำสั่ง -->
    <div v-if="pending" class="cmd pending"><v-progress-circular indeterminate size="16" width="2" /> กำลังสั่ง: {{ pending.text }} · รออุปกรณ์ยืนยัน</div>
    <div v-else-if="last" class="cmd" :class="last.status">
      <v-icon size="16">{{ last.status === 'confirmed' ? 'mdi-check-circle' : 'mdi-alert-circle' }}</v-icon>
      {{ statusText[last.status] }}: {{ last.text }} · {{ timeAgo(last.finished_at || last.created_at) }}
    </div>
    <div v-if="house.current?.role === 'guest'" class="cmd info"><v-icon size="16">mdi-eye-outline</v-icon> ผู้เข้าชั่วคราวดูสถานะได้อย่างเดียว</div>
    <div v-else-if="!device.online" class="cmd failed"><v-icon size="16">mdi-wifi-off</v-icon> อุปกรณ์ออฟไลน์ สั่งงานไม่ได้</div>

    <!-- ไฟ -->
    <template v-if="device.kind === 'light'">
      <div class="row-power">
        <span>ไฟ</span>
        <v-switch :model-value="!!s.on" :disabled="!canControl || busy" color="accent" inset hide-details aria-label="เปิดปิดไฟ" @update:model-value="send({ on: !!$event })" />
      </div>
      <div class="lbl">ความสว่าง <b>{{ bright }}%</b></div>
      <v-slider v-model="bright" :min="1" :max="100" :step="1" color="secondary" hide-details :disabled="!canControl || busy" aria-label="ความสว่าง"
        @end="send({ on: true, brightness: Math.round(bright) })" />
      <div class="lbl">สีไฟ</div>
      <div class="swatches">
        <button v-for="c in COLORS" :key="c" class="sw" :class="{ on: String(s.color || '').toLowerCase() === c }" :style="{ background: c }"
          :disabled="!canControl || busy" :aria-label="`สี ${c}`" @click="send({ on: true, color: c })" />
      </div>
    </template>

    <!-- แอร์ -->
    <template v-else-if="device.kind === 'ac'">
      <div class="row-power">
        <span>แอร์</span>
        <v-switch :model-value="!!s.on" :disabled="!canControl || busy" color="accent" inset hide-details aria-label="เปิดปิดแอร์" @update:model-value="send({ on: !!$event })" />
      </div>
      <div class="temp">
        <v-btn icon="mdi-minus" variant="tonal" :disabled="!canControl || busy || Number(s.temp) <= 16" aria-label="ลดอุณหภูมิ" @click="send({ on: true, temp: Number(s.temp || 25) - 1 })" />
        <div class="tval">{{ s.temp ?? '--' }}<small>°C</small></div>
        <v-btn icon="mdi-plus" variant="tonal" :disabled="!canControl || busy || Number(s.temp) >= 30" aria-label="เพิ่มอุณหภูมิ" @click="send({ on: true, temp: Number(s.temp || 25) + 1 })" />
      </div>
      <div class="lbl">โหมด</div>
      <div class="chips">
        <button v-for="[k, l, ic] in MODES" :key="k" class="chip" :class="{ on: s.mode === k }" :disabled="!canControl || busy" @click="send({ mode: k })">
          <v-icon size="16">{{ ic }}</v-icon>{{ l }}
        </button>
      </div>
      <div class="lbl">ความแรงลม</div>
      <div class="chips">
        <button v-for="[k, l] in FANS" :key="k" class="chip" :class="{ on: s.fan === k }" :disabled="!canControl || busy" @click="send({ fan: k })">{{ l }}</button>
      </div>
    </template>

    <!-- ม่าน -->
    <template v-else-if="device.kind === 'curtain'">
      <div class="lbl">ตำแหน่งม่าน <b>เปิด {{ pos }}%</b></div>
      <v-slider v-model="pos" :min="0" :max="100" :step="5" color="secondary" hide-details :disabled="!canControl || busy" aria-label="ตำแหน่งม่าน"
        @end="send({ position: Math.round(pos) })" />
      <div class="two">
        <v-btn variant="tonal" prepend-icon="mdi-curtains" :disabled="!canControl || busy" @click="send({ position: 100 })">เปิดสุด</v-btn>
        <v-btn variant="tonal" prepend-icon="mdi-curtains-closed" :disabled="!canControl || busy" @click="send({ position: 0 })">ปิดสุด</v-btn>
      </div>
    </template>

    <!-- ปลั๊ก -->
    <template v-else-if="device.kind === 'plug'">
      <div class="row-power">
        <span>ปลั๊ก · {{ s.on ? s.power_w ?? 0 : 0 }} W</span>
        <v-switch :model-value="!!s.on" :disabled="!canControl || busy" color="accent" inset hide-details aria-label="เปิดปิดปลั๊ก" @update:model-value="send({ on: !!$event })" />
      </div>
    </template>

    <div v-if="device.simulated" class="note"><v-icon size="16">mdi-flask-outline</v-icon> อุปกรณ์ทดลอง — ระบบตอบรับแทนอุปกรณ์จริง</div>
  </div>
</template>

<style scoped>
.ctl { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; padding: 14px; border-radius: 16px; background: rgba(var(--brand-rgb), 0.14); }
.row-power { display: flex; align-items: center; justify-content: space-between; font-weight: 600; font-size: 16px; min-height: 48px; }
.lbl { font-size: 14px; color: rgba(var(--text-rgb), 0.75); margin-top: 4px; }
.swatches { display: flex; flex-wrap: wrap; gap: 10px; }
.sw { width: 34px; height: 34px; border-radius: 50%; border: 2px solid rgba(var(--text-rgb), 0.25); cursor: pointer; }
.sw.on { border-color: #fff; box-shadow: 0 0 0 3px rgba(141, 216, 232, 0.6); }
.sw:disabled { opacity: 0.4; cursor: default; }
.temp { display: flex; align-items: center; justify-content: center; gap: 18px; margin: 6px 0; }
.tval { font-size: 44px; font-weight: 700; min-width: 110px; text-align: center; }
.tval small { font-size: 18px; color: rgba(var(--text-rgb), 0.7); }
.chips { display: flex; flex-wrap: wrap; gap: 8px; }
.chip { display: inline-flex; align-items: center; gap: 4px; min-height: 40px; padding: 0 14px; border-radius: 999px; border: 1px solid rgba(var(--brand2-rgb), 0.35); background: transparent; color: var(--text); font: inherit; font-size: 14px; cursor: pointer; }
.chip.on { background: linear-gradient(135deg, var(--brand-2), var(--brand)); color: #17152e; border-color: transparent; font-weight: 600; }
.chip:disabled { opacity: 0.45; cursor: default; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 4px; }
.cmd { display: flex; align-items: center; gap: 6px; font-size: 13px; padding: 8px 10px; border-radius: 12px; background: rgba(141, 216, 232, 0.12); color: var(--info-text); }
.cmd.confirmed { background: rgba(127, 224, 176, 0.14); color: var(--ok-text); }
.cmd.failed { background: rgba(255, 122, 138, 0.14); color: var(--bad-text); }
.cmd.unconfirmed { background: rgba(255, 179, 107, 0.14); color: var(--warn-text); }
.note { display: flex; gap: 6px; align-items: center; font-size: 12px; color: var(--warn-text); }
</style>
