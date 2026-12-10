<script setup>
import { ref, onMounted, computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import { get, post, del, isAdmin } from "../../api.js";
import { HOUSE_STATUS, HOUSE_TYPE, PROJECT_STATUS } from "../../lib/format.js";
import { toast } from "../../lib/toast.js";
import { vDigits } from "../../lib/digits.js";
import PageHead from "../../components/PageHead.vue";
import StatCard from "../../components/StatCard.vue";
import Chip from "../../components/Chip.vue";
import Chart from "../../components/Chart.vue";
import HouseTable from "../../components/HouseTable.vue";
import HouseForm from "../../components/HouseForm.vue";
import ProjectForm from "../../components/ProjectForm.vue";
import Confirm from "../../components/Confirm.vue";
import { kindOf, groupOfKind, GROUP_PATH, UNIT_TYPES } from "../../lib/places.js";
import { useLiveDevices } from '../../lib/realtime.js';

const route = useRoute();
const router = useRouter();
const id = route.params.id;
const p = ref(null);
const table = ref(null);
const editP = ref(false);
const addH = ref(false);
const bulk = ref(false);
const bulkF = ref({
  prefix: "A-",
  from: 1,
  to: 20,
  pad: 2,
  zone: "",
  house_type: "detached",
});
const staffDlg = ref(false);
const managers = ref([]);
const staffF = ref({ user_id: null, title: "" });
const delDlg = ref(false);
// คำเรียกตามประเภทสถานที่ (บ้าน / ห้องพัก / พื้นที่) และหน้ารายการที่กดย้อนกลับ
const K = computed(() => kindOf(p.value?.kind));
const listPath = computed(() => GROUP_PATH[groupOfKind(p.value?.kind || "village")]);
const unitTypeOpts = computed(() => (UNIT_TYPES[p.value?.kind] || UNIT_TYPES.village).map((k) => ({ title: HOUSE_TYPE[k], value: k })));
async function load() {
  p.value = await get(`/projects/${id}`);
  // เปิดผ่านลิงก์เก่า (/manage/projects/:id) แต่เป็นบริษัท/โรงแรม -> ย้ายไปอยู่ใต้เมนูของตัวเอง
  const want = `${listPath.value}/${id}`;
  // ใส่ ?kind= ให้หน้าของบริษัท/โรงแรม เพื่อให้แท็บด้านบน (บริษัท/โรงงาน/โรงแรม/คอนโด) ไฮไลต์ถูกอัน
  const kindQ = p.value.kind && p.value.kind !== "village" ? p.value.kind : undefined;
  if (route.path !== want || route.query.kind !== kindQ) router.replace({ path: want, query: kindQ ? { kind: kindQ } : {} });
  const types = UNIT_TYPES[p.value.kind] || UNIT_TYPES.village;
  if (!types.includes(bulkF.value.house_type)) bulkF.value = { ...bulkF.value, house_type: types[0], prefix: p.value.kind === "village" ? "A-" : p.value.kind === "hotel" || p.value.kind === "condo" ? "" : "Z-", from: p.value.kind === "hotel" || p.value.kind === "condo" ? 101 : 1, to: p.value.kind === "hotel" || p.value.kind === "condo" ? 120 : 10 };
}
async function runBulk() {
  try {
    const r = await post(`/projects/${id}/houses/bulk`, bulkF.value);
    toast.ok(
      `สร้าง ${r.created} ${K.value.count}${r.skipped ? ` (ข้าม ${r.skipped} ที่มีอยู่แล้ว)` : ""}`,
    );
    bulk.value = false;
    await load();
    table.value?.reload();
  } catch (e) {
    toast.err(e);
  }
}
async function openStaff() {
  managers.value = await get("/admin/managers");
  staffDlg.value = true;
}
async function addStaff() {
  try {
    p.value.staff = await post(`/projects/${id}/staff`, staffF.value);
    staffDlg.value = false;
    toast.ok("เพิ่มผู้ดูแลแล้ว");
  } catch (e) {
    toast.err(e);
  }
}
async function removeStaff(u) {
  p.value.staff = await del(`/projects/${id}/staff/${u.id}`);
}
async function removeProject() {
  try {
    await del(`/projects/${id}`);
    router.push(listPath.value);
  } catch (e) {
    toast.err(e);
    delDlg.value = false;
  }
}
const preview = computed(() => {
  const b = bulkF.value;
  const f = (n) => `${b.prefix}${String(n).padStart(b.pad, "0")}`;
  return `${f(b.from)}, ${f(Number(b.from) + 1)} … ${f(b.to)} (${Math.max(0, b.to - b.from + 1)} ${K.value.count})`;
});
onMounted(load);
useLiveDevices(() => load()); // ตัวเลขอุปกรณ์ออนไลน์/ออฟไลน์อัปเดตทันที
</script>

<template>
  <template v-if="p">
    <PageHead
      :title="p.name"
      :sub="`${p.company || ''} ${p.province ? `· ${p.province}` : ''}`"
      :back="listPath"
    >
      <Chip :map="PROJECT_STATUS" :value="p.status" size="default" />
      <v-btn variant="tonal" prepend-icon="mdi-pencil" @click="editP = true"
        >แก้ไข</v-btn
      >
      <v-btn
        v-if="isAdmin()"
        variant="text"
        color="error"
        icon="mdi-delete"
        :title="`ลบ${K.place}`"
        @click="delDlg = true"
      />
    </PageHead>
    <v-row>
      <v-col cols="6" md="3"
        ><StatCard
          icon="mdi-home-group"
          :label="`${K.unit}ในระบบ`"
          :value="p.stats.houses"
          :sub="p.planned_units ? `จากแผน ${p.planned_units} ยูนิต` : ''"
      /></v-col>
      <v-col cols="6" md="3"
        ><StatCard
          icon="mdi-key-chain"
          label="มีเจ้าของในระบบ"
          :value="p.stats.claimed"
          :sub="`${p.stats.houses ? Math.round((p.stats.claimed / p.stats.houses) * 100) : 0}% ของ${K.unit}ทั้งหมด`"
          color="#3ddc97"
      /></v-col>
      <v-col cols="6" md="3"
        ><StatCard
          icon="mdi-package-variant"
          label="สมัครบริการ"
          :value="p.stats.subscribed"
          color="#ffb347"
      /></v-col>
      <v-col cols="6" md="3"
        ><StatCard
          icon="mdi-lan-connect"
          label="อุปกรณ์ออนไลน์"
          :value="`${p.stats.devicesOnline}/${p.stats.devicesOnline + p.stats.devicesOffline}`"
          color="#6cb6ff"
      /></v-col>
    </v-row>
    <v-row>
      <v-col cols="12" md="4">
        <v-card class="pa-5 h-100">
          <div class="section-title">
            <v-icon icon="mdi-information" color="primary" />ข้อมูล{{ K.place }}
          </div>
          <div class="kv">
            <div>ประเภท</div>
            <div><v-icon :icon="K.icon" size="16" :color="K.color" class="mr-1" />{{ K.label }}</div>
            <div>รหัส</div>
            <div>{{ p.code || "-" }}</div>
            <div>ที่อยู่</div>
            <div>{{ p.address || "-" }}</div>
            <div>โทร</div>
            <div>{{ p.phone || "-" }}</div>
            <!-- ข้อมูลองค์กร: แสดงเฉพาะลูกค้าธุรกิจ -->
            <template v-if="p.kind && p.kind !== 'village'">
              <div>เลขผู้เสียภาษี</div>
              <div>{{ p.tax_id || "-" }}</div>
              <div>ผู้ติดต่อ</div>
              <div>{{ p.contact_name || "-" }}<span v-if="p.contact_email" style="opacity: 0.6"> · {{ p.contact_email }}</span></div>
              <div>เวลาทำการ</div>
              <div>{{ p.open_hours || "-" }}</div>
            </template>
            <div>พิกัด</div>
            <div>{{ p.lat ? `${p.lat}, ${p.lng}` : "-" }}</div>
            <div>สร้างโดย</div>
            <div>{{ p.created_by_name }}</div>
          </div>
        </v-card>
      </v-col>
      <v-col cols="12" md="4">
        <v-card class="pa-5 h-100">
          <div class="section-title">
            <v-icon icon="mdi-chart-donut" color="info" />สถานะ{{ K.unit }}
          </div>
          <Chart
            type="doughnut"
            :height="170"
            :unit="K.count"
            :labels="p.stats.byStatus.map((x) => HOUSE_STATUS[x.status]?.[0])"
            :datasets="[{ data: p.stats.byStatus.map((x) => x.n) }]"
          />
        </v-card>
      </v-col>
      <v-col cols="12" md="4">
        <v-card class="pa-5 h-100">
          <div class="section-title">
            <v-icon icon="mdi-account-tie" color="secondary" />นิติบุคคล /
            ผู้ดูแล<v-spacer /><v-btn
              v-if="isAdmin()"
              size="small"
              variant="tonal"
              icon="mdi-plus"
              @click="openStaff"
            />
          </div>
          <div
            v-for="s in p.staff"
            :key="s.id"
            class="d-flex align-center ga-2 py-1"
          >
            <v-avatar size="32" color="secondary" variant="tonal">{{
              s.name[0]
            }}</v-avatar>
            <div class="mr-auto">
              <div class="text-body-2 font-weight-bold">{{ s.name }}</div>
              <div class="text-caption" style="opacity: 0.6">
                {{ s.title || s.email }}
              </div>
            </div>
            <v-btn
              v-if="isAdmin()"
              icon="mdi-close"
              size="x-small"
              variant="text"
              @click="removeStaff(s)"
            />
          </div>
          <div v-if="!p.staff.length" class="text-caption" style="opacity: 0.6">
            ผู้สร้าง{{ K.place }}: {{ p.created_by_name }}
          </div>
        </v-card>
      </v-col>
    </v-row>
    <div class="d-flex align-center mt-6 mb-3">
      <div class="section-title mb-0 mr-auto">
        <v-icon :icon="K.icon" color="primary" />{{ K.unit }}ใน{{ K.place }}
      </div>
      <v-btn
        variant="tonal"
        prepend-icon="mdi-plus-box-multiple"
        class="mr-2"
        @click="bulk = true"
        >สร้างหลาย{{ K.count }}</v-btn
      >
      <v-btn
        color="primary"
        variant="elevated"
        prepend-icon="mdi-plus"
        @click="addH = true"
        >เพิ่ม{{ K.unit }}</v-btn
      >
    </div>
    <HouseTable ref="table" :project-id="id" />
    <HouseForm
      v-model="addH"
      :project-id="id"
      :kind="p.kind"
      @saved="
        load();
        table?.reload();
      "
    />
    <ProjectForm v-model="editP" :project="p" @saved="load" />

    <v-dialog v-model="bulk" max-width="520">
      <v-card class="pa-5">
        <div class="text-h6 font-weight-bold mb-4">
          สร้าง{{ K.unit }}หลาย{{ K.count }}พร้อมกัน
        </div>
        <v-row dense>
          <v-col cols="4"
            ><v-text-field v-model="bulkF.prefix" label="คำนำหน้า"
          /></v-col>
          <v-col cols="4"
            ><v-text-field
              v-model.number="bulkF.from"
              v-digits
              label="ตั้งแต่เลข"
          /></v-col>
          <v-col cols="4"
            ><v-text-field v-model.number="bulkF.to" v-digits label="ถึงเลข"
          /></v-col>
          <v-col cols="4"
            ><v-text-field
              v-model.number="bulkF.pad"
              v-digits
              label="จำนวนหลัก"
          /></v-col>
          <v-col cols="4"
            ><v-text-field v-model="bulkF.zone" label="โซน"
          /></v-col>
          <v-col cols="4"
            ><v-select
              v-model="bulkF.house_type"
              :items="unitTypeOpts"
              label="ประเภท"
          /></v-col>
        </v-row>
        <div class="text-body-2 mt-3" style="opacity: 0.75">
          ตัวอย่าง: {{ preview }}
        </div>
        <div class="d-flex justify-end ga-2 mt-5">
          <v-btn variant="text" @click="bulk = false">ยกเลิก</v-btn
          ><v-btn color="primary" variant="elevated" @click="runBulk"
            >สร้าง</v-btn
          >
        </div>
      </v-card>
    </v-dialog>
    <v-dialog v-model="staffDlg" max-width="460">
      <v-card class="pa-5">
        <div class="text-h6 font-weight-bold mb-4">มอบหมายผู้ดูแลโครงการ</div>
        <v-autocomplete
          v-model="staffF.user_id"
          :items="managers"
          :item-title="(u) => `${u.name} (${u.email})`"
          item-value="id"
          label="ผู้ใช้บทบาทนิติบุคคล/ผู้พัฒนา"
        />
        <v-text-field
          v-model="staffF.title"
          label="ตำแหน่ง"
          class="mt-3"
          placeholder="เช่น ผู้จัดการนิติบุคคล"
        />
        <div class="d-flex justify-end ga-2 mt-5">
          <v-btn variant="text" @click="staffDlg = false">ยกเลิก</v-btn
          ><v-btn
            color="primary"
            variant="elevated"
            :disabled="!staffF.user_id"
            @click="addStaff"
            >เพิ่ม</v-btn
          >
        </div>
      </v-card>
    </v-dialog>
    <Confirm
      v-model="delDlg"
      :title="`ลบ${K.place}`"
      :text="`ลบได้เฉพาะ${K.place}ที่ยังไม่มี${K.unit}`"
      confirm-text="ลบ"
      @confirm="removeProject"
    />
  </template>
</template>
