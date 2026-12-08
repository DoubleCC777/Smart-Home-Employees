<script setup>
import { ref, onMounted, onBeforeUnmount, computed, watch, nextTick } from "vue";
import { get, put, post } from "../../api.js";
import { dateTime, eventStyle, CHANNEL, SEVERITY } from "../../lib/format.js";
import { toast } from "../../lib/toast.js";
import { useServerTable } from "../../lib/useServerTable.js";
import PageHead from "../../components/PageHead.vue";
import StatCard from "../../components/StatCard.vue";

const tab = ref("channels");
const s = ref(null);
const stats = ref(null);
const templates = ref([]);
const check = ref(null);
const busy = ref("");
const tplDlg = ref(false);
const tf = ref({});
const filters = ref({ channel: null, ok: null });
const log = useServerTable("/admin/notifications/log", filters, { size: 10 });
const webhook = computed(
  () => `${s.value?.app.publicUrl || location.origin}/api/webhooks/line`,
);
async function load() {
  [s.value, stats.value, templates.value] = await Promise.all([
    get("/admin/settings"),
    get("/admin/notifications/stats"),
    get("/admin/notifications/templates"),
  ]);
}
async function saveSection(sec) {
  busy.value = sec;
  try {
    s.value = await put(`/admin/settings/${sec}`, s.value[sec]);
    toast.ok("บันทึกแล้ว");
  } catch (e) {
    toast.err(e);
  } finally {
    busy.value = "";
  }
}
async function checkLine() {
  busy.value = "check";
  try {
    check.value = await post("/admin/notifications/line/check");
  } catch (e) {
    toast.err(e);
  } finally {
    busy.value = "";
  }
}
async function regen() {
  s.value = await post("/admin/settings/push/regenerate");
  toast.ok("สร้างคีย์ใหม่แล้ว — ผู้ใช้ต้องเปิดแจ้งเตือนบนอุปกรณ์ใหม่อีกครั้ง");
}
function editTpl(t) {
  tf.value = { ...t };
  tplDlg.value = true;
}
async function saveTpl() {
  try {
    await put(
      `/admin/notifications/templates/${tf.value.event_type}`,
      tf.value,
    );
    toast.ok("บันทึกเทมเพลตแล้ว");
    tplDlg.value = false;
    templates.value = await get("/admin/notifications/templates");
  } catch (e) {
    toast.err(e);
  }
}
const preview = (t) =>
  t
    .replace(/\{house\}/g, "เดอะ กรีนเนอรี่ บางนา A-07")
    .replace(/\{camera\}/g, "ประตูหน้าบ้าน")
    .replace(/\{minutes\}/g, "4")
    .replace(/\{time\}/g, "25 พ.ย. 69 22:41")
    .replace(/\{member\}/g, "คุณมาลี")
    .replace(/\{mode\}/g, "ไม่อยู่บ้าน")
    .replace(/\{reason\}/g, "ทุกคนออกจากบ้าน")
    .replace(/\{kwh\}/g, "38")
    .replace(/\{pct\}/g, "52")
    .replace(/\{baht\}/g, "2,450")
    .replace(/\{channel\}/g, "LINE");
const copy = async (t) => {
  await navigator.clipboard.writeText(t);
  toast.ok("คัดลอกแล้ว");
};
onMounted(load);

// บันทึกการส่ง: วัดที่ว่างจริงบนจอ แล้วตั้งความสูงแถวให้ 10 แถว + ปุ่มเปลี่ยนหน้า เต็มจอพอดีทุกขนาดจอ
const logCard = ref(null);
function fitLog() {
  const el = logCard.value?.$el; if (!el) return;
  if (!el.querySelector('.log-fit tbody')) return; // เลือกแสดงเกิน 10 แถว = เลื่อนดูในตารางตามปกติ
  const n = el.querySelectorAll('tbody tr').length || 1;
  const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
  if (!el.offsetParent) return;
  // ตั้งแถวสูงไว้ก่อน (การ์ดล้นจอแน่นอน) แล้ววัดว่าขอบล่างการ์ดเกินจุดที่ต้องการ (เหนือขอบจอ 16) เท่าไร หักออกเฉลี่ยทุกแถว -> พอดีจอเป๊ะ
  let row = 80;
  el.style.setProperty('--log-row', `${row}px`);
  const over = (el.getBoundingClientRect().bottom + window.scrollY - window.innerHeight) / z + 16;
  row = Math.max(28, Math.min(64, Math.floor(row - over / n)));
  el.style.setProperty('--log-row', `${row}px`);
}
// วัดซ้ำหลังภาพเลื่อนเปลี่ยนแท็บจบ (ระหว่างเลื่อน ความสูงหน้ายังไม่นิ่ง)
const refit = () => nextTick(() => { setTimeout(fitLog, 60); setTimeout(fitLog, 450); });
watch([tab, () => log.items.value], refit);
// วัดใหม่ทุกครั้งที่ขนาดการ์ด/หน้าเปลี่ยน (เปลี่ยนแท็บ โหลดข้อมูล ย่อขยายหน้าต่าง) — ค่าเดิมซ้ำจะหยุดเอง ไม่วนไม่รู้จบ
let ro;
onMounted(() => { window.addEventListener('resize', refit); ro = new ResizeObserver(() => requestAnimationFrame(fitLog)); });
watch(logCard, (c, old) => { if (old?.$el) ro?.unobserve(old.$el); if (c?.$el) ro?.observe(c.$el); });
onBeforeUnmount(() => { window.removeEventListener('resize', refit); ro?.disconnect(); });
const logHeaders = [
  { title: "เวลา", key: "at", sortable: false },
  { title: "ผู้รับ", key: "user", sortable: false },
  { title: "เหตุการณ์", key: "label", sortable: false },
  { title: "ผลการส่ง", key: "deliveries", sortable: false },
];
</script>
<template>
  <PageHead
    class="tight-head"
    title="ระบบแจ้งเตือน"
    sub="ตั้งค่า LINE Official Account และ Web Push · แก้ข้อความแจ้งเตือน · ตรวจผลการส่ง"
  />
  <v-row v-if="stats" class="stats-compact">
    <v-col
      v-for="(v, k) in {
        inapp: stats.last7d.inapp,
        push: stats.last7d.push,
        line: stats.last7d.line,
      }"
      :key="k"
      cols="6"
      md="3"
    >
      <StatCard
        :icon="CHANNEL[k][1]"
        :label="`${CHANNEL[k][0]} (7 วัน)`"
        :value="k === 'inapp' ? '—' : v?.sent || 0"
        :sub="
          k === 'inapp'
            ? 'บันทึกในกล่องแจ้งเตือนเสมอ'
            : `ไม่สำเร็จ ${v?.failed || 0}`
        "
      />
    </v-col>
    <v-col cols="6" md="3"
      ><StatCard
        icon="mdi-account-check"
        label="ผู้ใช้ที่เชื่อม LINE / อุปกรณ์ Push"
        :value="`${stats.lineLinked} / ${stats.pushDevices}`"
        color="#3ddc97"
    /></v-col>
  </v-row>
  <!-- แถวแท็บ · แท็บบันทึกการส่งมีตัวกรองอยู่แถวเดียวกัน (ประหยัดความสูง ให้ตารางอยู่ในจอเดียว) -->
  <div class="d-flex align-center flex-wrap ga-3 my-2">
    <v-tabs v-model="tab" color="primary" class="flex-grow-1"
      ><v-tab value="channels">ช่องทาง</v-tab
      ><v-tab value="templates">ข้อความแจ้งเตือน</v-tab
      ><v-tab value="log">บันทึกการส่ง</v-tab></v-tabs
    >
    <template v-if="tab === 'log'">
      <v-select v-model="filters.channel" :items="[{ title: 'Push', value: 'push' }, { title: 'LINE', value: 'line' }]"
        label="ช่องทาง" clearable density="compact" hide-details class="log-filter" />
      <v-select v-model="filters.ok" :items="[{ title: 'สำเร็จ', value: 'true' }, { title: 'ไม่สำเร็จ', value: 'false' }]"
        label="ผล" clearable density="compact" hide-details class="log-filter" />
      <v-icon icon="mdi-shield-lock-outline" size="20" style="opacity: 0.55" title="แสดงเฉพาะผลการส่ง ไม่แสดงเนื้อหาข้อความ เพื่อความเป็นส่วนตัวของลูกบ้าน" />
    </template>
  </div>

  <v-window v-if="s" v-model="tab" :transition="false" :reverse-transition="false">
    <v-window-item value="channels">
      <!-- จัดให้อยู่ในจอเดียว: ช่องกรอกแบบกระชับ 2 คอลัมน์ · วิธีตั้งค่าเป็นตัวเล็ก -->
      <v-row dense class="ch-grid">
        <v-col cols="12" md="7">
          <v-card class="pa-4 h-100">
            <div class="section-title mb-2">
              <v-icon icon="mdi-chat" color="success" />LINE Messaging API<v-spacer /><v-switch
                v-model="s.line.enabled" color="success" hide-details density="compact" label="เปิดใช้งาน" />
            </div>
            <ol class="ch-steps text-caption mb-4 pl-5">
              <li>สร้าง LINE Official Account และเปิด Messaging API ที่ LINE Developers Console</li>
              <li>คัดลอก Channel secret และออก Channel access token (long-lived) มาใส่ด้านล่าง</li>
              <li>ตั้ง Webhook URL เป็นลิงก์ด้านล่าง แล้วกด Verify และเปิด "Use webhook" (ต้องเป็น https สาธารณะ)</li>
              <li>ผู้ใช้กด "เชื่อมบัญชี LINE" ในเมนูบัญชี แล้วส่งรหัส 6 หลักให้ OA</li>
            </ol>
            <v-row dense class="f-gap">
              <v-col cols="12" md="6"><v-text-field v-model="s.line.channelToken" label="Channel access token" type="password" autocomplete="new-password" density="compact" hide-details /></v-col>
              <v-col cols="12" md="6"><v-text-field v-model="s.line.channelSecret" label="Channel secret" type="password" autocomplete="new-password" density="compact" hide-details /></v-col>
              <v-col cols="12" md="6"><v-text-field v-model="s.line.basicId" label="LINE ID ของ OA (เช่น @smarthome)" density="compact" hide-details /></v-col>
              <v-col cols="12" md="6" class="d-flex ga-2">
                <v-text-field :model-value="webhook" label="Webhook URL" readonly density="compact" hide-details />
                <v-btn icon="mdi-content-copy" variant="tonal" size="small" class="align-self-center" @click="copy(webhook)" />
              </v-col>
            </v-row>
            <div class="d-flex flex-wrap align-center ga-2 mt-3">
              <v-btn color="primary" variant="elevated" :loading="busy === 'line'" @click="saveSection('line')">บันทึก</v-btn>
              <v-btn variant="tonal" :loading="busy === 'check'" prepend-icon="mdi-connection" @click="checkLine">ทดสอบการเชื่อมต่อ</v-btn>
            </div>
            <v-alert v-if="check" :type="check.ok ? 'success' : 'error'" variant="tonal" density="compact" class="mt-2">{{
              check.ok ? `เชื่อมต่อสำเร็จ: ${check.displayName} (${check.basicId})` : check.error }}</v-alert>
            <div class="text-caption mt-2" style="opacity: 0.55">
              หมายเหตุ: LINE Notify ยุติบริการแล้ว ระบบนี้ใช้ Messaging API (push message) ซึ่งมีโควตาข้อความตามแผนของ OA
            </div>
          </v-card>
        </v-col>
        <v-col cols="12" md="5" class="d-flex flex-column ga-2">
          <v-card class="pa-4">
            <div class="section-title mb-2">
              <v-icon icon="mdi-cellphone-message" color="info" />Web Push (VAPID)<v-spacer /><v-switch
                v-model="s.push.enabled" color="info" hide-details density="compact" label="เปิดใช้งาน" />
            </div>
            <v-row dense class="f-gap">
              <v-col cols="7"><v-text-field v-model="s.push.subject" label="อีเมลผู้ดูแล (mailto:)" density="compact" hide-details /></v-col>
              <v-col cols="5"><v-text-field :model-value="s.push.privateKey" label="Private key" readonly density="compact" hide-details /></v-col>
              <v-col cols="12"><v-textarea :model-value="s.push.publicKey" label="Public key" rows="2" no-resize readonly density="compact" hide-details class="key-text" /></v-col>
            </v-row>
            <div class="d-flex align-center ga-2 mt-3">
              <v-btn color="primary" variant="elevated" :loading="busy === 'push'" @click="saveSection('push')">บันทึก</v-btn>
              <v-btn variant="text" color="warning" @click="regen">สร้างคีย์ใหม่</v-btn>
            </div>
            <div class="text-caption mt-2" style="opacity: 0.55">
              Push ใช้ได้เมื่อเปิดเว็บผ่าน https (หรือ localhost) · บน iPhone ต้องเพิ่มเว็บไปที่หน้าจอโฮมก่อน
            </div>
          </v-card>
          <v-card class="pa-4 flex-grow-1">
            <div class="section-title mb-2">
              <v-icon icon="mdi-web" color="secondary" />ลิงก์ในข้อความแจ้งเตือน
            </div>
            <div class="d-flex ga-2 align-center">
              <v-text-field v-model="s.app.publicUrl" label="URL สาธารณะของระบบ" placeholder="https://smarthome.example.com" density="compact" hide-details />
              <v-btn variant="tonal" :loading="busy === 'app'" @click="saveSection('app')">บันทึก</v-btn>
            </div>
          </v-card>
        </v-col>
      </v-row>
    </v-window-item>

    <v-window-item value="templates">
      <!-- แสดงเป็นการ์ดเล็ก 3 คอลัมน์ ให้ทุกข้อความอยู่ในจอเดียว · กดที่การ์ดเพื่อแก้ไข -->
      <div class="tpl-grid">
        <v-card
          v-for="t in templates"
          :key="t.event_type"
          class="tpl-card"
          :class="{ off: !t.enabled }"
          @click="editTpl(t)"
        >
          <div
            class="tpl-ico"
            :style="{ color: eventStyle(t.event_type).color, background: `${eventStyle(t.event_type).color}22` }"
          >
            <v-icon :icon="eventStyle(t.event_type).icon" size="20" />
          </div>
          <div class="tpl-text">
            <div class="tpl-label">{{ t.label }}</div>
            <div class="tpl-title">{{ t.title }}</div>
          </div>
          <div class="tpl-meta">
            <v-chip
              size="x-small"
              :color="SEVERITY[t.severity][1]"
              variant="tonal"
              >{{ SEVERITY[t.severity][0] }}</v-chip
            >
            <v-chip
              size="x-small"
              :color="t.enabled ? 'success' : 'grey'"
              variant="tonal"
              >{{ t.enabled ? "เปิด" : "ปิด" }}</v-chip
            >
          </div>
          <v-icon icon="mdi-pencil" size="18" class="tpl-edit" />
        </v-card>
      </div>
    </v-window-item>

    <v-window-item value="log">
      <v-card ref="logCard" class="pa-4 log-card">
        <v-data-table-server
          :class="['log-table', { 'log-fit': log.items.value.length <= 10 }]"
          :headers="logHeaders"
          :items="log.items.value"
          :items-length="log.total.value"
          :loading="log.loading.value"
          :items-per-page="log.options.value.itemsPerPage"
          :page="log.options.value.page"
          :items-per-page-options="[10, 20, 50, 100]"
          density="compact"
          @update:options="log.load"
        >
          <template #item.at="{ item }">{{ dateTime(item.at) }}</template>
          <template #item.label="{ item }"
            ><v-icon
              :icon="eventStyle(item.type).icon"
              :color="eventStyle(item.type).color"
              size="22"
              class="mr-2"
            />{{ item.label }}</template
          >
          <template #item.deliveries="{ item }"
            ><v-chip
              v-for="d in item.deliveries"
              :key="d.channel"
              class="mr-1"
              :color="d.ok ? 'success' : 'error'"
              variant="tonal"
              size="small"
              :prepend-icon="CHANNEL[d.channel]?.[1]"
              :title="d.error || ''"
              >{{ CHANNEL[d.channel]?.[0]
              }}{{ d.ok ? "" : `: ${d.error}` }}</v-chip
            ></template
          >
        </v-data-table-server>
      </v-card>
    </v-window-item>
  </v-window>

  <v-dialog v-model="tplDlg" max-width="620">
    <v-card class="pa-5">
      <div class="text-h6 font-weight-bold mb-4">ข้อความ: {{ tf.label }}</div>
      <div class="d-flex flex-column ga-5">
        <v-text-field v-model="tf.title" label="หัวข้อ" />
        <v-textarea v-model="tf.body" label="ข้อความ" rows="3" />
        <div class="d-flex ga-3">
          <v-select
            v-model="tf.severity"
            :items="
              Object.entries(SEVERITY).map(([k, v]) => ({
                title: v[0],
                value: k,
              }))
            "
            label="ความสำคัญ"
          /><v-switch
            v-model="tf.enabled"
            label="ส่งแจ้งเตือน"
            color="primary"
            hide-details
          />
        </div>
      </div>
      <div class="text-caption mt-3" style="opacity: 0.65">
        ตัวแปร: {house} {camera} {minutes} {time} {member} {mode} {reason} {kwh}
        {pct}
      </div>
      <v-card variant="tonal" class="pa-3 mt-3"
        ><div class="text-caption" style="opacity: 0.6">ตัวอย่าง</div>
        <div class="font-weight-bold">{{ preview(tf.title || "") }}</div>
        <div class="text-body-2">{{ preview(tf.body || "") }}</div></v-card
      >
      <div class="d-flex ga-2 mt-5">
        <v-btn
          variant="text"
          @click="
            tf.title = tf.default.title;
            tf.body = tf.default.body;
          "
          >คืนค่าเริ่มต้น</v-btn
        ><v-spacer /><v-btn variant="text" @click="tplDlg = false">ยกเลิก</v-btn
        ><v-btn color="primary" variant="elevated" @click="saveTpl"
          >บันทึก</v-btn
        >
      </div>
    </v-card>
  </v-dialog>
</template>

<style scoped>
/* ชื่อช่องที่ลอยอยู่บนกรอบ (ตอนมีค่าแล้ว) ใหญ่ขึ้น อ่านง่าย — ปกติ Vuetify ย่อเหลือ 0.75 */
.tpl-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
@media (max-width: 1279px) {
  .tpl-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 700px) {
  .tpl-grid { grid-template-columns: 1fr; }
}
.tpl-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  cursor: pointer;
}
.tpl-card.off { opacity: 0.55; }
.tpl-ico {
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.tpl-text { flex: 1; min-width: 0; }
.tpl-label { font-weight: 600; font-size: 0.95rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tpl-title { font-size: 0.8rem; opacity: 0.6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tpl-meta { flex: none; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
.tpl-edit { flex: none; opacity: 0.45; }
.tpl-card:hover .tpl-edit { opacity: 1; }
/* บันทึกการส่ง: ยืดกรอบลงเกือบถึงขอบจอล่าง และให้ 10 แถวพอดีจอ (ความสูงแถวคิดจากความสูงจอ) */
.log-filter { flex: 0 0 170px; }
/* กินระยะเว้นล่างของหน้า (40) ให้เหลือ 16 เท่าระยะห่างอื่นๆ — fitLog() คิดขอบล่างการ์ดที่ 16 จากขอบจอ */
.log-card { margin-bottom: -24px; }
.log-fit :deep(.v-data-table__td) {
  height: var(--log-row, 36px) !important; /* ตั้งโดย fitLog() */
}
.log-table :deep(.v-data-table__th) {
  font-size: 0.85rem;
  font-weight: 600;
  height: 38px !important;
}
.log-table :deep(.v-data-table__td) {
  font-size: 1rem;
}
.log-table :deep(.v-chip) {
  font-size: 0.82rem;
  font-weight: 600;
}
/* การ์ดตัวเลขแบบเตี้ยลง ให้เนื้อหาแท็บด้านล่างอยู่ในจอเดียว */
.stats-compact > .v-col { padding-top: 6px; padding-bottom: 6px; }
.stats-compact :deep(.stat) { padding: 14px 18px !important; }
.stats-compact :deep(.stat .top) { margin-bottom: 6px; }
.stats-compact :deep(.stat .ico) { width: 30px; height: 30px; }
.tight-head {
  margin-bottom: 12px !important;
}
:deep(.v-field-label--floating) {
  --v-field-label-scale: 0.88em;
  font-weight: 500;
}
</style>
