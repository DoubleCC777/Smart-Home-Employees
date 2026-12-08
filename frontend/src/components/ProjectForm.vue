<script setup>
import { ref, computed, watch, nextTick } from "vue";
import { post, put } from "../api.js";
import { PROJECT_STATUS } from "../lib/format.js";
import { toast } from "../lib/toast.js";
import { vPhone } from "../lib/phone.js";
import MapPicker from "./MapPicker.vue";
import { kindOf } from "../lib/places.js";

const model = defineModel({ type: Boolean });
// kinds: ประเภทสถานที่ที่เลือกได้ (มาจากหน้าที่เปิดฟอร์ม) — มีหลายประเภทจะขึ้นช่องให้เลือก
const props = defineProps({ project: Object, kinds: { type: Array, default: () => ["village"] } });
const K = computed(() => kindOf(f.value.kind)); // คำเรียกตามประเภท เช่น บ้าน / ห้องพัก / พื้นที่
const isHome = computed(() => (f.value.kind || "village") === "village");
const emit = defineEmits(["saved"]);
const f = ref({});
const saving = ref(false);
const form = ref(null); // v-form ใช้สั่งตรวจทุกช่องพร้อมกันตอนกดบันทึก
const triedSave = ref(false); // กดบันทึกไปแล้วแต่ยังกรอกไม่ครบ -> แสดงข้อความเตือน
// แสดงแผนที่เมื่อกรอกละติจูด/ลองจิจูดถูกต้องครบทั้งคู่
const hasLocation = computed(() => {
  const { lat, lng } = f.value;
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  );
});
// ---- กดบันทึกได้เสมอ แต่ถ้ากรอกไม่ครบ: ขึ้นเตือน + ช่องที่ขาดเป็นกรอบแดง ----
const filled = (v) => String(v ?? "").trim() !== "";
const phoneDigits = (v) => String(v ?? "").replace(/\D/g, "").length;
const req = (v) => filled(v) || "จำเป็นต้องกรอก";
const R = {
  text: [req],
  phone: [req, (v) => phoneDigits(v) >= 9 || "เบอร์ไม่ครบ (อย่างน้อย 9 หลัก)"],
  units: [
    req,
    (v) =>
      (Number.isInteger(Number(v)) && Number(v) > 0) ||
      "ต้องเป็นจำนวนเต็มมากกว่า 0",
  ],
  lat: [
    req,
    (v) =>
      (Number.isFinite(Number(v)) && Math.abs(Number(v)) <= 90) ||
      "ละติจูดต้องอยู่ระหว่าง -90 ถึง 90",
  ],
  lng: [
    req,
    (v) =>
      (Number.isFinite(Number(v)) && Math.abs(Number(v)) <= 180) ||
      "ลองจิจูดต้องอยู่ระหว่าง -180 ถึง 180",
  ],
};
const opt = (rules) => (v) => !filled(v) || rules.every((fn) => fn(v) === true) || rules.map((fn) => fn(v)).find((x) => x !== true);
R.tax = [opt([(v) => String(v).replace(/\D/g, "").length === 13 || "เลขผู้เสียภาษีต้องมี 13 หลัก"])];
R.email = [opt([(v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v).trim()) || "อีเมลไม่ถูกต้อง"])];
const FIELDS = [
  ["name", "ชื่อ", R.text],
  ["code", "รหัส", R.text],
  ["company", "ชื่อบริษัท", R.text],
  ["status", "สถานะ", R.text],
  ["address", "ที่อยู่", R.text],
  ["province", "จังหวัด", R.text],
  ["phone", "เบอร์ติดต่อ", R.phone],
  ["planned_units", "จำนวนยูนิต", R.units],
  ["tax_id", "เลขผู้เสียภาษี", R.tax],
  ["contact_email", "อีเมลผู้ติดต่อ", R.email],
  ["lat", "ละติจูด", R.lat],
  ["lng", "ลองจิจูด", R.lng],
];
/** ชื่อช่องที่ยังไม่ครบ/ไม่ถูกต้อง */
const missing = computed(() =>
  FIELDS.filter(([k, , rules]) =>
    rules.some((fn) => fn(f.value[k]) !== true),
  ).map(([, label]) => label),
);
const canSave = computed(() => missing.value.length === 0);
const googleMapsUrl = computed(
  () =>
    `https://www.google.com/maps/search/?api=1&query=${f.value.lat},${f.value.lng}`,
);
watch(model, async (v) => {
  if (!v) return;
  f.value = props.project ? { ...props.project } : { status: "selling", kind: props.kinds[0] };
  triedSave.value = false;
  // เปิดฟอร์มใหม่: ล้างกรอบแดงจากรอบก่อน (รอให้ค่าใหม่ลงช่องก่อน ไม่งั้นช่องที่ค่าเปลี่ยนจะถูกตรวจซ้ำแล้วแดง)
  await nextTick();
  form.value?.resetValidation();
});
async function save() {
  const { valid } = await form.value.validate(); // ทุกช่องที่ไม่ผ่านจะขึ้นกรอบแดงพร้อมข้อความ
  if (!valid || !canSave.value) {
    triedSave.value = true;
    return;
  }
  saving.value = true;
  try {
    const r = f.value.id
      ? await put(`/projects/${f.value.id}`, f.value)
      : await post("/projects", f.value);
    toast.ok(`บันทึก${K.value.place}แล้ว`);
    model.value = false;
    emit("saved", r);
  } catch (e) {
    toast.err(e);
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <v-dialog v-model="model" max-width="720">
    <v-card class="pa-5">
      <div class="text-h6 font-weight-bold mb-4">
        {{ f.id ? `แก้ไข${K.place}` : isHome ? "สร้างโครงการ" : `เพิ่ม${K.label}` }}
      </div>
      <v-form ref="form" @submit.prevent>
      <v-row dense>
        <!-- ประเภทสถานที่: เลือกได้เมื่อหน้านั้นมีหลายประเภท (เช่น บริษัท / โรงงาน) -->
        <v-col v-if="kinds.length > 1" cols="12">
          <v-btn-toggle v-model="f.kind" mandatory color="primary" variant="outlined" divided class="w-100 kind-toggle">
            <v-btn v-for="k in kinds" :key="k" :value="k" :prepend-icon="kindOf(k).icon" class="flex-grow-1">{{ kindOf(k).label }}</v-btn>
          </v-btn-toggle>
        </v-col>
        <v-col cols="12" sm="8"
          ><v-text-field v-model="f.name" :label="isHome ? 'ชื่อโครงการ *' : 'ชื่อสถานที่ *'" :placeholder="isHome ? '' : f.kind === 'hotel' ? 'เช่น โรงแรมริเวอร์ไซด์ เชียงใหม่' : f.kind === 'condo' ? 'เช่น เดอะ พาร์ค อ่อนนุช' : 'เช่น สำนักงานใหญ่ สาทร / โรงงานบางปู'" :rules="R.text"
        /></v-col>
        <v-col cols="12" sm="4"
          ><v-text-field
            v-model="f.code"
            :label="`รหัส${isHome ? 'โครงการ' : ''} *`"
            :placeholder="isHome ? 'เช่น GRN' : 'เช่น BKK1'"
            :rules="R.text"
        /></v-col>
        <v-col cols="12" sm="8"
          ><v-text-field
            v-model="f.company"
            :label="`${K.owner} *`"
            :rules="R.text"
        /></v-col>
        <v-col cols="12" sm="4"
          ><v-select
            v-model="f.status"
            :items="
              Object.entries(PROJECT_STATUS).map(([k, v]) => ({
                title: v[0],
                value: k,
              }))
            "
            label="สถานะ *"
            :rules="R.text"
        /></v-col>
        <v-col cols="12"
          ><v-text-field v-model="f.address" label="ที่อยู่ *" :rules="R.text"
        /></v-col>
        <v-col cols="12" sm="4"
          ><v-text-field v-model="f.province" label="จังหวัด *" :rules="R.text"
        /></v-col>
        <v-col cols="12" sm="4"
          ><v-text-field
            v-model="f.phone"
            v-phone
            :label="isHome ? 'เบอร์นิติบุคคล *' : 'เบอร์ติดต่อ *'"
            placeholder="0XX-XXX-XXXX"
            :rules="R.phone"
        /></v-col>
        <v-col cols="12" sm="4"
          ><v-text-field
            v-model.number="f.planned_units"
            type="number"
            :label="isHome ? 'จำนวนยูนิตตามแผน *' : `จำนวน${K.unit} *`"
            :rules="R.units"
        /></v-col>
        <!-- ข้อมูลองค์กร (ลูกค้าธุรกิจ) — ไม่บังคับกรอก ใช้ออกใบกำกับภาษีและติดต่อ -->
        <template v-if="!isHome">
          <v-col cols="12" sm="6"><v-text-field v-model="f.tax_id" label="เลขผู้เสียภาษี (13 หลัก)" :rules="R.tax" maxlength="17" /></v-col>
          <v-col cols="12" sm="6"><v-text-field v-model="f.open_hours" label="เวลาทำการ" placeholder="เช่น จ.–ส. 08:00–17:00 / 24 ชม." /></v-col>
          <v-col cols="12" sm="6"><v-text-field v-model="f.contact_name" label="ผู้ติดต่อ" /></v-col>
          <v-col cols="12" sm="6"><v-text-field v-model="f.contact_email" label="อีเมลผู้ติดต่อ" type="email" :rules="R.email" /></v-col>
        </template>
        <v-col cols="6"
          ><v-text-field
            v-model.number="f.lat"
            type="number"
            label="ละติจูด *"
            :hint="`ใช้เป็นจุดเริ่มต้น Geofence ของ${K.unit}`"
            persistent-hint
            :rules="R.lat"
        /></v-col>
        <v-col cols="6"
          ><v-text-field
            v-model.number="f.lng"
            type="number"
            label="ลองจิจูด *"
            :rules="R.lng"
        /></v-col>
        <!-- แผนที่ตัวอย่าง: ดูอย่างเดียว ขยับไม่ได้ · คลิกเพื่อเปิดตำแหน่งนี้ใน Google Maps (แท็บใหม่) -->
        <v-col v-if="hasLocation" cols="12" class="mt-2">
          <a
            :href="googleMapsUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="map-link"
            title="เปิดใน Google Maps"
          >
            <MapPicker
              :lat="f.lat"
              :lng="f.lng"
              :radius="0"
              locked
              :height="200"
            />
            <span class="map-link-badge"
              ><v-icon icon="mdi-open-in-new" size="14" />เปิดใน Google
              Maps</span
            >
          </a>
        </v-col>
      </v-row>
      </v-form>
      <div class="d-flex align-center justify-end ga-2 mt-5">
        <div v-if="triedSave && !canSave" class="mr-auto d-flex align-center ga-1 text-error font-weight-medium" style="font-size: 0.95rem">
          <v-icon icon="mdi-alert-circle-outline" size="20" color="error" />
          กรอกให้ครบก่อนบันทึก
        </div>
        <v-btn variant="text" @click="model = false">ยกเลิก</v-btn>
        <v-btn
          color="primary"
          variant="elevated"
          :loading="saving"
          @click="save"
          >บันทึก</v-btn
        >
      </div>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.kind-toggle { height: 44px; }
.map-link {
  position: relative;
  display: block;
  border-radius: 14px;
  overflow: hidden;
  cursor: pointer;
}
/* ชั้นใสทับแผนที่: คลิกตรงไหนก็เปิด Google Maps และกันไม่ให้ลาก/ซูมแผนที่ */
.map-link::after {
  content: "";
  position: absolute;
  inset: 0;
  z-index: 500;
  transition: background 0.15s;
}
.map-link:hover::after {
  background: rgba(0, 0, 0, 0.06);
}
.map-link-badge {
  position: absolute;
  right: 10px;
  bottom: 10px;
  z-index: 600;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 600;
  background: rgba(255, 255, 255, 0.95);
  color: #18181b;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
}
</style>
