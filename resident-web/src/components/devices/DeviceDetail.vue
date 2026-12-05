<script setup lang="ts">
import { computed, ref } from 'vue';
import { integrationsApi } from '@/services/features.service';
import { INTEGRATION_LABEL } from '@/utils/deviceTypes';
import type { Device } from '@/types';
import { useHouseStore } from '@/stores/house';
import { mediaUrl } from '@/services/api';
import { deviceIcon, deviceKindLabel, deviceStateText, timeAgo } from '@/utils/format';
import DeviceControls from './DeviceControls.vue';

// รายละเอียดอุปกรณ์ + สั่งงาน (ทุกชนิด) — สถานะที่แสดงคือค่าที่หลังบ้านยืนยันแล้ว · เจ้าของบ้านเปลี่ยนชื่อ/ย้ายห้อง/นำออกได้
const props = defineProps<{ device: Device }>();
const emit = defineEmits<{ back: [] }>();
const house = useHouseStore();
const room = computed(() => house.rooms.find((r) => r.id === props.device.room_id));
const camera = computed(() => house.dashboard?.cameras.find((c) => c.id === props.device.camera_id) || null);
const isOwner = computed(() => house.current?.role === 'owner');
const roomItems = computed(() => [{ value: null as string | null, title: 'ยังไม่ระบุห้อง' }, ...house.rooms.map((r) => ({ value: r.id as string | null, title: r.name }))]);
const editDlg = ref(false);
const delDlg = ref(false);
const editName = ref('');
const editRoom = ref<string | null>(null);
const editErr = ref('');
const saving = ref(false);
function openEdit() { editName.value = props.device.name; editRoom.value = props.device.room_id; editErr.value = ''; editDlg.value = true; }
async function saveEdit() {
  saving.value = true; editErr.value = '';
  try { await integrationsApi.updateDevice(props.device.id, { name: editName.value, room_id: editRoom.value }); editDlg.value = false; await house.loadDashboard(); }
  catch (e) { editErr.value = (e as Error).message; } finally { saving.value = false; }
}
async function doDelete() {
  saving.value = true; editErr.value = '';
  try { await integrationsApi.removeDevice(props.device.id); delDlg.value = false; emit('back'); await house.loadDashboard(); }
  catch (e) { editErr.value = (e as Error).message; } finally { saving.value = false; }
}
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
      <v-menu v-if="isOwner && !device.camera_id" location="bottom end">
        <template #activator="{ props: p }"><v-btn v-bind="p" icon="mdi-dots-vertical" variant="text" size="small" class="ml-auto" aria-label="จัดการอุปกรณ์" /></template>
        <v-list class="glass glass-strong" rounded="xl" density="comfortable">
          <v-list-item prepend-icon="mdi-pencil-outline" title="เปลี่ยนชื่อ / ย้ายห้อง" @click="openEdit" />
          <v-list-item prepend-icon="mdi-delete-outline" title="นำออกจากบ้าน" class="text-error" @click="delDlg = true" />
        </v-list>
      </v-menu>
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
      <DeviceControls :device="device" />
      <div class="src muted text-caption"><v-icon size="14">mdi-connection</v-icon> {{ INTEGRATION_LABEL[device.integration] || device.integration }}</div>
    </template>

    <v-dialog v-model="editDlg" max-width="420">
      <div class="glass glass-strong pa-5">
        <div class="dh">แก้ไขอุปกรณ์</div>
        <v-text-field v-model="editName" label="ชื่อ" maxlength="60" />
        <v-select v-model="editRoom" :items="roomItems" label="ห้อง" />
        <div v-if="editErr" class="err">{{ editErr }}</div>
        <div class="d-flex justify-end ga-2 mt-2"><v-btn variant="text" @click="editDlg = false">ยกเลิก</v-btn><v-btn color="primary" :loading="saving" :disabled="!editName.trim()" @click="saveEdit">บันทึก</v-btn></div>
      </div>
    </v-dialog>
    <v-dialog v-model="delDlg" max-width="400">
      <div class="glass glass-strong pa-5">
        <div class="dh">นำ {{ device.name }} ออกจากบ้าน?</div>
        <p class="muted">อุปกรณ์จริงไม่ได้รับผลกระทบ · เพิ่มกลับได้จากหน้าเชื่อมต่ออุปกรณ์</p>
        <div v-if="editErr" class="err">{{ editErr }}</div>
        <div class="d-flex justify-end ga-2"><v-btn variant="text" @click="delDlg = false">ยกเลิก</v-btn><v-btn color="error" :loading="saving" @click="doDelete">นำออก</v-btn></div>
      </div>
    </v-dialog>
  </div>
</template>

<style scoped>
.head { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
.title { font-size: 20px; font-weight: 700; line-height: 1.25; }
.big-ic { width: 52px; height: 52px; flex: none; border-radius: 16px; display: grid; place-items: center; background: rgba(var(--brand-rgb), 0.3); }
.big-ic.on { background: linear-gradient(135deg, var(--brand-2), var(--brand)); color: #141416; box-shadow: 0 0 20px rgba(var(--brand2-rgb), 0.6); }
.status { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px; background: rgba(127, 224, 176, 0.14); color: var(--ok-text); font-size: 13px; }
.status.off { background: rgba(255, 122, 138, 0.14); color: var(--bad-text); }
.big-state { font-size: 28px; font-weight: 700; margin: 16px 0 8px; }
.note { display: flex; gap: 8px; margin-top: 14px; padding: 10px 12px; border-radius: 14px; font-size: 13px; background: rgba(141, 216, 232, 0.1); color: var(--info-text); }
.snap { margin-top: 14px; border-radius: 16px; overflow: hidden; aspect-ratio: 16 / 10; background: #0c0c0e; display: grid; place-items: center; }
.snap img { width: 100%; height: 100%; object-fit: cover; }
.no-snap { display: flex; gap: 6px; align-items: center; }
.min-w-0 { min-width: 0; }
.src { display: flex; align-items: center; gap: 4px; margin-top: 10px; }
.dh { font-size: 18px; font-weight: 700; margin-bottom: 12px; }
.err { color: var(--bad-text); margin: 4px 0; }
</style>
