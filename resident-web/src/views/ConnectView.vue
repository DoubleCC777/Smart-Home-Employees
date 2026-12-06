<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useHouseStore } from '@/stores/house';
import { API_BASE } from '@/services/api';
import {
  integrationsApi, type ConnectorKind, type DeviceTypeInfo, type Discovered, type Integration, type IntegrationOnce,
} from '@/services/features.service';
import { kindInfo } from '@/utils/deviceTypes';
import { guides, type Guide, type GuideAction } from '@/utils/connectGuides';
import { timeAgo } from '@/utils/format';
import { copyText, isNative, nativeCall, scanQr } from '@/utils/native';
import { tokenStore } from '@/services/api';

/**
 * เชื่อมต่ออุปกรณ์สมาร์ทโฮม — เพิ่มตัวเชื่อมได้เรื่อยๆ ต่อบ้าน
 * Home Assistant (เกือบทุกยี่ห้อ) · MQTT/Zigbee2MQTT (DIY) · Webhook (Node-RED, n8n, คลาวด์อื่น) · ฮับในบ้าน
 * เจ้าของบ้านจัดการ · สมาชิกดูได้ · ค่าลับไม่ถูกส่งกลับมาที่หน้าเว็บ
 */
const house = useHouseStore();
const isOwner = computed(() => house.current?.role === 'owner');
const connectors = ref<ConnectorKind[]>([]);
const types = ref<DeviceTypeInfo[]>([]);
const list = ref<Integration[]>([]);
const loading = ref(false);
const error = ref('');
const toast = ref('');
const busyId = ref('');

const typeItems = computed(() => types.value.map((t) => ({ value: t.kind, title: t.label, sensor: t.sensor })));
const roomItems = computed(() => [{ value: null as string | null, title: 'ยังไม่ระบุห้อง' }, ...house.rooms.map((r) => ({ value: r.id as string | null, title: r.name }))]);
const STATUS: Record<string, [string, string]> = { ok: ['เชื่อมต่อแล้ว', 'ok'], new: ['รอระบบในบ้านเชื่อมเข้ามา', 'info'], error: ['มีปัญหา', 'bad'], disabled: ['ปิดอยู่', 'info'] };
const managedTuya = computed(() => !!connectors.value.find((c) => c.kind === 'tuya')?.managed_available);
const guideList = computed(() => guides(managedTuya.value));
const guide = ref<Guide | null>(null);
const advanced = ref<number | undefined>(undefined);
function runAction(a: GuideAction) {
  guide.value = null;
  if (a === 'hub') return openHub();
  if (a === 'tuya-managed') { toast.value = 'เมื่อนิติบุคคลจับคู่แล้ว ตัวเชื่อม Smart Life จะขึ้นในหน้านี้'; return; }
  const kind = a === 'tuya-own' ? 'tuya' : a.slice(5);
  const c = connectors.value.find((x) => x.kind === kind);
  if (c) openCreate(c);
}

// ---------- จับคู่กล่องฮับด้วยรหัส
const hubDlg = ref(false);
const hubCode = ref('');
const hubName = ref('กล่องฮับในบ้าน');
const hubErr = ref('');
const fmtCode = (v: string) => { const c = v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); return c.length > 3 ? `${c.slice(0, 3)}-${c.slice(3)}` : c; };
function openHub() { hubCode.value = ''; hubErr.value = ''; hubDlg.value = true; }
async function claimHub() {
  saving.value = true; hubErr.value = '';
  try {
    const r = await integrationsApi.hubClaim(house.currentId, hubCode.value.replace(/-/g, ''), hubName.value);
    hubDlg.value = false; toast.value = 'จับคู่กล่องแล้ว — กำลังรอกล่องค้นหาอุปกรณ์ในบ้าน';
    await load();
    openDiscover(list.value.find((x) => x.id === r.id) || r, true);
  } catch (e) { hubErr.value = msg(e); } finally { saving.value = false; }
}

const root = () => new URL(API_BASE, location.origin).href.replace(/\/api\/?$/, '');
const msg = (e: unknown) => (e as Error).message;

async function load() {
  if (!house.currentId) return;
  loading.value = true; error.value = '';
  try {
    if (!connectors.value.length) { const k = await integrationsApi.kinds(); connectors.value = k.connectors; types.value = k.device_types; }
    list.value = await integrationsApi.list(house.currentId);
  } catch (e) { error.value = msg(e); } finally { loading.value = false; }
}
watch(() => house.currentId, load);
onMounted(load);
const refreshHouse = () => house.loadDashboard();

// ---------- เพิ่ม/แก้ตัวเชื่อม
const formDlg = ref(false);
const form = ref<{ id?: string; kind: string; name: string; config: Record<string, string>; managed?: boolean }>({ kind: '', name: '', config: {} });
const formConn = computed(() => connectors.value.find((c) => c.kind === form.value.kind));
const saving = ref(false);
const formErr = ref('');
const once = ref<(IntegrationOnce & { kind: string; name: string }) | null>(null);
function openCreate(c: ConnectorKind) {
  form.value = { kind: c.kind, name: c.label, config: Object.fromEntries(c.fields.filter((f) => f.default).map((f) => [f.key, f.default!])) };
  formErr.value = ''; formDlg.value = true;
}
function openEdit(i: Integration) {
  form.value = { id: i.id, kind: i.kind, name: i.name, config: { ...i.config }, managed: !!i.managed };
  formErr.value = ''; formDlg.value = true;
}
async function saveForm() {
  saving.value = true; formErr.value = '';
  try {
    if (form.value.id) {
      await integrationsApi.update(form.value.id, { name: form.value.name, config: form.value.managed ? {} : form.value.config });
      toast.value = 'บันทึกแล้ว';
    } else {
      const r = await integrationsApi.create(house.currentId, { kind: form.value.kind, name: form.value.name, config: form.value.config });
      if (r.once) once.value = { ...r.once, kind: r.kind, name: r.name };
      else toast.value = `เชื่อมต่อ ${r.name} สำเร็จ`;
      if (r.discover) { formDlg.value = false; await load(); return openDiscover(list.value.find((x) => x.id === r.id) || r); }
    }
    formDlg.value = false;
    await load();
  } catch (e) { formErr.value = msg(e); } finally { saving.value = false; }
}

async function test(i: Integration) {
  busyId.value = i.id;
  try { const r = await integrationsApi.test(i.id); toast.value = r.message || 'เชื่อมต่อได้'; } catch (e) { error.value = `${i.name}: ${msg(e)}`; }
  finally { busyId.value = ''; await load(); }
}
const confirmDel = ref<Integration | null>(null);
async function remove() {
  const i = confirmDel.value; if (!i) return;
  try { await integrationsApi.remove(i.id); confirmDel.value = null; toast.value = `ลบ ${i.name} แล้ว`; await load(); await refreshHouse(); }
  catch (e) { error.value = msg(e); confirmDel.value = null; }
}

// ---------- ค้นหาอุปกรณ์แล้วนำเข้า
interface Pick extends Discovered { pick: boolean; room_id: string | null }
const discDlg = ref(false);
const discFor = ref<Integration | null>(null);
const found = ref<Pick[]>([]);
const discLoading = ref(false);
const discErr = ref('');
const importing = ref(false);
const discFilter = ref('');
const shown = computed(() => found.value.filter((d) => !discFilter.value || `${d.name} ${d.external_id} ${d.label}`.toLowerCase().includes(discFilter.value.toLowerCase())));
const emptyMsg = computed(() => (discFor.value?.kind === 'hub'
  ? 'กล่องยังไม่พบอุปกรณ์ใน WiFi บ้าน — รองรับ Shelly, Tasmota, WLED · เปิดหน้าเว็บของกล่องแล้วกด "ค้นหาอุปกรณ์อีกครั้ง"'
  : 'ไม่พบอุปกรณ์ — ตรวจว่าอุปกรณ์ออนไลน์อยู่ในระบบปลายทาง แล้วลองใหม่'));
const picked = computed(() => found.value.filter((d) => d.pick && !d.imported));
async function openDiscover(i: Integration, waitForHub = false) {
  discFor.value = i; discDlg.value = true; discErr.value = ''; found.value = []; discFilter.value = '';
  discLoading.value = true;
  try {
    // กล่องฮับเพิ่งจับคู่: รอกล่องสแกน WiFi บ้านแล้วส่งรายการมา (สูงสุด ~1 นาที)
    for (let n = 0; n < (waitForHub ? 20 : 1); n++) {
      if (n) await new Promise((r) => setTimeout(r, 3000));
      if (!discDlg.value) return;
      found.value = (await integrationsApi.discover(i.id)).map((d) => ({ ...d, pick: !d.imported && waitForHub, room_id: null }));
      if (found.value.length) break;
    }
  } catch (e) { discErr.value = msg(e); } finally { discLoading.value = false; }
}
function toggleAll() { const v = !picked.value.length; found.value.forEach((d) => { if (!d.imported) d.pick = v; }); }
async function doImport() {
  if (!discFor.value) return;
  importing.value = true; discErr.value = '';
  try {
    const r = await integrationsApi.import(discFor.value.id, picked.value.map((d) => ({ external_id: d.external_id, name: d.name, kind: d.kind, room_id: d.room_id, state: d.state })));
    toast.value = `เพิ่มอุปกรณ์ ${r.imported} ชิ้นแล้ว`; discDlg.value = false;
    await Promise.all([load(), refreshHouse()]);
  } catch (e) { discErr.value = msg(e); } finally { importing.value = false; }
}

// ---------- เพิ่มอุปกรณ์เอง (MQTT / Webhook / ฮับ)
const manDlg = ref(false);
const manFor = ref<Integration | null>(null);
const man = ref({ external_id: '', name: '', kind: 'switch', room_id: null as string | null });
const manErr = ref('');
function openManual(i: Integration) { manFor.value = i; man.value = { external_id: '', name: '', kind: 'switch', room_id: null }; manErr.value = ''; manDlg.value = true; }
async function addManual() {
  if (!manFor.value) return;
  importing.value = true; manErr.value = '';
  try {
    const r = await integrationsApi.import(manFor.value.id, [{ ...man.value, name: man.value.name || man.value.external_id }]);
    if (!r.imported) throw new Error('มีอุปกรณ์รหัสนี้อยู่แล้ว');
    toast.value = `เพิ่ม ${man.value.name || man.value.external_id} แล้ว`; manDlg.value = false;
    await Promise.all([load(), refreshHouse()]);
  } catch (e) { manErr.value = msg(e); } finally { importing.value = false; }
}
const topicHint = computed(() => {
  const i = manFor.value; if (!i) return '';
  const id = man.value.external_id || '<รหัส>';
  if (i.kind === 'mqtt') {
    const base = i.config.base_topic || (i.config.dialect === 'zigbee2mqtt' ? 'zigbee2mqtt' : 'smarthome');
    return i.config.dialect === 'zigbee2mqtt' ? `ชื่ออุปกรณ์ใน Zigbee2MQTT (friendly_name) เช่น ${base}/${id}` : `อุปกรณ์ส่งสถานะที่ ${base}/${id}/state · รับคำสั่งที่ ${base}/${id}/set (JSON)`;
  }
  return 'รหัสที่ระบบของคุณใช้เรียกอุปกรณ์นี้ (ส่งมาในช่อง "device")';
});
async function copy(t: string) { if (await copyText(t)) toast.value = 'คัดลอกแล้ว'; }

// ---------- แอปมือถือ: ค้นหาใน WiFi/บลูทูธบ้าน และสแกน QR (เว็บทำเองไม่ได้)
const inApp = isNative();
async function nativeDiscover() {
  try {
    const r = await nativeCall<{ paired?: number } | null>('discover', { houseId: house.currentId, token: tokenStore.get() || '' });
    if (r?.paired) { toast.value = 'จับคู่กล่องฮับแล้ว — กำลังรอกล่องค้นหาอุปกรณ์ในบ้าน'; await load(); }
  } catch (e) { error.value = msg(e); }
}
async function scanHubCode() {
  hubErr.value = '';
  try {
    const t = await scanQr('สแกน QR บนกล่องฮับ');
    if (!t) return;
    const m = t.toUpperCase().match(/([A-Z0-9]{3})-?([A-Z0-9]{3})(?![A-Z0-9])/);
    if (m) hubCode.value = `${m[1]}-${m[2]}`; else hubErr.value = 'QR นี้ไม่มีรหัสจับคู่กล่องฮับ';
  } catch (e) { hubErr.value = msg(e); }
}
</script>

<template>
  <div class="wrap">
    <div class="d-flex align-center justify-space-between flex-wrap ga-2 mb-1">
      <h1 class="h">เชื่อมต่ออุปกรณ์</h1>
      <v-btn variant="text" prepend-icon="mdi-refresh" :loading="loading" @click="load">รีเฟรช</v-btn>
    </div>
    <p class="muted mb-4">ต่ออุปกรณ์สมาร์ทโฮมได้ทุกยี่ห้อ เพิ่มตัวเชื่อมได้เรื่อยๆ — อุปกรณ์ที่นำเข้าจะขึ้นในบ้าน 3D ห้อง ฉากอัตโนมัติ และสั่งงานได้ทันที (สถานะเปลี่ยนเมื่ออุปกรณ์ยืนยันจริงเท่านั้น)</p>
    <div v-if="!isOwner" class="note mb-3"><v-icon size="18">mdi-information-outline</v-icon> เฉพาะเจ้าของบ้านเพิ่มหรือแก้ไขตัวเชื่อมได้ · คุณดูรายการได้</div>
    <div v-if="error" class="err mb-2">{{ error }}</div>

    <!-- ตัวเชื่อมที่มีอยู่ -->
    <section v-if="list.length" class="mb-5">
      <div class="sec">ตัวเชื่อมของบ้านนี้</div>
      <div class="cards">
        <div v-for="i in list" :key="i.id" class="glass card">
          <div class="d-flex align-center ga-3">
            <div class="ic"><v-icon>{{ i.icon }}</v-icon></div>
            <div class="grow min-w-0">
              <div class="nm">{{ i.name }}</div>
              <div class="muted text-body-2">{{ i.name !== i.label ? `${i.label} · ` : '' }}อุปกรณ์ {{ i.devices ?? 0 }} ชิ้น</div>
            </div>
            <span class="st" :class="STATUS[i.status]?.[1]">{{ STATUS[i.status]?.[0] || i.status }}</span>
          </div>
          <div v-if="i.status === 'error' && i.last_error" class="err text-body-2 mt-2">{{ i.last_error }}</div>
          <div v-else-if="i.last_sync_at" class="muted text-caption mt-2">ติดต่อล่าสุด {{ timeAgo(i.last_sync_at) }}</div>
          <div v-if="isOwner" class="acts">
            <v-btn v-if="i.discover" size="small" color="primary" prepend-icon="mdi-magnify" @click="openDiscover(i)">ค้นหาอุปกรณ์</v-btn>
            <v-btn v-if="i.manual" size="small" variant="tonal" prepend-icon="mdi-plus" @click="openManual(i)">เพิ่มอุปกรณ์เอง</v-btn>
            <v-btn size="small" variant="text" icon="mdi-lan-check" :loading="busyId === i.id" aria-label="ทดสอบการเชื่อมต่อ" title="ทดสอบการเชื่อมต่อ" @click="test(i)" />
            <v-spacer />
            <v-btn size="small" variant="text" icon="mdi-pencil-outline" aria-label="แก้ไข" @click="openEdit(i)" />
            <v-btn size="small" variant="text" icon="mdi-delete-outline" color="error" aria-label="ลบ" @click="confirmDel = i" />
          </div>
        </div>
      </div>
    </section>

    <!-- แอปมือถือ: ค้นหาอุปกรณ์ในบ้าน -->
    <button v-if="inApp && isOwner" class="glass native-find mb-5" @click="nativeDiscover">
      <span class="app-ic" style="background: var(--grad)"><v-icon color="white" size="26">mdi-wifi-marker</v-icon></span>
      <span class="grow text-left">
        <span class="nm d-block">ค้นหาอุปกรณ์ในบ้านด้วยมือถือ</span>
        <span class="muted text-body-2">หากล่องฮับ/Shelly/Tasmota/WLED ใน WiFi บ้าน และสแกนบลูทูธใกล้ตัว — จับคู่กล่องได้ในแตะเดียว</span>
      </span>
      <v-icon class="muted">mdi-chevron-right</v-icon>
    </button>

    <!-- เพิ่มอุปกรณ์: เลือกตามแอปที่ใช้ -->
    <section v-if="isOwner">
      <div class="sec">{{ list.length ? 'เพิ่มอุปกรณ์จากแอปอื่น' : 'อุปกรณ์ของคุณใช้แอปอะไร?' }}</div>
      <div class="muted text-body-2 mb-3">ดูจากแอปที่ใช้ตั้งค่าอุปกรณ์ตอนซื้อมา (หรือที่กล่อง/คู่มือ) — ไม่แน่ใจให้เลือก Smart Life เพราะอุปกรณ์ส่วนใหญ่ในไทยใช้แอปนี้</div>
      <div class="apps">
        <button v-for="g in guideList" :key="g.key" class="glass app" @click="guide = g">
          <span class="app-ic" :style="{ background: g.color }"><v-icon color="white" size="26">{{ g.icon }}</v-icon></span>
          <span class="app-t">{{ g.label }}</span>
          <span class="muted app-s">{{ g.sub }}</span>
        </button>
      </div>
      <v-expansion-panels v-model="advanced" class="mt-4 adv" flat>
        <v-expansion-panel class="glass">
          <v-expansion-panel-title>ตัวเชื่อมทั้งหมด (ผู้ใช้ขั้นสูง)</v-expansion-panel-title>
          <v-expansion-panel-text>
            <div class="cards">
              <button v-for="c in connectors" :key="c.kind" class="glass card pick" @click="openCreate(c)">
                <div class="d-flex align-center ga-3 mb-2">
                  <div class="ic"><v-icon>{{ c.icon }}</v-icon></div>
                  <div class="nm">{{ c.label }}</div>
                  <v-icon class="ml-auto muted">mdi-chevron-right</v-icon>
                </div>
                <div class="muted text-body-2 text-left">{{ c.desc }}</div>
              </button>
            </div>
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>
    </section>

    <!-- คู่มือทีละขั้น -->
    <v-dialog :model-value="!!guide" max-width="520" @update:model-value="guide = null">
      <div v-if="guide" class="glass glass-strong pa-5">
        <div class="d-flex align-center ga-3 mb-4">
          <span class="app-ic" :style="{ background: guide.color }"><v-icon color="white" size="26">{{ guide.icon }}</v-icon></span>
          <div><div class="dh mb-0">{{ guide.label }}</div><div class="muted text-body-2">{{ guide.sub }}</div></div>
        </div>
        <ol class="steps">
          <li v-for="(st, n) in guide.steps" :key="n"><span class="num">{{ n + 1 }}</span><span>{{ st }}</span></li>
        </ol>
        <div v-if="guide.note" class="note mt-3"><v-icon size="18">mdi-information-outline</v-icon> {{ guide.note }}</div>
        <div class="d-flex flex-wrap justify-end ga-2 mt-4">
          <v-btn variant="text" @click="guide = null">ปิด</v-btn>
          <v-btn v-for="a in guide.actions" :key="a.label" :color="a.primary ? 'primary' : undefined" :variant="a.primary ? 'flat' : 'tonal'" @click="runAction(a.do)">{{ a.label }}</v-btn>
        </div>
      </div>
    </v-dialog>

    <!-- จับคู่กล่องฮับ -->
    <v-dialog v-model="hubDlg" max-width="420">
      <div class="glass glass-strong pa-5">
        <div class="dh">จับคู่กล่องฮับ</div>
        <p class="muted text-body-2">กรอกรหัส 6 ตัวที่ขึ้นบนหน้าจอกล่อง (หรือหน้าเว็บของกล่อง http://&lt;ที่อยู่กล่อง&gt;:8780)</p>
        <input :value="hubCode" class="code-in" inputmode="text" autocapitalize="characters" autocomplete="off" maxlength="7" placeholder="ABC-123" aria-label="รหัสจับคู่กล่องฮับ"
          @input="hubCode = fmtCode(($event.target as HTMLInputElement).value)" @keydown.enter="hubCode.length === 7 && claimHub()" />
        <div v-if="inApp" class="d-flex flex-wrap ga-2 mt-3">
          <v-btn size="small" variant="tonal" prepend-icon="mdi-qrcode-scan" @click="scanHubCode">สแกน QR</v-btn>
          <v-btn size="small" variant="tonal" prepend-icon="mdi-wifi-marker" @click="hubDlg = false; nativeDiscover()">หากล่องใน WiFi อัตโนมัติ</v-btn>
        </div>
        <v-text-field v-model="hubName" label="ชื่อกล่อง" maxlength="60" class="mt-3" />
        <div v-if="hubErr" class="err">{{ hubErr }}</div>
        <div class="d-flex justify-end ga-2 mt-2">
          <v-btn variant="text" @click="hubDlg = false">ยกเลิก</v-btn>
          <v-btn color="primary" :disabled="hubCode.length !== 7" :loading="saving" @click="claimHub">จับคู่</v-btn>
        </div>
      </div>
    </v-dialog>

    <div v-if="!isOwner && !list.length && !loading" class="glass card muted">บ้านนี้ยังไม่ได้เชื่อมอุปกรณ์จริง</div>

    <!-- ฟอร์มตัวเชื่อม -->
    <v-dialog v-model="formDlg" max-width="520">
      <div v-if="formConn" class="glass glass-strong pa-5">
        <div class="d-flex align-center ga-3 mb-3">
          <div class="ic"><v-icon>{{ formConn.icon }}</v-icon></div>
          <div class="dh mb-0">{{ form.id ? 'แก้ไข' : 'เชื่อม' }} {{ formConn.label }}</div>
        </div>
        <p class="muted text-body-2">{{ formConn.help }}</p>
        <v-text-field v-model="form.name" label="ชื่อที่แสดง" maxlength="60" />
        <div v-if="form.managed" class="note mb-2"><v-icon size="18">mdi-shield-check-outline</v-icon> ตั้งค่าโดยนิติบุคคล — เปลี่ยนได้เฉพาะชื่อ</div>
        <template v-for="f in (form.managed ? [] : formConn.fields)" :key="f.key">
          <v-select v-if="f.type === 'select'" v-model="form.config[f.key]" :label="f.label" :items="(f.options || []).map(([value, title]) => ({ value, title }))" />
          <v-text-field v-else v-model="form.config[f.key]" :label="f.label + (f.required ? ' *' : '')" :type="f.type === 'password' ? 'password' : 'text'"
            :placeholder="f.secret && form.id ? 'เว้นว่าง = ใช้ค่าเดิม' : f.placeholder" autocomplete="off" spellcheck="false" />
        </template>
        <div v-if="formConn.generated && !form.id" class="note mb-2"><v-icon size="18">mdi-key-outline</v-icon> ระบบจะสร้างรหัสลับให้หลังบันทึก และแสดงให้เห็นครั้งเดียว</div>
        <div v-if="formErr" class="err">{{ formErr }}</div>
        <div class="d-flex justify-end ga-2 mt-2">
          <v-btn variant="text" @click="formDlg = false">ยกเลิก</v-btn>
          <v-btn color="primary" :loading="saving" @click="saveForm">{{ form.id ? 'บันทึก' : 'ทดสอบและเชื่อมต่อ' }}</v-btn>
        </div>
      </div>
    </v-dialog>

    <!-- รหัสลับแสดงครั้งเดียว -->
    <v-dialog :model-value="!!once" max-width="560" persistent>
      <div v-if="once" class="glass glass-strong pa-5">
        <div class="dh">ตั้งค่าระบบในบ้านของคุณ</div>
        <p class="muted text-body-2">คัดลอกเก็บไว้ตอนนี้ — รหัสลับจะไม่แสดงอีก (ถ้าทำหาย ให้ลบตัวเชื่อมแล้วสร้างใหม่)</p>
        <div class="kv"><span>รหัสลับ</span><code>{{ once.secret }}</code><v-btn size="small" variant="text" icon="mdi-content-copy" aria-label="คัดลอกรหัสลับ" @click="copy(once.secret)" /></div>
        <div class="kv"><span>รายงานสถานะ (POST)</span><code>{{ root() + once.report_path }}</code><v-btn size="small" variant="text" icon="mdi-content-copy" aria-label="คัดลอก URL" @click="copy(root() + once.report_path)" /></div>
        <template v-if="once.pending_path">
          <div class="kv"><span>ดึงคำสั่ง (GET)</span><code>{{ root() + once.pending_path }}</code><v-btn size="small" variant="text" icon="mdi-content-copy" aria-label="คัดลอก URL" @click="copy(root() + once.pending_path!)" /></div>
          <div class="kv"><span>ยืนยันผล (POST)</span><code>{{ root() + once.ack_path }}</code><v-btn size="small" variant="text" icon="mdi-content-copy" aria-label="คัดลอก URL" @click="copy(root() + once.ack_path!)" /></div>
        </template>
        <div class="muted text-body-2 mt-3">
          <template v-if="once.kind === 'webhook'">
            ส่งสถานะเป็น JSON <code>{"device":"relay-1","state":{"on":true}}</code> พร้อม header <code>X-Signature</code> = HMAC-SHA256 ของ body ด้วยรหัสลับ (หรือ <code>Authorization: Bearer รหัสลับ</code>) ·
            คำสั่งจากบ้านจะถูกส่งไปที่ URL รับคำสั่งพร้อม <code>X-Signature</code> แบบเดียวกัน
          </template>
          <template v-else>
            ฮับเรียกด้วย <code>Authorization: Bearer รหัสลับ</code> · ดึงคำสั่งทุก 1–2 วินาที แล้วสั่งอุปกรณ์ในบ้าน จากนั้นยืนยันผล <code>{"command_id":"…","ok":true,"state":{…}}</code>
          </template>
        </div>
        <v-btn color="primary" block class="mt-4" @click="once = null; formDlg = false">เก็บรหัสแล้ว</v-btn>
      </div>
    </v-dialog>

    <!-- ค้นหาอุปกรณ์ -->
    <v-dialog v-model="discDlg" max-width="760" scrollable>
      <div class="glass glass-strong pa-5 disc">
        <div class="dh">อุปกรณ์ที่พบใน {{ discFor?.name }}</div>
        <div v-if="discLoading" class="text-center py-8"><v-progress-circular indeterminate color="primary" /><div class="muted mt-2">{{ discFor?.kind === 'hub' ? 'กำลังรอกล่องค้นหาอุปกรณ์ใน WiFi บ้าน…' : 'กำลังค้นหา…' }}</div></div>
        <template v-else>
          <v-text-field v-if="found.length > 6" v-model="discFilter" density="compact" prepend-inner-icon="mdi-magnify" label="กรองรายการ" hide-details class="mb-2" />
          <div v-if="!found.length && !discErr" class="muted py-4">{{ emptyMsg }}</div>
          <div class="dlist">
            <div v-for="d in shown" :key="d.external_id" class="drow" :class="{ done: d.imported }">
              <v-checkbox-btn v-model="d.pick" :disabled="d.imported" :aria-label="`เลือก ${d.name}`" />
              <v-icon :color="kindInfo(d.kind).color">{{ kindInfo(d.kind).icon }}</v-icon>
              <div class="grow min-w-0">
                <input v-model="d.name" class="inp" :disabled="d.imported" :aria-label="`ชื่อของ ${d.external_id}`" maxlength="60" />
                <div class="muted text-caption ell"><template v-if="d.via">{{ d.via }} · </template>{{ d.external_id }}<template v-if="d.imported"> · นำเข้าแล้ว</template><template v-else-if="!d.online"> · ออฟไลน์</template></div>
              </div>
              <template v-if="!d.imported">
                <select v-model="d.kind" class="sel" :aria-label="`ชนิดของ ${d.name}`"><option v-for="t in typeItems" :key="t.value" :value="t.value">{{ t.title }}</option></select>
                <select v-model="d.room_id" class="sel" :aria-label="`ห้องของ ${d.name}`"><option v-for="r in roomItems" :key="String(r.value)" :value="r.value">{{ r.title }}</option></select>
              </template>
            </div>
          </div>
        </template>
        <div v-if="discErr" class="err mt-2">{{ discErr }}</div>
        <div class="d-flex align-center justify-end ga-2 mt-3">
          <v-btn v-if="found.some((d) => !d.imported)" variant="text" class="mr-auto" @click="toggleAll">{{ picked.length ? 'ไม่เลือกเลย' : 'เลือกทั้งหมด' }}</v-btn>
          <v-btn variant="text" @click="discDlg = false">ปิด</v-btn>
          <v-btn color="primary" :disabled="!picked.length" :loading="importing" @click="doImport">นำเข้า {{ picked.length || '' }} ชิ้น</v-btn>
        </div>
      </div>
    </v-dialog>

    <!-- เพิ่มอุปกรณ์เอง -->
    <v-dialog v-model="manDlg" max-width="480">
      <div class="glass glass-strong pa-5">
        <div class="dh">เพิ่มอุปกรณ์ผ่าน {{ manFor?.name }}</div>
        <v-text-field v-model="man.external_id" label="รหัสอุปกรณ์ *" :hint="topicHint" persistent-hint autocomplete="off" spellcheck="false" class="mb-2" />
        <v-text-field v-model="man.name" label="ชื่อที่แสดง" maxlength="60" />
        <v-select v-model="man.kind" :items="typeItems" label="ชนิดอุปกรณ์">
          <template #item="{ props: p, item }"><v-list-item v-bind="p" :prepend-icon="kindInfo(item.value as string).icon" :subtitle="item.raw.sensor ? 'อ่านค่าอย่างเดียว' : undefined" /></template>
        </v-select>
        <v-select v-model="man.room_id" :items="roomItems" label="ห้อง" />
        <div v-if="manErr" class="err">{{ manErr }}</div>
        <div class="d-flex justify-end ga-2 mt-2">
          <v-btn variant="text" @click="manDlg = false">ยกเลิก</v-btn>
          <v-btn color="primary" :disabled="!man.external_id.trim()" :loading="importing" @click="addManual">เพิ่ม</v-btn>
        </div>
      </div>
    </v-dialog>

    <v-dialog :model-value="!!confirmDel" max-width="400" @update:model-value="confirmDel = null">
      <div v-if="confirmDel" class="glass glass-strong pa-5">
        <div class="dh">ลบ {{ confirmDel.name }}?</div>
        <p class="muted">อุปกรณ์ {{ confirmDel.devices ?? 0 }} ชิ้นที่ต่อผ่านตัวเชื่อมนี้จะถูกนำออกจากบ้านด้วย (อุปกรณ์จริงไม่ได้รับผลกระทบ)</p>
        <div class="d-flex justify-end ga-2"><v-btn variant="text" @click="confirmDel = null">ยกเลิก</v-btn><v-btn color="error" @click="remove">ลบ</v-btn></div>
      </div>
    </v-dialog>

    <v-snackbar :model-value="!!toast" :timeout="2500" color="surface" @update:model-value="toast = ''">{{ toast }}</v-snackbar>
  </div>
</template>

<style scoped>
.wrap { max-width: 980px; margin: 0 auto; }
.h { font-size: 24px; margin: 0; }
.sec { font-weight: 700; font-size: 15px; margin-bottom: 10px; color: rgba(var(--text-rgb), 0.85); }
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 12px; }
.card { padding: 16px; border-radius: 20px; }
.pick { display: block; width: 100%; border: 1px solid var(--glass-border); color: var(--text); font: inherit; cursor: pointer; text-align: left; transition: transform 0.15s, border-color 0.15s; }
.pick:hover { transform: translateY(-2px); border-color: rgba(var(--brand-rgb), 0.5); }
.ic { width: 44px; height: 44px; flex: none; border-radius: 14px; display: grid; place-items: center; background: rgba(255,255,255,.1); border: 1px solid rgba(255,255,255,.16); color: var(--brand-2); }
.nm { font-weight: 700; }
.grow { flex: 1; }
.min-w-0 { min-width: 0; }
.st { font-size: 12px; padding: 3px 10px; border-radius: 999px; white-space: nowrap; }
.st.ok { background: rgba(127, 224, 176, 0.14); color: var(--ok-text); }
.st.bad { background: rgba(255, 122, 138, 0.14); color: var(--bad-text); }
.st.info { background: rgba(141, 216, 232, 0.14); color: var(--info-text); }
.acts { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-top: 12px; }
.note { display: flex; gap: 8px; align-items: center; padding: 10px 12px; border-radius: 14px; font-size: 13px; background: rgba(141, 216, 232, 0.1); color: var(--info-text); }
.err { color: var(--bad-text); }
.dh { font-size: 18px; font-weight: 700; margin-bottom: 12px; }
.kv { display: grid; grid-template-columns: 130px 1fr auto; align-items: center; gap: 8px; padding: 6px 0; border-bottom: 1px solid var(--glass-border); font-size: 13px; }
.kv code, .muted code { word-break: break-all; font-size: 12px; padding: 2px 6px; border-radius: 6px; background: rgba(var(--text-rgb), 0.07); }
.disc { max-height: 86vh; display: flex; flex-direction: column; }
.dlist { overflow: auto; display: flex; flex-direction: column; gap: 4px; }
.drow { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 12px; background: rgba(var(--text-rgb), 0.03); flex-wrap: wrap; }
.drow.done { opacity: 0.55; }
.drow :deep(.v-selection-control) { flex: none; }
.inp { width: 100%; background: transparent; border: 0; border-bottom: 1px dashed transparent; color: var(--text); font: inherit; font-weight: 600; padding: 2px 0; }
.inp:focus { outline: none; border-bottom-color: rgba(var(--brand-rgb), 0.6); }
.ell { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sel { background: rgba(var(--panel-rgb), 0.6); color: var(--text); border: 1px solid var(--glass-border); border-radius: 10px; padding: 6px 8px; font: inherit; font-size: 13px; max-width: 170px; }
.apps { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px; }
.app { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 16px; border-radius: 20px; border: 1px solid var(--glass-border); color: var(--text); font: inherit; text-align: left; cursor: pointer; transition: transform 0.15s, border-color 0.15s; }
.app:hover { transform: translateY(-2px); border-color: rgba(var(--brand-rgb), 0.5); }
.app-ic { width: 48px; height: 48px; border-radius: 15px; display: grid; place-items: center; flex: none; }
.app-t { font-weight: 700; margin-top: 4px; }
.app-s { font-size: 13px; line-height: 1.4; }
.adv :deep(.v-expansion-panel) { background: var(--glass) !important; color: var(--text); border-radius: 20px !important; }
.steps { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 12px; }
.steps li { display: flex; gap: 12px; align-items: flex-start; line-height: 1.5; }
.num { width: 28px; height: 28px; flex: none; border-radius: 50%; display: grid; place-items: center; font-weight: 700; font-size: 14px; background: rgba(var(--brand-rgb), 0.18); color: var(--brand); }
.code-in { width: 100%; text-align: center; font-size: 36px; font-weight: 800; letter-spacing: 6px; padding: 12px; border-radius: 16px; border: 1px solid var(--glass-border); background: rgba(var(--text-rgb), 0.05); color: var(--text); font-family: ui-monospace, monospace; }
.code-in:focus { outline: 2px solid rgba(var(--brand-rgb), 0.6); }
@media (max-width: 600px) { .apps { grid-template-columns: 1fr 1fr; } .app { padding: 12px; } }
@media (max-width: 600px) { .kv { grid-template-columns: 1fr auto; } .kv span { grid-column: 1 / -1; } .drow .sel { flex: 1; max-width: none; } }
.native-find { display: flex; align-items: center; gap: 14px; width: 100%; padding: 16px; border-radius: 20px; text-align: left; cursor: pointer; }
.native-find:hover { border-color: rgba(var(--brand-rgb), .5); }
</style>
