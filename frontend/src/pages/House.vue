<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { api, uploadFile, session } from '../api.js';

const id = useRoute().params.id;
const tab = ref('events');
const isManager = ['admin', 'developer'].includes(session.user?.platform_role);

const info = ref(null);
const myRole = ref('');
const fileInput = ref(null);
const picking = ref(null);
const uploading = ref(false);
const mediaMsg = ref('');
const viewer = ref(null);
const events = ref([]);
const members = ref([]);
const isOwner = ref(true);
const qr = ref(null);
const role = ref('member');
const devices = ref([]);
const newDev = ref({ kind: 'camera', name: '', stream_url: '' });
const devError = ref('');
const rules = ref(null);
const rulesSaved = ref(false);
const energy = ref(null);
const sub = ref(null);
const packages = ref([]);
const pkg = ref(null);

const eventMeta = {
  person_dwell: { label: 'มีคนยืนหน้าบ้านนานผิดปกติ', icon: 'mdi-account-alert', color: 'error' },
  pet: { label: 'พบสัตว์เลี้ยง', icon: 'mdi-paw', color: 'info' },
  vehicle: { label: 'พบรถหน้าบ้าน', icon: 'mdi-car', color: 'secondary' },
  parcel: { label: 'มีพัสดุมาส่ง', icon: 'mdi-package-variant-closed', color: 'success' },
};
const meta = (t) => eventMeta[t] || { label: t, icon: 'mdi-bell', color: 'secondary' };
const onlineCount = computed(() => devices.value.filter((d) => d.status === 'online').length);
const maxLoad = computed(() => Math.max(1, ...(energy.value?.days || []).map((d) => Math.max(d.load, d.solar))));

async function load() {
  const acc = await api(`/houses/${id}/access`);
  myRole.value = acc.role;
  isOwner.value = acc.role === 'owner';
  info.value = await api(`/houses/${id}`);
  if (acc.role !== 'manager') events.value = await api(`/houses/${id}/events`);
  if (isOwner.value) members.value = await api(`/houses/${id}/members`);
  devices.value = await api(`/houses/${id}/devices`);
  rules.value = await api(`/houses/${id}/rules`);
  energy.value = await api(`/houses/${id}/energy`);
  sub.value = await api(`/houses/${id}/subscription`);
  if (isManager) packages.value = await api('/packages');
}
const invite = async () => { qr.value = await api(`/houses/${id}/invitations`, 'POST', { role: role.value, hours: 72 }); };
const act = async (m, a) => { await api(`/memberships/${m.id}/${a}`, 'POST'); await load(); };
async function addDevice() {
  devError.value = '';
  try { await api(`/houses/${id}/devices`, 'POST', newDev.value); newDev.value.name = ''; newDev.value.stream_url = ''; await load(); }
  catch (e) { devError.value = e.message; }
}
const delDevice = async (d) => { await api(`/devices/${d.id}`, 'DELETE'); await load(); };
const ping = async (d) => { await api(`/devices/${d.id}/heartbeat`, 'POST'); await load(); };
async function saveRules() { rules.value = await api(`/houses/${id}/rules`, 'PUT', rules.value); rulesSaved.value = true; setTimeout(() => (rulesSaved.value = false), 2500); }
const canUpload = computed(() => ['owner', 'member'].includes(myRole.value));
function pick(ev, kind) {
  picking.value = { ev, kind };
  fileInput.value.accept = kind === 'snapshot' ? 'image/jpeg,image/png,image/webp' : 'video/mp4,video/webm';
  fileInput.value.click();
}
async function onFile(e) {
  const f = e.target.files[0]; e.target.value = '';
  if (!f || !picking.value) return;
  const { ev, kind } = picking.value;
  uploading.value = true; mediaMsg.value = '';
  try {
    await uploadFile(`/houses/${id}/media?kind=${kind}&eventId=${ev._id}&filename=${encodeURIComponent(f.name)}`, f);
    await load();
  } catch (err) { mediaMsg.value = err.message; } finally { uploading.value = false; }
}
const demoEnergy = async () => { await api(`/houses/${id}/energy/demo`, 'POST'); await load(); };
const demoEvent = async (type) => { await api(`/houses/${id}/events`, 'POST', { type, data: { seconds: 200 } }); await load(); };
async function setPackage() { await api(`/houses/${id}/subscription`, 'PUT', { package_id: pkg.value }); await load(); }
onMounted(load);
</script>

<template>
  <div class="d-flex align-center ga-4 mb-2">
    <v-btn icon="mdi-arrow-left" variant="tonal" to="/" />
    <div>
      <div class="page-title mb-0">บ้านเลขที่ {{ info?.unit_no }}</div>
      <div class="page-sub mb-0">{{ info?.project || 'ไม่มีโครงการ' }}</div>
    </div>
    <v-spacer />
    <v-chip v-if="sub" color="primary" variant="tonal" prepend-icon="mdi-package-variant-closed">{{ sub.package }}</v-chip>
    <v-chip :color="onlineCount ? 'success' : 'grey'" variant="tonal" prepend-icon="mdi-lan-connect">อุปกรณ์ออนไลน์ {{ onlineCount }}/{{ devices.length }}</v-chip>
  </div>

  <v-tabs v-model="tab" class="my-4" color="primary" show-arrows>
    <v-tab value="events" prepend-icon="mdi-bell-alert">เหตุการณ์</v-tab>
    <v-tab value="devices" prepend-icon="mdi-cctv">อุปกรณ์/กล้อง</v-tab>
    <v-tab value="rules" prepend-icon="mdi-shield-search">กฎตรวจจับ</v-tab>
    <v-tab value="energy" prepend-icon="mdi-solar-power">พลังงาน</v-tab>
    <v-tab v-if="isOwner" value="members" prepend-icon="mdi-account-group">สมาชิก</v-tab>
    <v-tab value="plan" prepend-icon="mdi-package-variant-closed">แพ็กเกจ</v-tab>
  </v-tabs>

  <v-window v-model="tab">
    <v-window-item value="events">
      <v-card class="pa-5">
        <div class="d-flex flex-wrap ga-2 mb-3 align-center">
          <div class="text-h6 font-weight-bold mr-auto">เหตุการณ์ล่าสุด</div>
          <span class="text-caption" style="opacity:.6">จำลองจากกล้อง:</span>
          <v-btn v-for="(m, t) in eventMeta" :key="t" size="x-small" variant="tonal" :prepend-icon="m.icon" @click="demoEvent(t)">{{ m.label.slice(0, 14) }}</v-btn>
        </div>
        <input ref="fileInput" type="file" hidden @change="onFile" />
        <v-alert v-if="mediaMsg" type="error" variant="tonal" density="compact" class="mb-3" closable @click:close="mediaMsg = ''">{{ mediaMsg }}</v-alert>
        <v-progress-linear v-if="uploading" indeterminate color="primary" class="mb-3" />
        <div v-for="e in events" :key="e._id" class="event-row">
          <div v-if="e.snapshotUrl" class="event-thumb" @click="viewer = { type: 'image', url: e.snapshotUrl, title: meta(e.type).label }">
            <img :src="e.snapshotUrl" alt="ภาพจากเหตุการณ์" />
          </div>
          <div v-else class="event-ico" :class="`bg-${meta(e.type).color}`" style="opacity:.9"><v-icon :icon="meta(e.type).icon" /></div>
          <div class="mr-auto"><div class="font-weight-bold">{{ meta(e.type).label }}</div>
            <div class="text-caption" style="opacity:.65">{{ new Date(e.at).toLocaleString('th-TH') }}<span v-if="e.data?.seconds"> · นาน {{ Math.round(e.data.seconds / 60) }} นาที</span></div></div>
          <v-btn v-if="e.clipUrl" size="small" color="primary" variant="tonal" prepend-icon="mdi-play-circle" @click="viewer = { type: 'video', url: e.clipUrl, title: meta(e.type).label }">ดูคลิป</v-btn>
          <v-btn v-else-if="canUpload" size="small" variant="text" prepend-icon="mdi-video-plus" :disabled="uploading" @click="pick(e, 'clip')">แนบคลิป</v-btn>
          <v-btn v-if="!e.snapshotUrl && canUpload" size="small" variant="text" prepend-icon="mdi-image-plus" :disabled="uploading" @click="pick(e, 'snapshot')">แนบรูป</v-btn>
        </div>
        <p v-if="!events.length" class="text-medium-emphasis">ยังไม่มีเหตุการณ์ (เจ้าของและลูกบ้านเท่านั้นที่เห็นเหตุการณ์ของบ้าน)</p>
      </v-card>
    </v-window-item>

    <v-window-item value="devices">
      <v-table class="mb-4">
        <thead><tr><th>ชื่อ</th><th>ชนิด</th><th>สถานะ</th><th>เห็นล่าสุด</th><th></th></tr></thead>
        <tbody>
          <tr v-for="d in devices" :key="d.id">
            <td class="font-weight-bold"><v-icon :icon="d.kind === 'camera' ? 'mdi-cctv' : 'mdi-chip'" class="mr-2" size="small" />{{ d.name }}</td>
            <td>{{ d.kind }}</td>
            <td><v-chip :color="d.status === 'online' ? 'success' : 'grey'" size="small" variant="tonal">{{ d.status === 'online' ? 'ออนไลน์' : 'ออฟไลน์' }}</v-chip></td>
            <td>{{ d.last_seen ? new Date(d.last_seen).toLocaleString('th-TH') : '-' }}</td>
            <td class="text-right" v-if="isOwner"><v-btn size="small" variant="text" @click="ping(d)">ทดสอบเชื่อมต่อ</v-btn><v-btn icon="mdi-delete" size="small" variant="text" color="error" @click="delDevice(d)" /></td>
            <td v-else />
          </tr>
          <tr v-if="!devices.length"><td colspan="5" class="text-center" style="opacity:.6">ยังไม่มีอุปกรณ์</td></tr>
        </tbody>
      </v-table>
      <v-card v-if="isOwner" class="pa-5" max-width="560">
        <div class="text-h6 font-weight-bold mb-3">เพิ่มอุปกรณ์</div>
        <v-select v-model="newDev.kind" :items="['camera', 'inverter', 'hub', 'sensor']" label="ชนิด" />
        <v-text-field v-model="newDev.name" label="ชื่อ เช่น กล้องหน้าบ้าน" />
        <v-text-field v-if="newDev.kind === 'camera'" v-model="newDev.stream_url" label="RTSP URL (ถ้ามี)" />
        <v-alert v-if="devError" type="warning" variant="tonal" density="compact" class="mb-3">{{ devError }}</v-alert>
        <v-btn color="primary" :disabled="!newDev.name" @click="addDevice">เพิ่ม</v-btn>
      </v-card>
    </v-window-item>

    <v-window-item value="rules">
      <v-card v-if="rules" class="pa-5" max-width="560">
        <div class="text-h6 font-weight-bold mb-2">ตรวจจับคนยืนหน้าบ้าน</div>
        <v-switch v-model="rules.enabled" label="เปิดใช้งาน" color="primary" hide-details :disabled="!isOwner" />
        <v-text-field v-model.number="rules.dwell_seconds" label="ยืนนานเกิน (วินาที) · 180 = 3 นาที" type="number" class="mt-3" :disabled="!isOwner" />
        <v-text-field v-model.number="rules.cooldown_minutes" label="ไม่แจ้งซ้ำภายใน (นาที)" type="number" :disabled="!isOwner" />
        <v-row><v-col><v-text-field v-model="rules.active_from" label="เริ่มทำงาน" type="time" :disabled="!isOwner" /></v-col>
          <v-col><v-text-field v-model="rules.active_to" label="สิ้นสุด" type="time" :disabled="!isOwner" /></v-col></v-row>
        <v-btn v-if="isOwner" color="primary" @click="saveRules">บันทึก</v-btn>
        <v-alert v-if="rulesSaved" type="success" variant="tonal" density="compact" class="mt-3">บันทึกแล้ว</v-alert>
        <p class="text-caption mt-3" style="opacity:.6">Edge Box ในบ้านจะอ่านกฎนี้ไปใช้ตรวจจับ แคปภาพใบหน้า และตัดคลิป</p>
      </v-card>
    </v-window-item>

    <v-window-item value="energy">
      <div v-if="energy">
        <v-row>
          <v-col cols="12" md="4"><v-card class="stat"><div class="ico"><v-icon icon="mdi-flash" /></div><div class="num">{{ energy.forecastMonthKwh }}</div><div class="lbl">หน่วยไฟสุทธิที่คาดต่อเดือน (kWh)</div></v-card></v-col>
          <v-col cols="12" md="4"><v-card class="stat"><div class="ico"><v-icon icon="mdi-cash" /></div><div class="num">{{ Number(energy.forecastMonthBaht).toLocaleString('th-TH') }}</div><div class="lbl">ค่าไฟที่คาด (บาท) · {{ energy.rate }} บาท/หน่วย (สมมติ)</div></v-card></v-col>
        </v-row>
        <v-card class="pa-5 mt-4">
          <div class="d-flex align-center mb-3"><div class="text-h6 font-weight-bold mr-auto">ใช้ไฟและโซล่ารายวัน (kWh)</div>
            <v-chip size="small" color="primary" variant="tonal" class="mr-2">ใช้ไฟ</v-chip><v-chip size="small" color="success" variant="tonal">โซล่า</v-chip></div>
          <div v-if="energy.days.length" class="d-flex align-end ga-2" style="height:180px">
            <div v-for="d in energy.days" :key="d.date" class="d-flex flex-column align-center justify-end flex-grow-1" style="height:100%">
              <div class="d-flex align-end ga-1" style="height:150px">
                <div :style="{ height: (d.load / maxLoad) * 100 + '%', width: '10px', borderRadius: '4px 4px 0 0', background: 'linear-gradient(#ffb347,#ff6a3d)' }" :title="`ใช้ ${d.load}`" />
                <div :style="{ height: (d.solar / maxLoad) * 100 + '%', width: '10px', borderRadius: '4px 4px 0 0', background: '#3ddc97' }" :title="`โซล่า ${d.solar}`" />
              </div>
              <div class="text-caption" style="opacity:.6;font-size:.65rem">{{ d.date.slice(8) }}</div>
            </div>
          </div>
          <p v-else class="text-medium-emphasis">ยังไม่มีข้อมูล</p>
        </v-card>
        <v-btn v-if="isOwner || isManager" class="mt-4" variant="tonal" prepend-icon="mdi-database-plus" @click="demoEnergy">สร้างข้อมูลตัวอย่าง 14 วัน</v-btn>
      </div>
    </v-window-item>

    <v-window-item value="members" v-if="isOwner">
      <v-row>
        <v-col cols="12" md="4">
          <v-card class="pa-5">
            <div class="text-h6 font-weight-bold mb-3">เชิญสมาชิกด้วย QR</div>
            <v-select v-model="role" :items="[{ title: 'ลูกบ้าน', value: 'member' }, { title: 'ผู้เข้าชั่วคราว (ช่าง/แม่บ้าน)', value: 'guest' }]" label="บทบาท" />
            <v-btn block color="primary" prepend-icon="mdi-qrcode" @click="invite">สร้าง QR เชิญ</v-btn>
            <div v-if="qr" class="text-center mt-4"><img :src="qr.qr" width="220" alt="QR" style="border-radius:12px;background:#fff" />
              <div class="text-caption mt-2" style="opacity:.65">ใช้ได้ 1 ครั้ง หมดอายุใน 72 ชม. ต้องให้เจ้าของอนุมัติ</div></div>
          </v-card>
        </v-col>
        <v-col cols="12" md="8">
          <v-table>
            <thead><tr><th>ชื่อ</th><th>บทบาท</th><th>สถานะ</th><th></th></tr></thead>
            <tbody>
              <tr v-for="m in members" :key="m.id">
                <td>{{ m.name }}<div class="text-caption" style="opacity:.6">{{ m.email }}</div></td>
                <td>{{ { owner: 'เจ้าของบ้าน', member: 'ลูกบ้าน', guest: 'ผู้เข้าชั่วคราว' }[m.role] }}</td>
                <td><v-chip size="small" variant="tonal" :color="{ active: 'success', pending: 'warning', revoked: 'grey' }[m.status]">{{ { active: 'ใช้งาน', pending: 'รออนุมัติ', revoked: 'เพิกถอน' }[m.status] }}</v-chip></td>
                <td class="text-right">
                  <v-btn v-if="m.status === 'pending'" size="small" color="success" variant="tonal" @click="act(m, 'approve')">อนุมัติ</v-btn>
                  <v-btn v-if="m.status !== 'revoked' && m.role !== 'owner'" size="small" color="error" variant="text" @click="act(m, 'revoke')">เพิกถอน</v-btn>
                </td>
              </tr>
            </tbody>
          </v-table>
        </v-col>
      </v-row>
    </v-window-item>

    <v-window-item value="plan">
      <v-card class="pa-5" max-width="560">
        <div v-if="sub">
          <div class="text-overline" style="opacity:.7">แพ็กเกจปัจจุบัน</div>
          <div class="text-h4 font-weight-black">{{ sub.package }}</div>
          <div class="text-h6">{{ Number(sub.price_month).toLocaleString('th-TH') }} บาท/เดือน</div>
          <v-divider class="my-3" />
          <div><v-icon icon="mdi-cctv" size="small" class="mr-2" />กล้องสูงสุด {{ sub.camera_limit }} ตัว</div>
          <div><v-icon icon="mdi-history" size="small" class="mr-2" />เก็บวิดีโอ {{ sub.video_days }} วัน</div>
          <div class="text-caption mt-2" style="opacity:.65">หมดอายุ {{ sub.expires_at ? new Date(sub.expires_at).toLocaleDateString('th-TH') : '-' }}</div>
        </div>
        <p v-else>ยังไม่มีแพ็กเกจ</p>
        <template v-if="isManager">
          <v-select v-model="pkg" :items="packages" item-title="name" item-value="id" label="ตั้งแพ็กเกจให้บ้านนี้" class="mt-4" />
          <v-btn color="primary" :disabled="!pkg" @click="setPackage">ตั้งแพ็กเกจ (30 วัน)</v-btn>
        </template>
      </v-card>
    </v-window-item>
  </v-window>

  <v-dialog :model-value="!!viewer" max-width="900" @update:model-value="viewer = null">
    <v-card v-if="viewer" class="pa-3">
      <div class="d-flex align-center mb-2"><div class="font-weight-bold mr-auto">{{ viewer.title }}</div><v-btn icon="mdi-close" variant="text" @click="viewer = null" /></div>
      <img v-if="viewer.type === 'image'" :src="viewer.url" style="width:100%;border-radius:12px" alt="" />
      <video v-else :src="viewer.url" controls autoplay style="width:100%;border-radius:12px;background:#000" />
      <div class="text-caption mt-2" style="opacity:.6">ลิงก์รูป/วิดีโอหมดอายุอัตโนมัติ เพื่อความเป็นส่วนตัว ปิดแล้วเปิดใหม่หากหมดอายุ</div>
    </v-card>
  </v-dialog>
</template>
