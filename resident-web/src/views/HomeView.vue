<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useDisplay } from 'vuetify';
import DollhouseScene from '@/components/dollhouse/DollhouseScene.vue';
import RoomPanel from '@/components/rooms/RoomPanel.vue';
import { useHouseStore } from '@/stores/house';
import { initialOf, roomIcon } from '@/utils/format';
import { useAvatarStore } from '@/stores/avatar';
import { useDevicesStore } from '@/stores/devices';
import { api } from '@/services/features.service';
import { parseCommand } from '@/utils/avatarCommand';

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
  if (id) { house.selectRoom(id); if (avatar.on) scene.value?.walkToRoom(id); } else if (mdAndUp.value) house.clearSelection();
}

// ---------- ตัวละครในบ้าน + สั่งด้วยข้อความ ("ไปห้องครัว", "เปิดไฟห้องนอน", "เข้านอน")
const avatar = useAvatarStore();
const devStore = useDevicesStore();
const cmd = ref('');
const cmdBusy = ref(false);
const say = ref('');
let sayT: number | undefined;
const speak = (t: string) => { say.value = t; clearTimeout(sayT); sayT = window.setTimeout(() => (say.value = ''), 3800); };
const canControl = computed(() => house.current?.role !== 'guest');
const sceneList = ref<{ key: string; name: string }[]>([]);
watch(() => house.currentId, async (id) => { if (!id) return; try { sceneList.value = (await api.scenes(id)).map((x) => ({ key: x.key, name: x.name })); } catch { sceneList.value = []; } }, { immediate: true });
async function runCmd() {
  const d = dash.value; if (!d || !cmd.value.trim()) return;
  const c = parseCommand(cmd.value, d.rooms, d.devices, sceneList.value);
  cmd.value = '';
  if (c.type === 'unknown') { speak('ยังไม่เข้าใจ ลองพิมพ์ เช่น "ไปห้องครัว" หรือ "เปิดไฟห้องนอน"'); return; }
  if (c.type === 'walk') { house.selectRoom(c.room.id); speak(`กำลังไป${c.room.name}`); scene.value?.walkToRoom(c.room.id); return; }
  if (!canControl.value) { speak('ผู้เข้าชั่วคราวสั่งงานอุปกรณ์ไม่ได้'); return; }
  if (c.type === 'scene') {
    speak(`เริ่มฉาก "${c.name}"`); scene.value?.avatarInteract();
    try { await api.runScene(house.currentId, c.key); } catch (e) { speak((e as Error).message); }
    return;
  }
  if (!c.devices.length) { speak(`ไม่พบอุปกรณ์ที่สั่งได้${c.room ? `ใน${c.room.name}` : ''}`); return; }
  const go = async () => {
    cmdBusy.value = true;
    try { await Promise.all(c.devices.map((dv) => devStore.control(dv, c.patch).catch(() => null))); speak(`ส่งคำสั่ง "${c.text}" แล้ว (${c.devices.length} อุปกรณ์) — รออุปกรณ์ยืนยัน`); }
    finally { cmdBusy.value = false; }
  };
  if (c.room) { house.selectRoom(c.room.id); speak(`กำลังไป${c.room.name}…`); scene.value?.walkToRoom(c.room.id, true, go); } else { scene.value?.avatarInteract(); go(); }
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
          :avatar="avatar.on ? avatar.style : null"
          @select-room="onSelectRoom"
          @select-device="house.selectDevice"
        />

        <!-- สั่งตัวละครด้วยข้อความ -->
        <form v-if="avatar.on" class="cmd glass glass-strong" @submit.prevent="runCmd">
          <v-icon size="20" class="muted">mdi-account-voice</v-icon>
          <input v-model="cmd" :disabled="cmdBusy" maxlength="80" placeholder='บอกให้ทำ… เช่น "เปิดไฟห้องนอน"' aria-label="สั่งด้วยข้อความ" />
          <button type="submit" class="go" :disabled="!cmd.trim() || cmdBusy" aria-label="ส่งคำสั่ง"><v-icon size="18" color="white">mdi-arrow-up</v-icon></button>
        </form>
        <transition name="fade"><div v-if="say" class="say glass glass-strong">{{ say }}</div></transition>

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
.seg button.on { background: var(--grad); color: #fff; font-weight: 700; }
.ctl { width: 46px; height: 46px; border-radius: 50% !important; display: grid; place-items: center; color: var(--text); cursor: pointer; }
.ctl.on { background: var(--grad); color: #fff; }
.zoom { position: absolute; right: 14px; bottom: 14px; display: flex; flex-direction: column; padding: 4px; border-radius: 18px !important; }
.zoom button { width: 42px; height: 42px; border: 0; background: transparent; color: var(--text); border-radius: 14px; cursor: pointer; }
.zoom button:hover, .zl:hover { background: rgba(var(--text-rgb), 0.1); }
.zl { width: 42px; height: 42px; display: grid; place-items: center; color: var(--text); border-radius: 14px; }
.sim-badge { position: absolute; left: 14px; top: 14px; padding: 4px 10px; border-radius: 999px; font-size: 12px; background: rgba(255, 179, 107, 0.16); color: var(--warn-text); border: 1px dashed rgba(255, 179, 107, 0.5); pointer-events: none; }
.members { position: absolute; left: 14px; bottom: 14px; right: 74px; display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; }
.member { display: flex; align-items: center; gap: 8px; padding: 6px 12px 6px 6px; border-radius: 999px !important; flex: none; }
.mav { width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; font-weight: 700; background: var(--grad); color: #fff; position: relative; }
.mav.home::after { content: ''; position: absolute; right: -1px; bottom: -1px; width: 11px; height: 11px; border-radius: 50%; background: #7fe0b0; border: 2px solid var(--bg); }
.mname { font-size: 13px; font-weight: 600; white-space: nowrap; }
.mstate { font-size: 11px; color: rgba(var(--text-rgb), 0.55); }
.mstate.home { color: var(--info-text); }
.cmd { position: absolute; left: 50%; bottom: 74px; transform: translateX(-50%); width: min(440px, calc(100% - 100px)); display: flex; align-items: center; gap: 8px; padding: 6px 6px 6px 14px; border-radius: 999px !important; z-index: 3; }
.cmd input { flex: 1; min-width: 0; background: transparent; border: 0; outline: none; color: var(--text); font: inherit; font-size: 14px; }
.cmd input::placeholder { color: var(--muted); }
.cmd .go { width: 34px; height: 34px; border-radius: 50%; border: 0; display: grid; place-items: center; background: var(--grad); cursor: pointer; flex: none; }
.cmd .go:disabled { opacity: .45; cursor: default; }
.say { position: absolute; left: 50%; bottom: 124px; transform: translateX(-50%); max-width: calc(100% - 40px); padding: 8px 14px; border-radius: 16px !important; font-size: 13.5px; z-index: 3; text-align: center; }
.hint { position: absolute; left: 50%; top: 14px; transform: translateX(-50%); font-size: 12px; pointer-events: none; white-space: nowrap; }
.quick { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.q { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 12px 6px; border-radius: 20px !important; font-size: 12px; }
.q b { font-size: 18px; }
.section-title { margin: 4px 2px -4px; font-weight: 700; color: var(--secondary); }
.room-chips { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
.rchip { position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 14px; border-radius: 20px !important; color: var(--text); font: inherit; text-align: left; cursor: pointer; min-height: 104px; }
.rci { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; background: var(--grad); color: #fff; }
.rname { font-weight: 600; }
.rmeta { font-size: 12px; }
.lit { position: absolute; top: 14px; right: 14px; width: 9px; height: 9px; border-radius: 50%; background: #ffb36b; box-shadow: 0 0 10px #ffb36b; }
.sheet { border-radius: 28px 28px 0 0 !important; padding-bottom: var(--safe-bottom); overflow-y: auto; }
.grab { width: 44px; height: 5px; border-radius: 3px; background: rgba(var(--text-rgb), 0.3); margin: 10px auto 0; }
.min-w-0 { min-width: 0; }
@media (max-width: 959px) { .hint { display: none; } .cmd { left: 12px; right: 66px; width: auto; transform: none; bottom: 70px; } .say { bottom: 118px; } }
</style>
