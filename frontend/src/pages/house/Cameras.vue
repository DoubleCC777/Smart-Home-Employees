<script setup>
import { ref, inject, onMounted, computed } from 'vue';
import { get, post, put, del } from '../../api.js';
import { ago, dateTime, DEVICE } from '../../lib/format.js';
import { toast } from '../../lib/toast.js';
import Confirm from '../../components/Confirm.vue';

const { id, role } = inject('house');
const devices = ref([]); const sub = ref(null); const rules = ref(null);
const dlg = ref(false); const form = ref({}); const saving = ref(false); const removing = ref(null);
const canEdit = computed(() => role.value === 'owner');
// ควบคุมอุปกรณ์: เจ้าของบ้านและลูกบ้านเท่านั้น (ผู้เข้าชั่วคราวดูอย่างเดียว)
const canControl = computed(() => ['owner', 'member'].includes(role.value));
const controllables = computed(() => devices.value.filter((d) => ['light', 'switch', 'lock', 'siren'].includes(d.kind)));
const sending = ref(''); const confirmCmd = ref(null);
const NEEDS_CONFIRM = (d, action) => (d.kind === 'lock' && action === 'unlock') || (d.kind === 'siren' && action === 'on');
function isOn(d) { return d.kind === 'lock' ? d.state?.locked === true : d.state?.on === true; }
function toggleAction(d) { return d.kind === 'lock' ? (isOn(d) ? 'unlock' : 'lock') : (isOn(d) ? 'off' : 'on'); }
function tryCommand(d) { const action = toggleAction(d); if (NEEDS_CONFIRM(d, action)) confirmCmd.value = { d, action }; else sendCommand(d, action); }
async function sendCommand(d, action) {
  sending.value = d.id; confirmCmd.value = null;
  try {
    const r = await post(`/devices/${d.id}/command`, { action });
    if (r.status === 'pending') { toast.ok('ส่งคำสั่งแล้ว รออุปกรณ์ตอบรับ…'); for (let i = 0; i < 6; i++) { await new Promise((ok) => setTimeout(ok, 2000)); await load(); const cur = devices.value.find((x) => x.id === d.id); if (cur && JSON.stringify(cur.state) !== JSON.stringify(d.state)) break; } }
    else if (r.status === 'failed') toast.err(new Error(r.result || 'อุปกรณ์ทำงานไม่สำเร็จ'));
    else { toast.ok('สั่งงานสำเร็จ'); await load(); }
  } catch (e) { toast.err(e); } finally { sending.value = ''; }
}
const ACT_TH = { on: 'เปิด', off: 'ปิด', lock: 'ล็อก', unlock: 'ปลดล็อก' };
const cams = computed(() => devices.value.filter((d) => ['camera', 'doorbell'].includes(d.kind)).length);
async function load() {
  [devices.value, sub.value, rules.value] = await Promise.all([get(`/houses/${id}/devices`), get(`/houses/${id}/subscription`), get(`/houses/${id}/rules`)]);
  rules.value.active_from = String(rules.value.active_from).slice(0, 5); rules.value.active_to = String(rules.value.active_to).slice(0, 5);
}
function edit(d) { form.value = d ? { ...d } : { kind: 'camera', name: '', location: '', model: '', serial: '', ip: '', stream_url: '' }; dlg.value = true; }
async function save() {
  saving.value = true;
  try { form.value.id ? await put(`/devices/${form.value.id}`, form.value) : await post(`/houses/${id}/devices`, form.value); dlg.value = false; toast.ok('บันทึกอุปกรณ์แล้ว'); await load(); }
  catch (e) { toast.err(e); } finally { saving.value = false; }
}
async function remove() { try { await del(`/devices/${removing.value.id}`); removing.value = null; toast.ok('ลบอุปกรณ์แล้ว'); await load(); } catch (e) { toast.err(e); } }
async function saveRules() { try { rules.value = await put(`/houses/${id}/rules`, rules.value); toast.ok('บันทึกกฎตรวจจับแล้ว'); } catch (e) { toast.err(e); } }
const headers = [
  { title: 'อุปกรณ์', key: 'name' }, { title: 'ตำแหน่ง', key: 'location' }, { title: 'รุ่น / Serial', key: 'model' },
  { title: 'Firmware', key: 'firmware' }, { title: 'สถานะ', key: 'status' }, { title: 'ติดต่อล่าสุด', key: 'last_seen' }, { title: '', key: 'act', sortable: false, align: 'end' },
];
onMounted(load);
</script>

<template>
  <v-row>
    <v-col v-if="controllables.length" cols="12">
      <v-card class="pa-4">
        <div class="section-title px-1"><v-icon icon="mdi-remote" color="primary" />ควบคุมอุปกรณ์</div>
        <v-row dense>
          <v-col v-for="d in controllables" :key="d.id" cols="12" sm="6" md="4" lg="3">
            <v-card variant="tonal" :color="isOn(d) && d.kind !== 'lock' ? 'primary' : undefined" class="pa-3 d-flex align-center ga-3">
              <v-icon :icon="d.kind === 'lock' ? (isOn(d) ? 'mdi-lock' : 'mdi-lock-open-variant') : DEVICE[d.kind][1]" size="28" :color="d.kind === 'lock' ? (isOn(d) ? 'success' : 'warning') : undefined" />
              <div class="mr-auto" style="min-width:0"><div class="font-weight-bold text-truncate">{{ d.name }}</div><div class="text-caption" style="opacity:.7">{{ d.status !== 'online' ? 'ออฟไลน์' : d.kind === 'lock' ? (isOn(d) ? 'ล็อกอยู่' : 'ปลดล็อกอยู่') : (isOn(d) ? 'เปิดอยู่' : 'ปิดอยู่') }}</div></div>
              <v-btn v-if="d.kind === 'lock'" size="small" variant="elevated" :color="isOn(d) ? 'warning' : 'success'" :loading="sending === d.id" :disabled="!canControl || d.status !== 'online'" @click="tryCommand(d)">{{ isOn(d) ? 'ปลดล็อก' : 'ล็อก' }}</v-btn>
              <v-switch v-else :model-value="isOn(d)" color="primary" hide-details density="compact" :loading="sending === d.id" :disabled="!canControl || d.status !== 'online'" :aria-label="`สลับ ${d.name}`" @click.prevent="tryCommand(d)" />
            </v-card>
          </v-col>
        </v-row>
        <div v-if="!canControl" class="text-caption mt-2" style="opacity:.65">ผู้เข้าชั่วคราวดูสถานะได้อย่างเดียว</div>
      </v-card>
    </v-col>
    <v-col cols="12" lg="8">
      <v-card class="pa-4">
        <div class="section-title px-1"><v-icon icon="mdi-devices" color="primary" />อุปกรณ์ทั้งหมด ({{ devices.length }})<v-spacer />
          <span v-if="sub" class="text-caption mr-3" style="opacity:.7">กล้อง {{ cams }}/{{ sub.camera_limit }} ตามแพ็กเกจ {{ sub.package }}</span>
          <v-btn v-if="canEdit" color="primary" variant="tonal" prepend-icon="mdi-plus" @click="edit()">เพิ่มอุปกรณ์</v-btn></div>
        <v-data-table :headers="headers" :items="devices" items-per-page="-1" hide-default-footer>
          <template #item.name="{ item }"><div class="d-flex align-center ga-2 py-2"><v-icon :icon="DEVICE[item.kind][1]" color="primary" /><div><div class="font-weight-bold">{{ item.name }}</div><div class="text-caption" style="opacity:.6">{{ DEVICE[item.kind][0] }}</div></div></div></template>
          <template #item.model="{ item }"><div class="text-body-2">{{ item.model || '-' }}</div><div class="text-caption" style="opacity:.6">{{ item.serial || '' }}</div></template>
          <template #item.status="{ item }"><v-chip size="small" :color="item.status === 'online' ? 'success' : 'error'" variant="tonal">{{ item.status === 'online' ? 'ออนไลน์' : 'ออฟไลน์' }}</v-chip></template>
          <template #item.last_seen="{ item }"><span :title="dateTime(item.last_seen)">{{ item.last_seen ? ago(item.last_seen) : '-' }}</span></template>
          <template #item.act="{ item }"><template v-if="canEdit"><v-btn icon="mdi-pencil" size="small" variant="text" @click="edit(item)" /><v-btn icon="mdi-delete" size="small" variant="text" color="error" @click="removing = item" /></template></template>
        </v-data-table>
      </v-card>
    </v-col>
    <v-col cols="12" lg="4">
      <v-card v-if="rules" class="pa-5">
        <div class="section-title"><v-icon icon="mdi-account-clock" color="primary" />กฎตรวจจับคนยืนหน้าบ้าน</div>
        <v-switch v-model="rules.enabled" label="เปิดการตรวจจับ" color="primary" hide-details :disabled="!canEdit" />
        <div class="mt-3 text-body-2">แจ้งเตือนเมื่อยืนนานเกิน <b>{{ Math.round(rules.dwell_seconds / 60 * 10) / 10 }} นาที</b></div>
        <v-slider v-model="rules.dwell_seconds" :min="30" :max="900" :step="30" color="primary" hide-details :disabled="!canEdit" />
        <div class="text-body-2">ไม่แจ้งซ้ำภายใน <b>{{ rules.cooldown_minutes }} นาที</b></div>
        <v-slider v-model="rules.cooldown_minutes" :min="1" :max="120" :step="1" color="primary" hide-details :disabled="!canEdit" />
        <v-row dense class="mt-2">
          <v-col cols="6"><v-text-field v-model="rules.active_from" type="time" label="ทำงานตั้งแต่" :disabled="!canEdit" /></v-col>
          <v-col cols="6"><v-text-field v-model="rules.active_to" type="time" label="ถึง" :disabled="!canEdit" /></v-col>
        </v-row>
        <div class="text-caption mt-2" style="opacity:.6">กฎนี้ส่งไปที่กล่อง Edge ที่บ้าน ซึ่งประมวลผลวิดีโอและส่งเหตุการณ์ "คนยืนนาน" พร้อมภาพหน้าและคลิปมายังระบบ</div>
        <v-btn v-if="canEdit" class="mt-3" color="primary" variant="tonal" block @click="saveRules">บันทึกกฎ</v-btn>
      </v-card>
    </v-col>
  </v-row>

  <v-dialog v-model="dlg" max-width="560">
    <v-card class="pa-5">
      <div class="text-h6 font-weight-bold mb-4">{{ form.id ? 'แก้ไขอุปกรณ์' : 'เพิ่มอุปกรณ์' }}</div>
      <v-row dense>
        <v-col cols="12" sm="6"><v-select v-model="form.kind" :items="Object.entries(DEVICE).map(([k, v]) => ({ title: v[0], value: k }))" label="ชนิด" :disabled="!!form.id" /></v-col>
        <v-col cols="12" sm="6"><v-text-field v-model="form.name" label="ชื่ออุปกรณ์ *" /></v-col>
        <v-col cols="12" sm="6"><v-text-field v-model="form.location" label="ตำแหน่งติดตั้ง" placeholder="เช่น ประตูหน้าบ้าน" /></v-col>
        <v-col cols="12" sm="6"><v-text-field v-model="form.model" label="รุ่น" /></v-col>
        <v-col cols="12" sm="6"><v-text-field v-model="form.serial" label="Serial" /></v-col>
        <v-col cols="12" sm="6"><v-text-field v-model="form.ip" label="IP ในบ้าน" /></v-col>
        <v-col v-if="!form.id && ['camera', 'doorbell'].includes(form.kind)" cols="12"><v-text-field v-model="form.stream_url" label="RTSP URL (ใช้ภายในกล่อง Edge)" placeholder="rtsp://..." /></v-col>
      </v-row>
      <div class="d-flex justify-end ga-2 mt-5"><v-btn variant="text" @click="dlg = false">ยกเลิก</v-btn><v-btn color="primary" variant="elevated" :loading="saving" @click="save">บันทึก</v-btn></div>
    </v-card>
  </v-dialog>
  <Confirm :model-value="!!confirmCmd" :title="`${ACT_TH[confirmCmd?.action]}${confirmCmd?.d.name}`" :text="confirmCmd?.d.kind === 'lock' ? 'ปลดล็อกประตูตอนนี้? สมาชิกคนอื่นในบ้านจะได้รับแจ้งเตือน' : 'เปิดไซเรนตอนนี้? จะส่งเสียงดังจนกว่าจะปิด และสมาชิกคนอื่นจะได้รับแจ้งเตือน'" confirm-text="ยืนยัน" @update:model-value="confirmCmd = null" @confirm="sendCommand(confirmCmd.d, confirmCmd.action)" />
  <Confirm :model-value="!!removing" title="ลบอุปกรณ์" :text="`ลบ ${removing?.name} ออกจากบ้านนี้?`" confirm-text="ลบ" @update:model-value="removing = null" @confirm="remove" />
</template>
