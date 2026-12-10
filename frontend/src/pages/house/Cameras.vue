<script setup>
import { ref, inject, onMounted, onBeforeUnmount, computed, watch } from "vue";
import { get, post, put, delWithPin, auth } from "../../api.js";
import { ago, dateTime, DEVICE } from "../../lib/format.js";
import { toast } from "../../lib/toast.js";
import Confirm from "../../components/Confirm.vue";
import PinDialog from "../../components/PinDialog.vue";
import { useLiveDevices } from "../../lib/realtime.js";

const { id, role } = inject("house");
const devices = ref([]);
const sub = ref(null);
const rules = ref(null);
const dlg = ref(false);
const form = ref({});
const saving = ref(false);
const removing = ref(null);
const canEdit = computed(() => role.value === "owner");
// ควบคุมอุปกรณ์: เจ้าของบ้านและลูกบ้านเท่านั้น (ผู้เข้าชั่วคราวดูอย่างเดียว)
const canControl = computed(() => ["owner", "member"].includes(role.value));
// ชนิดที่สั่งเปิด-ปิด/ล็อกได้ — เลือกได้ว่าจะมีปุ่มในกรอบ "ควบคุมอุปกรณ์" หรือไม่
const CONTROL_KINDS = ["light", "switch", "lock", "siren", "ac", "fan", "curtain", "pump", "heater", "gate"];

// กรอบควบคุม: แบ่งหมวดให้หาง่าย + เลื่อนซ้าย-ขวาได้ (2 แถว)
const CTL_GROUPS = [
  { key: "all", label: "ทั้งหมด", icon: "mdi-view-grid-outline" },
  { key: "on", label: "เปิดอยู่", icon: "mdi-power" },
  { key: "light", label: "ไฟ", icon: "mdi-lightbulb-outline", kinds: ["light"] },
  { key: "climate", label: "แอร์ · พัดลม · น้ำอุ่น", icon: "mdi-air-conditioner", kinds: ["ac", "fan", "heater"] },
  { key: "security", label: "ประตู · ความปลอดภัย", icon: "mdi-shield-home-outline", kinds: ["lock", "gate", "siren"] },
  { key: "other", label: "เครื่องใช้อื่น", icon: "mdi-power-plug-outline", kinds: ["switch", "curtain", "pump"] },
];
const ctlFilter = ref("all");
const inGroup = (g, d) => (g.key === "all" ? true : g.key === "on" ? isOn(d) : g.kinds.includes(d.kind));
const ctlGroups = computed(() =>
  CTL_GROUPS.map((g) => ({ ...g, n: controllables.value.filter((d) => inGroup(g, d)).length }))
    .filter((g) => g.key === "all" || g.key === "on" || g.n > 0),
);
const shownCtl = computed(() => {
  const g = CTL_GROUPS.find((x) => x.key === ctlFilter.value) || CTL_GROUPS[0];
  return controllables.value.filter((d) => inGroup(g, d));
});
const onCount = computed(() => controllables.value.filter((d) => isOn(d)).length);
const strip = ref(null);
const canScroll = ref({ l: false, r: false });
function updScroll() {
  const s = strip.value;
  if (!s) return;
  canScroll.value = { l: s.scrollLeft > 4, r: s.scrollLeft + s.clientWidth < s.scrollWidth - 4 };
}
function slide(dir) {
  strip.value?.scrollBy({ left: dir * strip.value.clientWidth * 0.9, behavior: "smooth" });
}
onMounted(() => { window.addEventListener("resize", updScroll); setTimeout(updScroll, 400); });
onBeforeUnmount(() => window.removeEventListener("resize", updScroll));
const controllables = computed(() =>
  devices.value.filter((d) =>
    CONTROL_KINDS.includes(d.kind) && d.show_control !== false,
  ).sort((a, b) => (b.kind === "lock") - (a.kind === "lock")), // กลอนประตูอยู่ใบแรกเสมอ (ทุกหมวด)
);
watch(ctlFilter, () => { strip.value?.scrollTo({ left: 0 }); setTimeout(updScroll, 50); });
watch(() => shownCtl.value.length, () => setTimeout(updScroll, 50));
const sending = ref("");
const confirmCmd = ref(null);
// ต้องกดยืนยันก่อน: เปิดไซเรนเท่านั้น (ปลดล็อกประตูกดได้ทันที)
const NEEDS_CONFIRM = (d, action) => d.kind === "siren" && action === "on";
function isOn(d) {
  return d.kind === "lock" ? d.state?.locked === true : d.state?.on === true;
}
// ไฟ/ปลั๊ก/ไซเรน: สั่งปิด = ออฟไลน์ทั้งระบบ (หลังบ้านเปลี่ยนสถานะให้) · ยังสั่งเปิดกลับได้
const POWER_KINDS = ["light", "switch", "siren", "ac", "fan", "curtain", "pump", "heater", "gate"];
// กลอนประตู: ล็อกอยู่ (ประตูปิด) = ออนไลน์ · ไม่ได้ล็อก = ออฟไลน์ (ยังกดล็อกได้)
const poweredOff = (d) =>
  (POWER_KINDS.includes(d.kind) && d.state?.on !== true) ||
  (d.kind === "lock" && d.state?.locked !== true);
const usable = (d) => d.status === "online" || poweredOff(d);
// โซนของอุปกรณ์ในการ์ดควบคุม — ชื่อ+โซนซ้ำกัน (เช่น ไฟห้องนั่งเล่น 2 ดวง) ต่อท้ายรุ่นหรือ Serial ให้แยกได้
function placeLabel(d) {
  const zone = d.location || "ไม่ระบุโซน";
  const twins = devices.value.filter(
    (x) => x.name === d.name && (x.location || "") === (d.location || ""),
  );
  if (twins.length < 2) return zone;
  const tag = d.model || d.serial || `ตัวที่ ${twins.indexOf(d) + 1}`;
  return `${zone} · ${tag}`;
}
function toggleAction(d) {
  return d.kind === "lock"
    ? isOn(d)
      ? "unlock"
      : "lock"
    : isOn(d)
      ? "off"
      : "on";
}
function tryCommand(d) {
  const action = toggleAction(d);
  if (NEEDS_CONFIRM(d, action)) confirmCmd.value = { d, action };
  else sendCommand(d, action);
}
async function sendCommand(d, action) {
  sending.value = d.id;
  confirmCmd.value = null;
  try {
    const r = await post(`/devices/${d.id}/command`, { action });
    if (r.status === "pending") {
      toast.ok("ส่งคำสั่งแล้ว รออุปกรณ์ตอบรับ…");
      for (let i = 0; i < 6; i++) {
        await new Promise((ok) => setTimeout(ok, 2000));
        await load();
        const cur = devices.value.find((x) => x.id === d.id);
        if (cur && JSON.stringify(cur.state) !== JSON.stringify(d.state)) break;
      }
    } else if (r.status === "failed")
      toast.err(new Error(r.result || "อุปกรณ์ทำงานไม่สำเร็จ"));
    else {
      toast.ok("สั่งงานสำเร็จ");
      await load();
    }
  } catch (e) {
    toast.err(e);
  } finally {
    sending.value = "";
  }
}
const ACT_TH = { on: "เปิด", off: "ปิด", lock: "ล็อก", unlock: "ปลดล็อก" };
const cams = computed(
  () =>
    devices.value.filter((d) => ["camera", "doorbell"].includes(d.kind)).length,
);
async function load() {
  [devices.value, sub.value, rules.value] = await Promise.all([
    get(`/houses/${id}/devices`),
    get(`/houses/${id}/subscription`),
    get(`/houses/${id}/rules`),
  ]);
  rules.value.active_from = String(rules.value.active_from).slice(0, 5);
  rules.value.active_to = String(rules.value.active_to).slice(0, 5);
}
// ช่องที่ต้องกรอก: เตือนเป็นสีแดงหลังกดบันทึก และบอกในแจ้งเตือนว่าขาดช่องไหน
const REQUIRED = [["name", "ชื่ออุปกรณ์"], ["location", "ตำแหน่งติดตั้ง"]];
const tried = ref(false);
const missing = computed(() => REQUIRED.filter(([k]) => !String(form.value?.[k] || "").trim()).map(([, t]) => t));
const errOf = (k, t) => (tried.value && !String(form.value?.[k] || "").trim() ? [`กรุณากรอก${t}`] : []);
function edit(d) {
  check.value = null;
  tried.value = false;
  form.value = d
    ? { ...d }
    : {
        kind: "camera",
        name: "",
        location: "",
        model: "",
        serial: "",
        ip: "",
        stream_url: "",
        show_control: true,
      };
  dlg.value = true;
}
async function save() {
  tried.value = true;
  if (missing.value.length) { toast.err(`กรุณากรอก: ${missing.value.join(", ")}`); return; }
  saving.value = true;
  try {
    const d = form.value.id
      ? await put(`/devices/${form.value.id}`, form.value)
      : await post(`/houses/${id}/devices`, form.value);
    await load();
    const cur = devices.value.find((x) => x.id === (d?.id || form.value.id));
    // เพิ่มใหม่ หรือแก้ไขอุปกรณ์ที่ยังออฟไลน์ → ตรวจว่าเชื่อมต่อแล้วขึ้นออนไลน์จริง
    if (cur && cur.status !== "online") verify(cur);
    else {
      dlg.value = false;
      toast.ok("บันทึกอุปกรณ์แล้ว");
    }
  } catch (e) {
    toast.err(e);
  } finally {
    saving.value = false;
  }
}
// ตรวจการเชื่อมต่อ: ถามสถานะซ้ำทุก 3 วินาที สูงสุด 30 วินาที (โหมดเดโมจำลองให้ขึ้นออนไลน์ทันที)
const check = ref(null); // { name, state: 'wait' | 'ok' | 'fail', d }
let run = 0;
async function verify(d) {
  const me = ++run;
  check.value = { name: d.name, state: "wait", d };
  for (let i = 0; i < 10 && me === run; i++) {
    try {
      const r = await post(`/devices/${d.id}/connect`);
      if (r.online) {
        if (me === run) check.value.state = "ok";
        await load();
        return;
      }
    } catch (e) {
      toast.err(e);
      break;
    }
    await new Promise((ok) => setTimeout(ok, 3000));
  }
  if (me === run && check.value) check.value.state = "fail";
}
function closeCheck() {
  run++;
  dlg.value = false;
}
// กดที่สถานะ "ออฟไลน์" ในตาราง → ตรวจการเชื่อมต่อ/เปิดใช้งาน (กล่องเดียวกับตอนเพิ่มอุปกรณ์)
function activate(d) {
  dlg.value = true;
  verify(d);
}
function resetCheck() {
  run++;
  check.value = null;
}
// ลบอุปกรณ์: กดลบ → ยืนยัน → กรอก PIN (หลังบ้านตรวจ PIN จริง)
const pinOpen = ref(false);
const delTarget = ref(null);
function remove() {
  const d = removing.value;
  removing.value = null;
  if (!auth.user?.has_pin)
    return toast.err(
      new Error(
        'ต้องตั้ง PIN ก่อนจึงจะลบอุปกรณ์ได้ — ตั้งได้ที่หน้า "บัญชีและช่องทางแจ้งเตือน"',
      ),
    );
  delTarget.value = d;
  pinOpen.value = true;
}
async function removeWithPin(pin) {
  await delWithPin(`/devices/${delTarget.value.id}`, pin);
  toast.ok(`ลบ ${delTarget.value.name} แล้ว`);
  delTarget.value = null;
  await load();
}
async function saveRules() {
  try {
    rules.value = await put(`/houses/${id}/rules`, rules.value);
    toast.ok("บันทึกกฎตรวจจับแล้ว");
  } catch (e) {
    toast.err(e);
  }
}
// คอลัมน์รวบให้พอดีความกว้าง (ไม่เลื่อนซ้าย-ขวา): ชนิด+ตำแหน่งอยู่ใต้ชื่อ · Firmware อยู่ใต้ Serial
const headers = [
  { title: "อุปกรณ์", key: "name" },
  { title: "รุ่น / Serial", key: "model", width: "30%" },
  { title: "สถานะ", key: "status", width: 170 },
  { title: "ติดต่อล่าสุด", key: "last_seen", width: 120 },
  { title: "", key: "act", sortable: false, align: "end", width: 52 },
];
// แบ่งหน้า: ล็อกไว้หน้าละ 10 แถว
const page = ref(1);
const per = 10;
const pages = computed(() =>
  Math.max(1, Math.ceil(devices.value.length / per)),
);
// แถวว่างเติมหน้าสุดท้าย ให้กรอบสูงเท่าเดิมทุกหน้า
const fillRows = computed(() =>
  Math.max(
    0,
    per - Math.min(per, devices.value.length - (page.value - 1) * per),
  ),
);
watch(pages, () => {
  if (page.value > pages.value) page.value = pages.value;
});
onMounted(load);
// เปิด/ปิด ออนไลน์/ออฟไลน์ จากเครื่องไหนก็ตาม → อัปเดตทันทีไม่ต้องรีเฟรช
useLiveDevices(() => load(), id);
</script>

<template>
  <v-row>
    <v-col v-if="controllables.length" cols="12">
      <v-card class="pa-4">
        <div class="section-title px-1">
          <v-icon icon="mdi-remote" color="primary" />ควบคุมอุปกรณ์
          <span class="ctl-count">เปิดอยู่ {{ onCount }} จาก {{ controllables.length }}</span>
          <v-spacer />
          <v-btn icon="mdi-chevron-left" size="small" variant="tonal" :disabled="!canScroll.l" aria-label="เลื่อนซ้าย" @click="slide(-1)" />
          <v-btn icon="mdi-chevron-right" size="small" variant="tonal" class="ml-1" :disabled="!canScroll.r" aria-label="เลื่อนขวา" @click="slide(1)" />
        </div>
        <v-chip-group v-model="ctlFilter" mandatory selected-class="text-primary" class="mb-2">
          <v-chip v-for="g in ctlGroups" :key="g.key" :value="g.key" :prepend-icon="g.icon" size="small" variant="tonal" filter
            >{{ g.label }} <b class="ml-1">{{ g.key === "on" ? onCount : g.n }}</b></v-chip
          >
        </v-chip-group>
        <div v-if="!shownCtl.length" class="text-body-2 text-center py-6" style="opacity: 0.6">
          {{ ctlFilter === "on" ? "ไม่มีอุปกรณ์ที่เปิดอยู่" : "ไม่มีอุปกรณ์ในหมวดนี้" }}
        </div>
        <!-- เลื่อนซ้าย-ขวาได้ (ลาก/ปัด/ล้อเมาส์+Shift/ปุ่มลูกศร) · 2 แถว -->
        <div ref="strip" class="ctl-strip" :class="{ one: shownCtl.length <= 4 }" @scroll.passive="updScroll">
          <div
            v-for="d in shownCtl"
            :key="d.id"
            class="ctl-cell"
          >
            <v-card
              variant="tonal"
              :color="
                d.kind === 'lock'
                  ? isOn(d)
                    ? 'success'
                    : 'error'
                  : isOn(d)
                    ? 'primary'
                    : undefined
              "
              class="pa-3 d-flex align-center ga-3"
            >
              <v-icon
                :icon="
                  d.kind === 'lock'
                    ? isOn(d)
                      ? 'mdi-lock'
                      : 'mdi-lock-open-variant'
                    : DEVICE[d.kind][1]
                "
                size="28"
                :color="
                  d.kind === 'lock'
                    ? isOn(d)
                      ? 'success'
                      : 'warning'
                    : undefined
                "
              />
              <div class="mr-auto" style="min-width: 0">
                <div class="font-weight-bold text-truncate">{{ d.name }}</div>
                <!-- บอกโซน/ตำแหน่งเสมอ · ถ้าชื่อและโซนซ้ำกับอีกตัว ต่อท้ายด้วยรุ่น ให้แยกออกว่าตัวไหน -->
                <div class="ctl-zone text-truncate" :title="placeLabel(d)">
                  <v-icon icon="mdi-map-marker-outline" size="13" />{{ placeLabel(d) }}
                </div>
                <!-- แสดงแบบเดียวกันทุกการ์ด: สถานะการทำงาน · จุดสี + ออนไลน์/ออฟไลน์ (ตรงกับตารางอุปกรณ์ทั้งหมด) -->
                <div class="ctl-sub">
                  <span>{{
                    d.kind === "lock"
                      ? isOn(d)
                        ? "ล็อกอยู่"
                        : "ไม่ได้ล็อก"
                      : isOn(d)
                        ? "เปิดอยู่"
                        : "ปิดอยู่"
                  }}</span>
                  <span class="ctl-sep">·</span>
                  <span
                    class="ctl-dot"
                    :class="d.status === 'online' ? 'on' : 'off'"
                  />
                  <span
                    :class="d.status === 'online' ? 'text-success' : 'text-error'"
                    >{{
                      d.status === "online"
                        ? "ออนไลน์"
                        : poweredOff(d)
                          ? "ออฟไลน์"
                          : "ออฟไลน์ (ติดต่อไม่ได้)"
                    }}</span
                  >
                </div>
              </div>
              <v-btn
                v-if="d.kind === 'lock'"
                size="small"
                variant="elevated"
                :color="isOn(d) ? 'warning' : 'success'"
                :prepend-icon="isOn(d) ? 'mdi-lock-open-variant' : 'mdi-lock'"
                :loading="sending === d.id"
                :disabled="!canControl || !usable(d)"
                @click="tryCommand(d)"
                >{{ isOn(d) ? "ปลดล็อก" : "ล็อก" }}</v-btn
              >
              <v-switch
                v-else
                :model-value="isOn(d)"
                color="primary"
                hide-details
                density="compact"
                :loading="sending === d.id"
                :disabled="!canControl || !usable(d)"
                :aria-label="`สลับ ${d.name}`"
                @click.prevent="tryCommand(d)"
              />
            </v-card>
          </div>
        </div>
        <div v-if="!canControl" class="text-caption mt-2" style="opacity: 0.65">
          ผู้เข้าชั่วคราวดูสถานะได้อย่างเดียว
        </div>
      </v-card>
    </v-col>
    <v-col cols="12" lg="8">
      <v-card class="pa-3 dev-card">
        <div class="section-title px-1">
          <v-icon icon="mdi-devices" color="primary" />อุปกรณ์ทั้งหมด ({{
            devices.length
          }})<v-spacer />
          <span v-if="sub" class="text-caption mr-3" style="opacity: 0.7"
            >กล้อง {{ cams }}/{{ sub.camera_limit }} ตามแพ็กเกจ
            {{ sub.package }}</span
          >
          <v-btn
            v-if="canEdit"
            color="primary"
            variant="tonal"
            prepend-icon="mdi-plus"
            @click="edit()"
            >เพิ่มอุปกรณ์</v-btn
          >
        </div>
        <v-data-table
          v-model:page="page"
          :headers="headers"
          :items="devices"
          :items-per-page="per"
          hide-default-footer
          density="compact"
          class="dev-table"
        >
          <template #item.name="{ item }"
            ><div class="d-flex align-center ga-2" style="min-width: 0">
              <v-icon :icon="DEVICE[item.kind][1]" color="primary" />
              <div style="min-width: 0">
                <div class="font-weight-bold text-truncate">
                  {{ item.name }}
                </div>
                <div class="text-caption text-truncate" style="opacity: 0.6">
                  {{ DEVICE[item.kind][0]
                  }}{{ item.location ? ` · ${item.location}` : "" }}
                </div>
              </div>
            </div></template
          >
          <template #item.model="{ item }"
            ><div class="text-body-2 text-truncate">
              {{ item.model || "-" }}
            </div>
            <div class="text-caption text-truncate" style="opacity: 0.6">
              {{ [item.serial, item.firmware].filter(Boolean).join(" · ") }}
            </div></template
          >
          <template #item.status="{ item }">
            <v-chip
              v-if="item.status === 'online'"
              size="small"
              color="success"
              variant="tonal"
              >{{ item.kind === "lock" ? "ออนไลน์ · ล็อกอยู่" : "ออนไลน์" }}</v-chip
            >
            <!-- ปิดอยู่ (ถูกสั่งปิด) = ออฟไลน์ · กดเพื่อเปิด (เหมือนสวิตช์ด้านบน) -->
            <v-chip
              v-else-if="poweredOff(item) && canControl"
              size="small"
              color="error"
              variant="tonal"
              :prepend-icon="item.kind === 'lock' ? 'mdi-lock-open-variant' : 'mdi-power'"
              :title="item.kind === 'lock' ? 'ประตูไม่ได้ล็อก — กดเพื่อล็อก' : 'อุปกรณ์ถูกปิดอยู่ — กดเพื่อเปิด'"
              class="st-go"
              :disabled="sending === item.id"
              @click="tryCommand(item)"
              >{{ item.kind === "lock" ? "ออฟไลน์ · กดล็อก" : "ออฟไลน์ · กดเปิด" }}</v-chip
            >
            <v-chip
              v-else-if="poweredOff(item)"
              size="small"
              color="error"
              variant="tonal"
              >{{ item.kind === "lock" ? "ออฟไลน์ · ไม่ได้ล็อก" : "ออฟไลน์ · ปิดอยู่" }}</v-chip
            >
            <v-chip
              v-else-if="canEdit"
              size="small"
              color="error"
              variant="tonal"
              prepend-icon="mdi-power"
              title="กดเพื่อเชื่อมต่อและเปิดใช้งาน"
              class="st-go"
              @click="activate(item)"
              >ออฟไลน์ · เปิดใช้งาน</v-chip
            >
            <v-chip v-else size="small" color="error" variant="tonal"
              >ออฟไลน์</v-chip
            >
          </template>
          <template #item.last_seen="{ item }"
            ><span :title="dateTime(item.last_seen)">{{
              item.last_seen ? ago(item.last_seen) : "-"
            }}</span></template
          >
          <template #body.append
            ><tr v-for="n in fillRows" :key="'fill' + n" class="dev-fill">
              <td colspan="5" /></tr
          ></template>
          <template #item.act="{ item }"
            ><template v-if="canEdit"
              ><v-btn
                icon="mdi-delete"
                size="small"
                variant="text"
                color="error"
                @click="removing = item" /></template
          ></template>
        </v-data-table>
        <div class="dev-pager">
          <v-pagination
            v-if="pages > 1"
            v-model="page"
            :length="pages"
            density="compact"
            size="small"
            :total-visible="5"
          />
        </div>
      </v-card>
    </v-col>
    <v-col cols="12" lg="4">
      <v-card v-if="rules" class="pa-5">
        <div class="section-title">
          <v-icon
            icon="mdi-account-clock"
            color="primary"
          />กฎตรวจจับคนยืนหน้าบ้าน
        </div>
        <v-switch
          v-model="rules.enabled"
          label="เปิดการตรวจจับ"
          color="primary"
          hide-details
          :disabled="!canEdit"
        />
        <div class="mt-3 text-body-2">
          แจ้งเตือนเมื่อยืนนานเกิน
          <b>{{ Math.round((rules.dwell_seconds / 60) * 10) / 10 }} นาที</b>
        </div>
        <v-slider
          v-model="rules.dwell_seconds"
          :min="30"
          :max="900"
          :step="30"
          color="primary"
          hide-details
          :disabled="!canEdit"
        />
        <div class="text-body-2">
          ไม่แจ้งซ้ำภายใน <b>{{ rules.cooldown_minutes }} นาที</b>
        </div>
        <v-slider
          v-model="rules.cooldown_minutes"
          :min="1"
          :max="120"
          :step="1"
          color="primary"
          hide-details
          :disabled="!canEdit"
        />
        <v-row dense class="mt-2">
          <v-col cols="6"
            ><v-text-field
              v-model="rules.active_from"
              type="time"
              label="ทำงานตั้งแต่"
              :disabled="!canEdit"
          /></v-col>
          <v-col cols="6"
            ><v-text-field
              v-model="rules.active_to"
              type="time"
              label="ถึง"
              :disabled="!canEdit"
          /></v-col>
        </v-row>
        <div class="text-caption mt-2" style="opacity: 0.6">
          กฎนี้ส่งไปที่กล่อง Edge ที่บ้าน ซึ่งประมวลผลวิดีโอและส่งเหตุการณ์
          "คนยืนนาน" พร้อมภาพหน้าและคลิปมายังระบบ
        </div>
        <v-btn
          v-if="canEdit"
          class="mt-3"
          color="primary"
          variant="tonal"
          block
          @click="saveRules"
          >บันทึกกฎ</v-btn
        >
      </v-card>
    </v-col>
  </v-row>

  <v-dialog
    v-model="dlg"
    max-width="560"
    :persistent="!!check"
    @after-leave="resetCheck"
  >
    <v-card class="pa-5">
      <template v-if="check">
        <div class="text-center py-4">
          <v-progress-circular
            v-if="check.state === 'wait'"
            indeterminate
            color="primary"
            size="56"
            width="5"
          />
          <v-icon
            v-else-if="check.state === 'ok'"
            icon="mdi-check-circle"
            color="success"
            size="64"
          />
          <v-icon v-else icon="mdi-lan-disconnect" color="warning" size="64" />
          <div class="text-h6 font-weight-bold mt-3">
            {{
              check.state === "wait"
                ? "กำลังตรวจการเชื่อมต่อ…"
                : check.state === "ok"
                  ? "เชื่อมต่อสำเร็จ — ออนไลน์แล้ว"
                  : "ยังไม่พบสัญญาณจากอุปกรณ์"
            }}
          </div>
          <div class="text-body-2 mt-1" style="opacity: 0.7">
            <template v-if="check.state === 'wait'"
              >รอสัญญาณจาก {{ check.name }} (สูงสุด 30 วินาที)</template
            >
            <template v-else-if="check.state === 'ok'"
              >{{ check.name }} พร้อมใช้งาน</template
            >
            <template v-else
              >บันทึก {{ check.name }} ไว้แล้ว แต่ยังออฟไลน์ — ตรวจว่าเสียบไฟ
              ต่ออินเทอร์เน็ต และรุ่น/Serial ตรงกับเครื่องจริง
              แล้วลองใหม่</template
            >
          </div>
        </div>
        <div class="d-flex justify-end ga-2 mt-2">
          <v-btn
            v-if="check.state === 'fail'"
            variant="tonal"
            color="primary"
            prepend-icon="mdi-refresh"
            @click="verify(check.d)"
            >ลองอีกครั้ง</v-btn
          >
          <v-btn
            :color="check.state === 'ok' ? 'success' : undefined"
            :variant="check.state === 'ok' ? 'elevated' : 'text'"
            @click="closeCheck"
            >{{ check.state === "wait" ? "ปิด" : "เสร็จสิ้น" }}</v-btn
          >
        </div>
      </template>
      <template v-else>
        <div class="text-h6 font-weight-bold mb-4">
          {{ form.id ? "แก้ไขอุปกรณ์" : "เพิ่มอุปกรณ์" }}
        </div>
        <v-alert type="info" variant="tonal" density="compact" class="mb-4 text-body-2">
          ต้องกรอก: <b>ชื่ออุปกรณ์</b> และ <b>ตำแหน่งติดตั้ง</b> (ช่องที่มี *) — ช่องอื่นไม่บังคับ
        </v-alert>
        <v-row dense>
          <v-col cols="12" sm="6"
            ><v-select
              v-model="form.kind"
              :items="
                Object.entries(DEVICE).map(([k, v]) => ({
                  title: v[0],
                  value: k,
                }))
              "
              label="ชนิด"
              :disabled="!!form.id"
          /></v-col>
          <v-col cols="12" sm="6"
            ><v-text-field v-model="form.name" label="ชื่ออุปกรณ์ *" placeholder="เช่น ไฟห้องนั่งเล่น"
              persistent-placeholder :error-messages="errOf('name', 'ชื่ออุปกรณ์')"
          /></v-col>
          <v-col cols="12" sm="6"
            ><v-text-field
              v-model="form.location"
              label="ตำแหน่งติดตั้ง *"
              placeholder="เช่น ประตูหน้าบ้าน"
              persistent-placeholder
              :error-messages="errOf('location', 'ตำแหน่งติดตั้ง')"
          /></v-col>
          <v-col cols="12" sm="6"
            ><v-text-field v-model="form.model" label="รุ่น (ไม่บังคับ)"
          /></v-col>
          <v-col cols="12" sm="6"
            ><v-text-field v-model="form.serial" label="Serial (ไม่บังคับ)"
          /></v-col>
          <v-col cols="12" sm="6"
            ><v-text-field v-model="form.ip" label="IP ในบ้าน (ไม่บังคับ)"
          /></v-col>
          <v-col v-if="!form.id && CONTROL_KINDS.includes(form.kind)" cols="12">
            <!-- ล็อกเปิดไว้เสมอ: อุปกรณ์ที่สั่งได้ต้องมีปุ่มในกรอบควบคุม -->
            <v-switch
              :model-value="true"
              color="primary"
              inset
              hide-details
              density="compact"
              readonly
              label="มีปุ่มเปิด-ปิดในกรอบ “ควบคุมอุปกรณ์”"
            />
            <div class="text-caption" style="opacity: 0.65">
              เปิดใช้งานเสมอ — อุปกรณ์ชนิดนี้จะมีปุ่มในกรอบควบคุมทุกครั้ง
            </div>
          </v-col>
          <v-col
            v-if="!form.id && ['camera', 'doorbell'].includes(form.kind)"
            cols="12"
            ><v-text-field
              v-model="form.stream_url"
              label="RTSP URL (ใช้ภายในกล่อง Edge)"
              placeholder="rtsp://..."
          /></v-col>
        </v-row>
        <div class="d-flex justify-end ga-2 mt-5">
          <v-btn variant="text" @click="dlg = false">ยกเลิก</v-btn
          ><v-btn
            color="primary"
            variant="elevated"
            :loading="saving"
            @click="save"
            >บันทึก</v-btn
          >
        </div>
      </template>
    </v-card>
  </v-dialog>
  <Confirm
    :model-value="!!confirmCmd"
    :title="`${ACT_TH[confirmCmd?.action]}${confirmCmd?.d.name}`"
    :text="
      confirmCmd?.d.kind === 'lock'
        ? 'ปลดล็อกประตูตอนนี้? สมาชิกคนอื่นในบ้านจะได้รับแจ้งเตือน'
        : 'เปิดไซเรนตอนนี้? จะส่งเสียงดังจนกว่าจะปิด และสมาชิกคนอื่นจะได้รับแจ้งเตือน'
    "
    confirm-text="ยืนยัน"
    @update:model-value="confirmCmd = null"
    @confirm="sendCommand(confirmCmd.d, confirmCmd.action)"
  />
  <Confirm
    :model-value="!!removing"
    title="ลบอุปกรณ์"
    :text="`ลบ ${removing?.name} ออกจากบ้านนี้?ใช่ไหม`"
    confirm-text="ลบ"
    @update:model-value="removing = null"
    @confirm="remove"
  />
  <PinDialog
    v-model="pinOpen"
    title="กรอก PIN เพื่อลบอุปกรณ์"
    :subtitle="delTarget ? `ลบ ${delTarget.name}` : ''"
    :action="removeWithPin"
  />
</template>

<style scoped>
.st-go {
  cursor: pointer;
}
.ctl-count {
  font-size: 12px;
  font-weight: 500;
  opacity: 0.65;
  margin-left: 8px;
}
.ctl-strip {
  display: grid;
  grid-auto-flow: column;
  grid-template-rows: repeat(2, auto);
  grid-auto-columns: calc((100% - 36px) / 4);
  gap: 12px;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  scroll-behavior: smooth;
  padding-bottom: 6px;
  scrollbar-width: thin;
}
.ctl-strip.one {
  grid-template-rows: auto;
}
.ctl-cell {
  scroll-snap-align: start;
  min-width: 0;
}
.ctl-cell > .v-card {
  height: 100%;
}
@media (max-width: 1279px) {
  .ctl-strip { grid-auto-columns: calc((100% - 24px) / 3); }
}
@media (max-width: 959px) {
  .ctl-strip { grid-auto-columns: calc((100% - 12px) / 2); }
}
@media (max-width: 599px) {
  .ctl-strip { grid-auto-columns: 85%; }
}
.ctl-zone {
  display: flex;
  align-items: center;
  gap: 3px;
  font-size: 12px;
  opacity: 0.8;
  margin: 1px 0 2px;
}
.ctl-sub {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  flex-wrap: wrap; /* ข้อความยาว (เช่น ล็อกอยู่ (ประตูปิด) · ออนไลน์) ขึ้นบรรทัดใหม่ ไม่ถูกปุ่มบัง */
  row-gap: 0;
  white-space: nowrap;
}
.ctl-sub > span:first-child {
  opacity: 0.75;
}
.ctl-sep {
  opacity: 0.4;
}
.ctl-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
}
.ctl-dot.on {
  background: rgb(var(--v-theme-success));
  box-shadow: 0 0 6px rgb(var(--v-theme-success));
}
.ctl-dot.off {
  background: rgb(var(--v-theme-error));
}
.st-go:hover {
  filter: brightness(1.15);
}
.dev-table :deep(table) {
  table-layout: fixed;
  width: 100%;
}
/* กรอบอุปกรณ์แบบกะทัดรัด: แถวเตี้ย ตัวอักษรเล็กลง */
.dev-table :deep(td) {
  height: 48px !important;
  overflow: hidden;
  padding-top: 0 !important;
  padding-bottom: 0 !important;
  font-size: 13px;
}
.dev-table :deep(th) {
  height: 36px !important;
  font-size: 12.5px;
}
.dev-table :deep(.text-caption) {
  font-size: 11px !important;
  line-height: 1.25;
}
.dev-table :deep(.text-body-2) {
  font-size: 13px !important;
  line-height: 1.3;
}
.dev-table :deep(.v-chip) {
  font-size: 11.5px;
  height: 22px;
}
.dev-card .section-title {
  margin-bottom: 4px;
}
.dev-table :deep(tr.dev-fill td) {
  border-bottom: none !important;
}
.dev-table :deep(tr.dev-fill:hover) {
  background: transparent !important;
}
.dev-table :deep(.v-table__wrapper) {
  overflow-x: hidden;
}
.dev-pager {
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
}
</style>
