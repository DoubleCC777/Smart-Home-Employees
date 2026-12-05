<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useDisplay } from 'vuetify';
import DollhouseScene from '@/components/dollhouse/DollhouseScene.vue';
import RoomPanel from '@/components/rooms/RoomPanel.vue';
import { useHouseStore } from '@/stores/house';
import { initialOf, roomIcon } from '@/utils/format';

const house = useHouseStore();
const { mdAndUp } = useDisplay();
const scene = ref<InstanceType<typeof DollhouseScene>>();
const dash = computed(() => house.dashboard);

// มือถือ: แผงห้อง/อุปกรณ์เป็นแผ่นเลื่อนขึ้นจากด้านล่าง
const sheet = computed({
  get: () => !mdAndUp.value && (!!house.selectedRoomId || !!house.selectedDeviceId),
  set: (v: boolean) => { if (!v) house.clearSelection(); },
});

const floorOptions = computed(() => {
  const fl = house.floors;
  if (fl.length <= 1) return [];
  return fl.map((f, i) => ({ value: i === fl.length - 1 ? 'all' as const : f, label: i === fl.length - 1 ? `ชั้น ${f}` : `ชั้น ${f}` }));
});
const presenceLabel: Record<string, string> = { home: 'อยู่บ้าน', away: 'ไม่อยู่บ้าน' };

// เลือกห้องชั้นล่างขณะดูทั้งหลัง → ยกชั้นบนออกให้อัตโนมัติ
watch(() => house.selectedRoomId, (id) => {
  const r = house.rooms.find((x) => x.id === id);
  if (!r) return;
  const top = Math.max(...house.floors);
  const showing = house.floor === 'all' ? top : house.floor;
  if (r.floor !== showing) house.floor = r.floor === top ? 'all' : r.floor;
});

function onSelectRoom(id: string | null) {
  if (id) house.selectRoom(id); else if (mdAndUp.value) house.clearSelection();
}
</script>

<template>
  <div class="home" :class="{ desk: mdAndUp }">
    <section class="stage glass">
      <div v-if="house.loading && !dash" class="center"><v-progress-circular indeterminate color="secondary" size="48" /><div class="muted mt-3">กำลังโหลดบ้านของคุณ…</div></div>
      <div v-else-if="house.error && !dash" class="center">
        <v-icon size="44" color="warning">mdi-alert-circle-outline</v-icon>
        <div class="mt-2 text-center px-6">{{ house.error }}</div>
        <v-btn class="mt-4" color="primary" @click="house.loadDashboard()">ลองใหม่</v-btn>
      </div>
      <div v-else-if="!house.currentId && !house.loading" class="center muted">ยังไม่มีบ้านที่คุณเป็นสมาชิก</div>

      <template v-if="dash">
        <DollhouseScene
          ref="scene"
          :rooms="dash.rooms"
          :devices="dash.devices"
          :footprint="dash.layout ? { ...dash.layout.footprint, floors: dash.layout.floors } : dash.footprint"
          :furniture="dash.layout?.furniture ?? null"
          :floor="house.floor"
          :roof="house.roofVisible"
          :selected-room-id="house.selectedRoomId"
          :selected-device-id="house.selectedDeviceId"
          @select-room="onSelectRoom"
          @select-device="house.selectDevice"
        />

        <!-- เลือกชั้น / หลังคา -->
        <div class="top-right">
          <div v-if="floorOptions.length" class="seg glass glass-strong" role="group" aria-label="เลือกชั้น">
            <button v-for="o in floorOptions" :key="String(o.value)" :class="{ on: house.floor === o.value }" @click="house.floor = o.value">{{ o.label }}</button>
          </div>
          <button class="ctl glass glass-strong" :class="{ on: house.roofVisible }" :title="house.roofVisible ? 'ซ่อนหลังคา' : 'แสดงหลังคา'" @click="house.roofVisible = !house.roofVisible; house.floor = 'all'">
            <v-icon>{{ house.roofVisible ? 'mdi-home-roof' : 'mdi-home-outline' }}</v-icon>
          </button>
        </div>

        <!-- ซูม / มุมมองเริ่มต้น -->
        <div class="zoom glass glass-strong">
          <button aria-label="ซูมเข้า" @click="scene?.zoomIn()"><v-icon>mdi-plus</v-icon></button>
          <button aria-label="ซูมออก" @click="scene?.zoomOut()"><v-icon>mdi-minus</v-icon></button>
          <button aria-label="มุมมองเริ่มต้น" @click="house.clearSelection(); scene?.resetView()"><v-icon>mdi-crosshairs-gps</v-icon></button>
          <router-link v-if="house.current?.role === 'owner'" to="/layout" class="zl" aria-label="จัดบ้านของฉัน" title="จัดบ้านของฉัน"><v-icon>mdi-home-edit-outline</v-icon></router-link>
        </div>

        <div v-if="dash.stats.simulated" class="sim-badge"><v-icon size="14">mdi-flask-outline</v-icon> อุปกรณ์ทดลอง</div>

        <!-- สมาชิกในบ้าน -->
        <div class="members">
          <div v-for="m in dash.members" :key="m.id" class="member glass glass-strong">
            <span class="mav" :class="{ home: m.presence === 'home' }">{{ initialOf(m.name) }}</span>
            <span class="d-flex flex-column min-w-0">
              <span class="mname">{{ m.name.replace(/^คุณ/, '') }}</span>
              <span class="mstate" :class="{ home: m.presence === 'home' }">{{ presenceLabel[m.presence] || 'ไม่ทราบ' }}</span>
            </span>
          </div>
        </div>
        <div class="hint muted">ลากเพื่อหมุน · ถ่างนิ้ว/ล้อเมาส์เพื่อซูม · แตะห้องเพื่อดูรายละเอียด</div>
      </template>
    </section>

    <!-- จอใหญ่: แผงขวา -->
    <aside v-if="mdAndUp" class="side glass">
      <RoomPanel v-if="dash" />
    </aside>

    <!-- มือถือ: รายการห้องใต้บ้าน 3D -->
    <template v-else-if="dash">
      <div class="quick">
        <div class="q glass"><v-icon color="secondary">mdi-lightbulb-on-outline</v-icon><b>{{ dash.stats.devicesActive }}/{{ dash.stats.devices }}</b><span class="muted">เปิดอยู่</span></div>
        <div class="q glass"><v-icon color="accent">mdi-cctv</v-icon><b>{{ dash.stats.camerasOnline }}/{{ dash.stats.cameras }}</b><span class="muted">กล้อง</span></div>
        <div class="q glass"><v-icon color="warning">mdi-bell-outline</v-icon><b>{{ dash.stats.unread }}</b><span class="muted">แจ้งเตือน</span></div>
      </div>
      <div class="section-title">ห้องในบ้าน</div>
      <div class="room-chips">
        <button v-for="r in dash.rooms" :key="r.id" class="rchip glass" @click="house.selectRoom(r.id)">
          <span class="rci"><v-icon size="22">{{ roomIcon[r.kind] }}</v-icon></span>
          <span class="rname">{{ r.name }}</span>
          <span class="muted rmeta">ชั้น {{ r.floor }} · {{ r.devices }} อุปกรณ์</span>
          <span v-if="r.lights_on" class="lit" />
        </button>
      </div>
      <v-bottom-sheet v-model="sheet" scrollable max-height="82vh">
        <div class="sheet glass glass-strong">
          <div class="grab" />
          <RoomPanel />
        </div>
      </v-bottom-sheet>
    </template>
  </div>
</template>

<style scoped>
.home { display: flex; flex-direction: column; gap: 14px; }
.home.desk { display: grid; grid-template-columns: minmax(0, 1fr) 380px; height: calc(100dvh - 104px); min-height: 560px; }
.stage { position: relative; height: 58dvh; min-height: 360px; overflow: hidden; border-radius: 28px; }
.desk .stage { height: 100%; }
.side { overflow-y: auto; border-radius: 28px; }
.center { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.top-right { position: absolute; right: 14px; top: 14px; display: flex; gap: 8px; align-items: center; }
.seg { display: flex; padding: 4px; border-radius: 999px !important; }
.seg button { padding: 0 14px; height: 38px; border-radius: 999px; border: 0; background: transparent; color: var(--text); font: inherit; cursor: pointer; font-size: 14px; }
.seg button.on { background: linear-gradient(135deg, var(--brand-2), var(--brand)); color: #141416; font-weight: 700; }
.ctl { width: 46px; height: 46px; border-radius: 50% !important; display: grid; place-items: center; color: var(--text); cursor: pointer; }
.ctl.on { background: rgba(141, 216, 232, 0.35); }
.zoom { position: absolute; right: 14px; bottom: 14px; display: flex; flex-direction: column; padding: 4px; border-radius: 18px !important; }
.zoom button { width: 42px; height: 42px; border: 0; background: transparent; color: var(--text); border-radius: 14px; cursor: pointer; }
.zoom button:hover, .zl:hover { background: rgba(var(--brand-rgb), 0.35); }
.zl { width: 42px; height: 42px; display: grid; place-items: center; color: var(--text); border-radius: 14px; }
.sim-badge { position: absolute; left: 14px; top: 14px; padding: 4px 10px; border-radius: 999px; font-size: 12px; background: rgba(255, 179, 107, 0.16); color: var(--warn-text); border: 1px dashed rgba(255, 179, 107, 0.5); pointer-events: none; }
.members { position: absolute; left: 14px; bottom: 14px; right: 74px; display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; }
.member { display: flex; align-items: center; gap: 8px; padding: 6px 12px 6px 6px; border-radius: 999px !important; flex: none; }
.mav { width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; font-weight: 700; background: rgba(var(--brand-rgb), 0.5); position: relative; }
.mav.home::after { content: ''; position: absolute; right: -1px; bottom: -1px; width: 11px; height: 11px; border-radius: 50%; background: #7fe0b0; border: 2px solid #221f3d; }
.mname { font-size: 13px; font-weight: 600; white-space: nowrap; }
.mstate { font-size: 11px; color: rgba(var(--text-rgb), 0.55); }
.mstate.home { color: var(--info-text); }
.hint { position: absolute; left: 50%; top: 14px; transform: translateX(-50%); font-size: 12px; pointer-events: none; white-space: nowrap; }
.quick { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.q { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 12px 6px; border-radius: 20px !important; font-size: 12px; }
.q b { font-size: 18px; }
.section-title { margin: 4px 2px -4px; font-weight: 700; color: var(--secondary); }
.room-chips { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
.rchip { position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 14px; border-radius: 20px !important; color: var(--text); font: inherit; text-align: left; cursor: pointer; min-height: 104px; }
.rci { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; background: rgba(var(--brand-rgb), 0.45); }
.rname { font-weight: 600; }
.rmeta { font-size: 12px; }
.lit { position: absolute; top: 14px; right: 14px; width: 9px; height: 9px; border-radius: 50%; background: #ffb36b; box-shadow: 0 0 10px #ffb36b; }
.sheet { border-radius: 28px 28px 0 0 !important; padding-bottom: var(--safe-bottom); overflow-y: auto; }
.grab { width: 44px; height: 5px; border-radius: 3px; background: rgba(var(--text-rgb), 0.3); margin: 10px auto 0; }
.min-w-0 { min-width: 0; }
@media (max-width: 959px) { .hint { display: none; } }
</style>
