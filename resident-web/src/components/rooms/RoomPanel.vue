<script setup lang="ts">
import { computed } from 'vue';
import { useHouseStore } from '@/stores/house';
import DeviceRow from '@/components/devices/DeviceRow.vue';
import DeviceDetail from '@/components/devices/DeviceDetail.vue';
import { roomIcon, watts } from '@/utils/format';

// แผงขวา (จอใหญ่) / แผ่นล่าง (มือถือ): ภาพรวมบ้าน → ห้อง → อุปกรณ์
const house = useHouseStore();
const dash = computed(() => house.dashboard);
const room = computed(() => house.selectedRoom);
const device = computed(() => house.selectedDevice);
const roomDevices = computed(() => (room.value ? house.devicesOf(room.value.id) : []));
const homeCount = computed(() => dash.value?.members.filter((m) => m.presence === 'home').length ?? 0);
const modeLabel: Record<string, string> = { home: 'อยู่บ้าน', away: 'ไม่อยู่บ้าน', off: 'ปิดแจ้งเตือน' };
const floorsList = computed(() => house.floors.map((f) => ({ f, rooms: house.rooms.filter((r) => r.floor === f) })));
</script>

<template>
  <div class="panel">
    <transition name="fade-up" mode="out-in">
      <!-- อุปกรณ์ -->
      <DeviceDetail v-if="device" :key="device.id" :device="device" @back="house.selectedDeviceId = ''" />

      <!-- ห้อง -->
      <div v-else-if="room" :key="room.id">
        <div class="head">
          <v-btn icon="mdi-arrow-left" variant="text" size="small" aria-label="กลับภาพรวม" @click="house.clearSelection()" />
          <div class="ricon"><v-icon size="26">{{ roomIcon[room.kind] }}</v-icon></div>
          <div class="min-w-0">
            <div class="title">{{ room.name }}</div>
            <div class="muted text-body-2">ชั้น {{ room.floor }} · {{ room.w.toFixed(1) }}×{{ room.d.toFixed(1)}} ม.</div>
          </div>
        </div>
        <div class="tiles">
          <div class="tile">
            <v-icon color="accent">mdi-thermometer</v-icon>
            <div><b>{{ room.temperature !== null ? `${room.temperature}°C` : '—' }}</b><div class="muted cap">{{ room.humidity !== null ? `ชื้น ${room.humidity}%` : 'ไม่มีเซนเซอร์' }}</div></div>
          </div>
          <div class="tile">
            <v-icon color="warning">mdi-lightning-bolt-outline</v-icon>
            <div><b>{{ watts(room.watts) }}</b><div class="muted cap">ใช้ไฟตอนนี้ (ประมาณ)</div></div>
          </div>
          <div class="tile">
            <v-icon color="secondary">mdi-devices</v-icon>
            <div><b>{{ room.active }}/{{ room.devices }}</b><div class="muted cap">อุปกรณ์ทำงาน</div></div>
          </div>
          <div class="tile">
            <v-icon :color="room.offline ? 'error' : 'success'">{{ room.offline ? 'mdi-wifi-off' : 'mdi-check-circle-outline' }}</v-icon>
            <div><b>{{ room.offline ? `ออฟไลน์ ${room.offline}` : 'ปกติ' }}</b><div class="muted cap">สถานะห้อง</div></div>
          </div>
        </div>
        <div class="section-title">อุปกรณ์ในห้อง</div>
        <div v-if="!roomDevices.length" class="muted empty">ยังไม่มีอุปกรณ์ในห้องนี้</div>
        <DeviceRow v-for="d in roomDevices" :key="d.id" :device="d" @click="house.selectDevice(d.id)" />
      </div>

      <!-- ภาพรวมบ้าน -->
      <div v-else-if="dash" key="overview">
        <div class="head">
          <div class="ricon"><v-icon size="26">mdi-home-variant-outline</v-icon></div>
          <div class="min-w-0">
            <div class="title">บ้าน {{ dash.house.unit_no }}</div>
            <div class="muted text-body-2 ellipsis">{{ dash.house.project }}{{ dash.house.house_no ? ` · ${dash.house.house_no}` : '' }}</div>
          </div>
          <v-chip size="small" class="ml-auto" color="secondary" variant="tonal">{{ modeLabel[dash.house.security_mode] || dash.house.security_mode }}</v-chip>
        </div>
        <div class="tiles">
          <div class="tile"><v-icon color="secondary">mdi-lightbulb-on-outline</v-icon><div><b>{{ dash.stats.devicesActive }}/{{ dash.stats.devices }}</b><div class="muted cap">อุปกรณ์ทำงาน</div></div></div>
          <div class="tile"><v-icon color="warning">mdi-lightning-bolt-outline</v-icon><div><b>{{ watts(dash.stats.watts) }}</b><div class="muted cap">ใช้ไฟ (ประมาณ)</div></div></div>
          <div class="tile"><v-icon color="accent">mdi-cctv</v-icon><div><b>{{ dash.stats.camerasOnline }}/{{ dash.stats.cameras }}</b><div class="muted cap">กล้องออนไลน์</div></div></div>
          <div class="tile"><v-icon color="success">mdi-account-group-outline</v-icon><div><b>{{ homeCount }}/{{ dash.members.length }}</b><div class="muted cap">อยู่บ้าน</div></div></div>
        </div>
        <div v-if="dash.stats.simulated" class="note">
          <v-icon size="18">mdi-flask-outline</v-icon>
          <span>ไฟ แอร์ ม่าน ปลั๊ก และเซนเซอร์ในบ้านนี้เป็น<b>อุปกรณ์ทดลอง</b> ยังไม่ได้ต่อกับของจริง · กล้องเป็นข้อมูลจริงจากระบบ</span>
        </div>
        <template v-for="fl in floorsList" :key="fl.f">
          <div class="section-title">ชั้น {{ fl.f }}</div>
          <button v-for="r in fl.rooms" :key="r.id" class="room-row" @click="house.selectRoom(r.id)">
            <span class="ricon sm"><v-icon size="20">{{ roomIcon[r.kind] }}</v-icon></span>
            <span class="grow">
              <span class="d-block font-weight-medium">{{ r.name }}</span>
              <span class="muted cap">{{ r.devices }} อุปกรณ์ · เปิด {{ r.active }}{{ r.temperature !== null ? ` · ${r.temperature}°C` : '' }}</span>
            </span>
            <span v-if="r.lights_on" class="glow-dot" title="มีไฟเปิดอยู่" />
            <v-icon class="muted">mdi-chevron-right</v-icon>
          </button>
        </template>
      </div>
    </transition>
  </div>
</template>

<style scoped>
.panel { padding: 18px; }
.head { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
.title { font-size: 20px; font-weight: 700; line-height: 1.25; }
.ricon { width: 48px; height: 48px; flex: none; border-radius: 15px; display: grid; place-items: center; background: linear-gradient(135deg, rgba(var(--brand2-rgb), 0.9), rgba(var(--brand-rgb), 0.9)); color: #141416; }
.ricon.sm { width: 40px; height: 40px; border-radius: 12px; }
.tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.tile { display: flex; align-items: center; gap: 10px; padding: 12px; border-radius: 16px; background: rgba(var(--brand-rgb), 0.14); border: 1px solid rgba(var(--brand2-rgb), 0.14); }
.tile b { font-size: 17px; }
.cap { font-size: 12px; }
.section-title { margin: 18px 2px 8px; font-weight: 700; color: var(--secondary); font-size: 14px; }
.empty { padding: 14px; text-align: center; }
.note { display: flex; gap: 8px; align-items: flex-start; margin-top: 12px; padding: 10px 12px; border-radius: 14px; font-size: 13px; background: rgba(255, 179, 107, 0.12); color: var(--warn-text); border: 1px dashed rgba(255, 179, 107, 0.5); }
.room-row { width: 100%; display: flex; align-items: center; gap: 12px; padding: 10px; border-radius: 16px; background: transparent; border: 0; color: var(--text); text-align: left; font: inherit; cursor: pointer; transition: background 0.2s; min-height: 60px; }
.room-row:hover { background: rgba(var(--brand-rgb), 0.18); }
.grow { flex: 1; min-width: 0; }
.glow-dot { width: 9px; height: 9px; border-radius: 50%; background: #ffb36b; box-shadow: 0 0 10px #ffb36b; }
.min-w-0 { min-width: 0; }
.ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
