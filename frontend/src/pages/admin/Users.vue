<script setup>
import { ref, onMounted } from "vue";
import { useRouter } from "vue-router";
import { get, post } from "../../api.js";
import { ROLE, ago, date } from "../../lib/format.js";
import { toast } from "../../lib/toast.js";
import { useServerTable } from "../../lib/useServerTable.js";
import PageHead from "../../components/PageHead.vue";

const router = useRouter();
const filters = ref({ q: "", role: null, status: null });
// แท็บแยกตามบทบาท พร้อมจำนวนบัญชีในแต่ละกลุ่ม
const tab = ref("all");
const counts = ref({});
const TABS = [
  ["all", "ทั้งหมด", "mdi-account-group"],
  ["admin", "แอดมิน", "mdi-shield-crown"],
  ["developer", "นิติบุคคล / ผู้พัฒนา", "mdi-office-building"],
  ["user", "ผู้ใช้ทั่วไป", "mdi-account"],
];
async function loadCounts() {
  try {
    const rs = await Promise.all(
      TABS.map(([k]) =>
        get("/admin/users", {
          size: 1,
          page: 1,
          ...(k === "all" ? {} : { role: k }),
        }),
      ),
    );
    counts.value = Object.fromEntries(TABS.map(([k], i) => [k, rs[i].total]));
  } catch {
    /* แสดงแท็บโดยไม่มีตัวเลข */
  }
}
function pick(k) {
  filters.value.role = k === "all" ? null : k;
}
onMounted(loadCounts);
const t = useServerTable("/admin/users", filters, { size: 10 }); // เปิดหน้ามาแสดง 10 รายการเสมอ
const dlg = ref(false);
const f = ref({});
const created = ref(null);
const saving = ref(false);
function open() {
  f.value = {
    platform_role: "developer",
    email: "",
    name: "",
    phone: "",
    password: "",
  };
  created.value = null;
  dlg.value = true;
}
async function create() {
  saving.value = true;
  try {
    const r = await post("/admin/users", f.value);
    created.value = r;
    toast.ok("สร้างผู้ใช้แล้ว");
    t.load();
    loadCounts();
    if (!r.tempPassword) dlg.value = false;
  } catch (e) {
    toast.err(e);
  } finally {
    saving.value = false;
  }
}
const roles = Object.entries(ROLE).map(([k, v]) => ({ title: v, value: k }));
const headers = [
  { title: "ผู้ใช้", key: "name", sortable: false },
  { title: "โทร", key: "phone", sortable: false },
  { title: "บทบาท", key: "platform_role", sortable: false },
  { title: "บ้าน", key: "houses", sortable: false, align: "center" },
  { title: "สถานะ", key: "status", sortable: false },
  { title: "เข้าใช้ล่าสุด", key: "last_login_at", sortable: false },
  { title: "สมัครเมื่อ", key: "created_at", sortable: false },
];
</script>
<template>
  <PageHead class="tight-head" title="ผู้ใช้" :sub="`ทั้งหมด ${t.total.value} บัญชี`"
    ><v-btn
      color="primary"
      variant="elevated"
      prepend-icon="mdi-account-plus"
      @click="open"
      >สร้างผู้ใช้</v-btn
    ></PageHead
  >
  <v-card v-fit-rows class="pa-4 fill-card">
    <!-- แท็บกับช่องค้นหาอยู่บรรทัดเดียวกัน เหลือที่ให้ตารางมากขึ้น (จอแคบจะตัดลงบรรทัดใหม่เอง) -->
    <div class="d-flex flex-wrap align-center ga-3 mb-2">
    <v-tabs
      v-model="tab"
      color="primary"
      show-arrows
      density="compact"
      class="flex-grow-0"
      @update:model-value="pick"
    >
      <v-tab
        v-for="[k, label, icon] in TABS"
        :key="k"
        :value="k"
        :prepend-icon="icon"
        >{{ label
        }}<v-chip
          v-if="counts[k] !== undefined"
          size="x-small"
          variant="tonal"
          class="ml-2"
          >{{ counts[k] }}</v-chip
        ></v-tab
      >
    </v-tabs>
    <div class="d-flex ga-2 flex-grow-1 user-filters">
        <v-text-field
          v-model="filters.q"
          prepend-inner-icon="mdi-magnify"
          label="ค้นหาชื่อ / อีเมล / เบอร์โทร"
          clearable
          density="compact"
          hide-details
      /><v-select
          style="max-width: 200px"
          hide-details
          v-model="filters.status"
          :items="[
            { title: 'ใช้งาน', value: 'active' },
            { title: 'ระงับ', value: 'suspended' },
          ]"
          label="สถานะ"
          clearable
          density="compact"
      /></div>
    </div>
    <v-data-table-server
      style="--big-table-offset: 440px"
      :class="['clickable-rows big-table', 'fit-screen']"
      :headers="headers"
      :items="t.items.value"
      :items-length="t.total.value"
      :loading="t.loading.value"
      :items-per-page="t.options.value.itemsPerPage"
      :page="t.options.value.page"
      :items-per-page-options="[10, 20, 50, 100]"
      @update:options="t.load"
      @click:row="(e, { item }) => router.push(`/admin/users/${item.id}`)"
    >
      <template #item.name="{ item }"
        ><div class="d-flex align-center ga-3">
          <v-avatar size="32" color="primary" variant="tonal">{{
            item.name.replace("คุณ", "")[0]
          }}</v-avatar>
          <div>
            <div class="font-weight-bold">{{ item.name }}</div>
            <div class="text-caption" style="opacity: 0.6">
              {{ item.email }}
            </div>
          </div>
        </div></template
      >
      <template #item.platform_role="{ item }"
        ><v-chip
          size="small"
          variant="tonal"
          :color="
            item.platform_role === 'admin'
              ? 'primary'
              : item.platform_role === 'developer'
                ? 'secondary'
                : undefined
          "
          >{{ ROLE[item.platform_role] }}</v-chip
        ></template
      >
      <template #item.status="{ item }"
        ><v-chip
          size="small"
          variant="tonal"
          :color="item.status === 'active' ? 'success' : 'error'"
          >{{ item.status === "active" ? "ใช้งาน" : "ระงับ" }}</v-chip
        ></template
      >
      <template #item.last_login_at="{ item }">{{
        item.last_login_at ? ago(item.last_login_at) : "-"
      }}</template>
      <template #item.created_at="{ item }">{{
        date(item.created_at)
      }}</template>
    </v-data-table-server>
  </v-card>
  <v-dialog v-model="dlg" max-width="520">
    <v-card class="pa-5">
      <div class="text-h6 font-weight-bold mb-4">สร้างผู้ใช้</div>
      <template v-if="!created?.tempPassword">
        <div class="d-flex flex-column ga-3">
          <v-select v-model="f.platform_role" :items="roles" label="บทบาท" />
          <v-text-field v-model="f.name" label="ชื่อ *" /><v-text-field
            v-model="f.email"
            label="อีเมล *"
            type="email"
          /><v-text-field v-model="f.phone" label="เบอร์โทร" />
          <v-text-field
            v-model="f.password"
            label="รหัสผ่าน (เว้นว่างเพื่อสร้างรหัสชั่วคราว)"
            type="password"
            autocomplete="new-password"
          />
        </div>
        <div class="d-flex justify-end ga-2 mt-5">
          <v-btn variant="text" @click="dlg = false">ยกเลิก</v-btn
          ><v-btn
            color="primary"
            variant="elevated"
            :loading="saving"
            :disabled="!f.name || !f.email"
            @click="create"
            >สร้าง</v-btn
          >
        </div>
      </template>
      <template v-else>
        <v-alert type="success" variant="tonal"
          >สร้างบัญชี {{ created.user.email }} แล้ว</v-alert
        >
        <div class="mt-4 text-body-2">
          รหัสผ่านชั่วคราว (แสดงครั้งเดียว ผู้ใช้ต้องเปลี่ยนหลังเข้าสู่ระบบ)
        </div>
        <div class="text-h5 font-weight-bold my-2" style="letter-spacing: 1px">
          {{ created.tempPassword }}
        </div>
        <div class="d-flex justify-end mt-4">
          <v-btn color="primary" variant="tonal" @click="dlg = false"
            >เสร็จสิ้น</v-btn
          >
        </div>
      </template>
    </v-card>
  </v-dialog>
</template>
<style scoped>
.tight-head { margin-bottom: 10px !important; }
.fill-card { margin-bottom: -24px; }
.user-filters { min-width: 360px; }
/* ชื่อ + อีเมล 2 บรรทัดแบบกระชับ ให้แถวเตี้ยพอวาง 10 แถวในจอ */
:deep(.big-table .font-weight-bold) { line-height: 1.2; }
:deep(.big-table .text-caption) { line-height: 1.15 !important; }
</style>
