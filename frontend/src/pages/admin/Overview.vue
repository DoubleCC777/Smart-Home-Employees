<script setup>
import { ref, computed, onMounted } from "vue";
import { get } from "../../api.js";
import {
  num,
  baht0,
  period,
  HOUSE_STATUS,
  DEVICE,
  ROLE,
  CHANNEL,
} from "../../lib/format.js";
import StatCard from "../../components/StatCard.vue";
import Chart from "../../components/Chart.vue";
import CountUp from "../../components/CountUp.vue";
import { auth } from "../../api.js";
import { useLiveDevices } from '../../lib/realtime.js';

const s = ref(null);
const meta = ref(null);
const cfg = ref(null);
const pkgs = ref([]);
useLiveDevices(async () => { s.value = await get("/admin/stats"); }); // ตัวเลขอุปกรณ์อัปเดตทันที
onMounted(async () => {
  [s.value, meta.value, cfg.value, pkgs.value] = await Promise.all([
    get("/admin/stats"),
    get("/meta"),
    get("/admin/settings"),
    get("/admin/packages").catch(() => []),
  ]);
});
// เช็กลิสต์เริ่มต้นใช้งาน — คำนวณจากข้อมูลจริงในระบบ
const steps = computed(() => {
  if (!s.value || !cfg.value) return [];
  const c = cfg.value.company || {};
  const devices = s.value.devicesOnline + s.value.devicesOffline;
  return [
    {
      n: 1,
      title: "ตั้งค่าบริษัทและค่าไฟ",
      hint: "ชื่อบริษัท เลขผู้เสียภาษี ที่อยู่ สำหรับออกใบแจ้งหนี้",
      done: !!(c.name && c.taxId && c.address),
      to: "/admin/settings",
    },
    {
      n: 2,
      title: "กำหนดแพ็กเกจและราคา",
      hint: "อย่างน้อย 1 แพ็กเกจที่เปิดขาย",
      done: (pkgs.value?.length || 0) > 0,
      to: "/admin/packages",
    },
    {
      n: 3,
      title: "เชื่อมช่องทางแจ้งเตือน",
      hint: "LINE Official Account หรือ Web Push",
      done: !!(cfg.value.line?.enabled || cfg.value.push?.publicKey),
      to: "/admin/notifications",
    },
    {
      n: 4,
      title: "สร้างโครงการ",
      hint: "หมู่บ้าน/คอนโด พร้อมปักหมุดแผนที่",
      done: s.value.projects > 0,
      to: "/manage/projects",
    },
    {
      n: 5,
      title: "สร้างบ้านและเลือกแพ็กเกจ",
      hint: "เพิ่มทีละหลังหรือสร้างหลายหลังพร้อมกัน",
      done: s.value.houses > 0,
      to: "/manage/houses",
    },
    {
      n: 6,
      title: "ติดตั้งและผูกอุปกรณ์",
      hint: "กล้อง มิเตอร์ อินเวอร์เตอร์ เข้ากับบ้าน",
      done: devices > 0,
      to: "/manage/devices",
    },
    {
      n: 7,
      title: "เชิญเจ้าของบ้าน",
      hint: "สร้างบัญชีหรือให้สแกน QR เข้าบ้าน",
      done: s.value.activeMembers > 0,
      to: "/admin/users",
    },
    {
      n: 8,
      title: "ออกใบแจ้งหนี้งวดแรก",
      hint: "เก็บค่าบริการรายเดือน",
      done: (s.value.revenue?.length || 0) > 0,
      to: "/admin/billing",
    },
  ];
});
const doneCount = computed(() => steps.value.filter((x) => x.done).length);
const next = computed(() => steps.value.find((x) => !x.done));
const occ = computed(() =>
  s.value
    ? Math.round(
        ((s.value.housesByStatus.find((x) => x.k === "occupied")?.n || 0) /
          Math.max(s.value.houses, 1)) *
          100,
      )
    : 0,
);
const outstanding = computed(() =>
  s.value
    ? (s.value.invoices.issued?.total || 0) +
      (s.value.invoices.overdue?.total || 0)
    : 0,
);
const st = computed(() => meta.value?.storage || {});
const greet = computed(() => {
  const h = new Date().getHours();
  return h < 12 ? "สวัสดีตอนเช้า" : h < 17 ? "สวัสดีตอนบ่าย" : "สวัสดีตอนเย็น";
});
const today = new Date().toLocaleDateString("th-TH", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const lastRev = computed(
  () => s.value?.revenue?.at(-1) || { paid: 0, outstanding: 0 },
);
const prevRev = computed(() => s.value?.revenue?.at(-2) || null);
const growth = computed(() => {
  const p = prevRev.value;
  if (!p) return null;
  const a = lastRev.value.paid + lastRev.value.outstanding;
  const b = p.paid + p.outstanding;
  return b ? Math.round(((a - b) / b) * 100) : null;
});
const collectPct = computed(() => {
  const t = lastRev.value.paid + lastRev.value.outstanding;
  return t ? Math.round((lastRev.value.paid / t) * 100) : 0;
});
const devTotal = computed(() =>
  s.value ? s.value.devicesOnline + s.value.devicesOffline : 0,
);
const showSteps = ref(false);
const stepsVisible = computed(() => showSteps.value !== !!next.value);
</script>

<template>
  <div class="page-head d-flex align-end flex-wrap ga-3">
    <div class="mr-auto">
      <h1 class="page-title">
        {{ greet }}, {{ (auth.user?.name || "").replace(/^คุณ/, "") }}
      </h1>
      <div class="page-sub mb-0">
        ติดตามรายได้ ลูกค้า และอุปกรณ์ทั้งระบบ · {{ today }}
      </div>
    </div>
    <v-btn
      variant="outlined"
      prepend-icon="mdi-home-plus-outline"
      to="/manage/houses"
      style="border-color: var(--line-2)"
      >เพิ่มบ้าน</v-btn
    >
    <v-btn
      variant="flat"
      class="btn-ink"
      prepend-icon="mdi-receipt-text-plus-outline"
      to="/admin/billing"
      >ออกใบแจ้งหนี้</v-btn
    >
  </div>
  <template v-if="s">
    <v-row>
      <!-- การ์ดหลัก: รายได้ประจำ -->
      <v-col cols="12" md="6" lg="5">
        <v-card class="pa-6 h-100 d-flex flex-column">
          <div class="d-flex align-center mb-2">
            <span class="muted text-body-2 font-weight-medium mr-auto"
              >รายได้ประจำต่อเดือน (MRR)</span
            >
            <v-chip
              size="small"
              variant="outlined"
              prepend-icon="mdi-currency-thb"
              style="border-color: var(--line-2)"
              >THB</v-chip
            >
          </div>
          <div class="d-flex align-end ga-3 flex-wrap">
            <div
              style="
                font-size: clamp(2rem, 1.4rem + 2vw, 2.9rem);
                font-weight: 700;
                letter-spacing: -0.03em;
                line-height: 1.1;
              "
            >
              <CountUp :value="baht0(s.mrr)" />
            </div>
            <v-chip
              v-if="growth !== null"
              size="small"
              :color="growth >= 0 ? 'success' : 'error'"
              variant="tonal"
              :prepend-icon="
                growth >= 0 ? 'mdi-trending-up' : 'mdi-trending-down'
              "
              class="mb-2"
              >{{ growth >= 0 ? "+" : "" }}{{ growth }}% จากเดือนก่อน</v-chip
            >
          </div>
          <div class="muted text-caption mb-4">
            {{ s.activeSubscriptions }} บ้านที่สมัครใช้งาน ·
            {{ s.projects }} โครงการ
          </div>
          <div class="d-flex ga-2 mb-5">
            <v-btn
              variant="flat"
              class="btn-ink"
              prepend-icon="mdi-arrow-top-right"
              to="/admin/billing"
              >ดูการเงิน</v-btn
            >
            <v-btn
              variant="outlined"
              prepend-icon="mdi-package-variant-closed"
              to="/admin/packages"
              style="border-color: var(--line-2)"
              >แพ็กเกจ</v-btn
            >
          </div>
          <v-spacer />
          <div class="soft-box pa-4">
            <div class="d-flex align-center text-caption mb-2">
              <span class="muted mr-auto">เก็บเงินงวดล่าสุดแล้ว</span
              ><b>{{ collectPct }}%</b>
            </div>
            <div class="progress-thin mb-4">
              <div
                :style="{
                  width: `${collectPct}%`,
                  transition: 'width 1s cubic-bezier(.2,.8,.2,1)',
                }"
              />
            </div>
            <v-row dense>
              <v-col cols="4"
                ><div class="muted text-caption">ชำระแล้ว</div>
                <div class="font-weight-bold">
                  <CountUp :value="baht0(lastRev.paid)" /></div
              ></v-col>
              <v-col cols="4"
                ><div class="muted text-caption">ค้างรับ</div>
                <div class="font-weight-bold">
                  <CountUp :value="baht0(lastRev.outstanding)" /></div
              ></v-col>
              <v-col cols="4"
                ><div class="muted text-caption">เกินกำหนด</div>
                <div class="font-weight-bold text-error">
                  {{ s.invoices.overdue?.n || 0 }} ใบ
                </div></v-col
              >
            </v-row>
          </div>
        </v-card>
      </v-col>
      <!-- การ์ดเล็ก 2x2 -->
      <v-col cols="12" md="6" lg="4">
        <v-row class="h-100">
          <v-col cols="6"
            ><StatCard
              accent
              icon="mdi-cash-clock"
              label="ค้างรับทั้งหมด"
              :value="baht0(outstanding)"
              :sub="`ค้างชำระ ${s.invoices.overdue?.n || 0} ใบ`"
              to="/admin/billing"
          /></v-col>
          <v-col cols="6"
            ><StatCard
              icon="mdi-home-group"
              label="บ้านทั้งหมด"
              :value="num(s.houses)"
              :sub="`เข้าอยู่แล้ว ${occ}%`"
              :progress="occ"
              color="#3b82f6"
              to="/manage/houses"
          /></v-col>
          <v-col cols="6"
            ><StatCard
              icon="mdi-account-multiple-outline"
              label="ผู้ใช้"
              :value="num(s.users)"
              :sub="`รออนุมัติ ${s.pendingRequests} คำขอ`"
              to="/admin/users"
          /></v-col>
          <v-col cols="6"
            ><StatCard
              icon="mdi-lan-connect"
              label="ออนไลน์"
              :value="`${s.devicesOnline}/${devTotal}`"
              :sub="`ออฟไลน์ ${s.devicesOffline} เครื่อง`"
              :progress="devTotal ? (s.devicesOnline / devTotal) * 100 : 0"
              color="#22c55e"
              to="/manage/devices"
          /></v-col>
        </v-row>
      </v-col>
      <!-- รายได้ย้อนหลัง -->
      <v-col cols="12" lg="3">
        <v-card class="pa-5 h-100">
          <div class="section-title mb-1">รายได้ย้อนหลัง</div>
          <div class="muted text-caption mb-3">
            ยอดออกใบแจ้งหนี้ 6 เดือนล่าสุด
          </div>
          <Chart
            type="bar"
            :height="200"
            unit="บาท"
            :legend="false"
            :labels="s.revenue.slice(-6).map((r) => period(r.period))"
            :datasets="[
              {
                label: 'รายได้',
                data: s.revenue.slice(-6).map((r) => r.paid + r.outstanding),
                backgroundColor: s.revenue
                  .slice(-6)
                  .map((r, i, a) =>
                    i === a.length - 1 ? '#ff4d2e' : 'rgba(161,161,170,.35)',
                  ),
              },
            ]"
          />
        </v-card>
      </v-col>
    </v-row>

    <!-- เช็กลิสต์เริ่มต้นใช้งาน -->
    <v-card v-if="steps.length" class="pa-5 mt-3 mb-4 rise">
      <div class="d-flex align-center ga-3 flex-wrap">
        <div class="section-title mb-0">
          <v-icon
            icon="mdi-rocket-launch-outline"
            color="primary"
          />เริ่มต้นใช้งาน
        </div>
        <v-chip
          :color="doneCount === steps.length ? 'success' : 'warning'"
          variant="tonal"
          size="small"
          >เสร็จแล้ว {{ doneCount }}/{{ steps.length }} ขั้น</v-chip
        >
        <div
          class="progress-thin flex-grow-1"
          style="min-width: 120px; max-width: 280px"
        >
          <div :style="{ width: `${(doneCount / steps.length) * 100}%` }" />
        </div>
        <v-spacer />
        <v-btn
          v-if="next"
          color="primary"
          variant="flat"
          size="small"
          :to="next.to"
          append-icon="mdi-arrow-right"
          >ถัดไป: {{ next.title }}</v-btn
        >
        <v-btn
          variant="text"
          size="small"
          :append-icon="stepsVisible ? 'mdi-chevron-up' : 'mdi-chevron-down'"
          @click="showSteps = !showSteps"
          >{{ stepsVisible ? "ซ่อน" : "ดูขั้นตอน" }}</v-btn
        >
      </div>
      <v-expand-transition>
        <div v-if="stepsVisible">
          <v-row dense class="mt-3">
            <v-col v-for="x in steps" :key="x.n" cols="12" sm="6" md="3">
              <router-link
                :to="x.to"
                class="step"
                :class="{ done: x.done, next: next && next.n === x.n }"
              >
                <span class="n"
                  ><v-icon v-if="x.done" icon="mdi-check" size="16" /><template
                    v-else
                    >{{ x.n }}</template
                  ></span
                >
                <span
                  ><b>{{ x.title }}</b
                  ><small>{{ x.hint }}</small></span
                >
              </router-link>
            </v-col>
          </v-row>
        </div>
      </v-expand-transition>
    </v-card>

    <v-row>
      <v-col cols="12" lg="8">
        <v-card class="pa-5 mb-4">
          <div class="section-title">
            <v-icon icon="mdi-chart-bar" color="primary" />รายได้รายเดือน
          </div>
          <Chart
            type="bar"
            :height="260"
            unit="บาท"
            stacked
            :labels="s.revenue.map((r) => period(r.period))"
            :datasets="[
              {
                label: 'ชำระแล้ว',
                data: s.revenue.map((r) => r.paid),
                color: '#18181b',
              },
              {
                label: 'ค้างรับ',
                data: s.revenue.map((r) => r.outstanding),
                color: '#ff4d2e',
              },
            ]"
          />
        </v-card>
        <v-card class="pa-5">
          <div class="section-title">
            <v-icon icon="mdi-chart-line" color="secondary" />เหตุการณ์ทั้งระบบ
            30 วัน
          </div>
          <Chart
            type="line"
            :height="220"
            :legend="false"
            :labels="
              s.eventsByDay.map(
                (d) => d.date.slice(8) + '/' + d.date.slice(5, 7),
              )
            "
            :datasets="[
              {
                label: 'เหตุการณ์',
                data: s.eventsByDay.map((d) => d.n),
                color: '#ff4d2e',
              },
            ]"
          />
        </v-card>
        <!-- เหตุการณ์ 24 ชม. / ส่ง LINE / ส่ง Push — อยู่ใต้กราฟเหตุการณ์ 30 วัน -->
        <v-row class="mt-1">
          <v-col cols="12" sm="4"
            ><StatCard
              icon="mdi-bell-ring-outline"
              label="เหตุการณ์ 24 ชม."
              :value="num(s.events24h)"
              sub="นับจำนวนเท่านั้น ไม่เห็นเนื้อหา"
          /></v-col>
          <v-col v-for="(v, k) in s.delivery" :key="k" cols="12" sm="4"
            ><StatCard
              :icon="CHANNEL[k]?.[1]"
              :label="`ส่ง ${CHANNEL[k]?.[0]} (7 วัน)`"
              :value="num(v.sent)"
              :sub="v.failed ? `ไม่สำเร็จ ${v.failed}` : 'สำเร็จทั้งหมด'"
              to="/admin/notifications"
          /></v-col>
        </v-row>
        <!-- ตารางโครงการ: ต่อใต้การ์ดสถิติทันที ไม่เว้นช่องว่าง -->
        <v-card class="pa-4 mt-4">
          <div class="section-title px-1">
            <v-icon icon="mdi-trophy" color="secondary" />โครงการ
          </div>
          <v-table density="comfortable">
            <thead>
              <tr>
                <th>โครงการ</th>
                <th class="text-right">บ้าน</th>
                <th class="text-right">สมัครใช้งาน</th>
                <th class="text-right">MRR</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="p in s.topProjects"
                :key="p.id"
                class="clickable"
                @click="$router.push(`/manage/projects/${p.id}`)"
              >
                <td>{{ p.name }}</td>
                <td class="text-right">{{ p.houses }}</td>
                <td class="text-right">
                  {{ p.subscribed }} ({{
                    p.houses ? Math.round((p.subscribed / p.houses) * 100) : 0
                  }}%)
                </td>
                <td class="text-right">{{ baht0(p.mrr) }}</td>
              </tr>
            </tbody>
          </v-table>
        </v-card>
      </v-col>
      <v-col cols="12" lg="4">
        <v-card class="pa-5 mb-4">
          <div class="section-title">
            <v-icon
              icon="mdi-package-variant"
              color="primary"
            />สมาชิกตามแพ็กเกจ
          </div>
          <Chart
            type="doughnut"
            :height="190"
            unit="บ้าน"
            :labels="s.subsByPackage.map((x) => x.k)"
            :datasets="[{ data: s.subsByPackage.map((x) => x.n) }]"
          />
        </v-card>
        <v-card class="pa-5 mb-4">
          <div class="section-title">
            <v-icon icon="mdi-home-analytics" color="info" />สถานะบ้าน
          </div>
          <Chart
            type="doughnut"
            :height="190"
            unit="หลัง"
            :labels="s.housesByStatus.map((x) => HOUSE_STATUS[x.k]?.[0] || x.k)"
            :datasets="[
              {
                data: s.housesByStatus.map((x) => x.n),
                colors: s.housesByStatus.map(
                  (x) =>
                    ({
                      occupied: '#ff4d2e',
                      transferred: '#ff9a6b',
                      reserved: '#3b82f6',
                      vacant: '#d4d4d8',
                    })[x.k],
                ),
              },
            ]"
          />
        </v-card>
        <v-card class="pa-5 mb-4">
          <div class="section-title">
            <v-icon icon="mdi-devices" color="success" />อุปกรณ์
          </div>
          <div
            v-for="d in s.devicesByKind"
            :key="d.k"
            class="d-flex align-center ga-3 py-1"
          >
            <v-icon :icon="DEVICE[d.k]?.[1]" /><span class="mr-auto">{{
              DEVICE[d.k]?.[0] || d.k
            }}</span
            ><span class="muted">{{ d.online }}/{{ d.n }}</span>
          </div>
        </v-card>
        <v-card class="pa-5">
          <div class="section-title">
            <v-icon icon="mdi-database" color="info" />ที่เก็บข้อมูล
          </div>
          <div class="d-flex flex-column ga-2">
            <v-chip
              prepend-icon="mdi-database"
              :color="st.postgres === 'postgres' ? 'success' : 'warning'"
              variant="tonal"
              >ข้อมูลถาวร:
              {{
                st.postgres === "postgres"
                  ? "PostgreSQL"
                  : "Postgres ในตัว (ทดลอง)"
              }}</v-chip
            >
            <v-chip
              prepend-icon="mdi-leaf"
              :color="st.events === 'mongodb' ? 'success' : 'warning'"
              variant="tonal"
              >เหตุการณ์/พลังงาน:
              {{
                st.events === "mongodb" ? "MongoDB" : "ไฟล์ในเครื่อง"
              }}</v-chip
            >
            <v-chip
              prepend-icon="mdi-filmstrip"
              :color="st.media === 'mongodb-gridfs' ? 'success' : 'warning'"
              variant="tonal"
              >รูป/วิดีโอ:
              {{
                st.media === "mongodb-gridfs"
                  ? "MongoDB GridFS"
                  : "ไฟล์ในเครื่อง"
              }}</v-chip
            >
          </div>
          <div class="mt-4">
            <div v-for="r in s.usersByRole" :key="r.k" class="d-flex py-1">
              <span class="mr-auto" style="opacity: 0.75">{{ ROLE[r.k] }}</span
              ><b>{{ r.n }}</b>
            </div>
          </div>
        </v-card>
      </v-col>
    </v-row>
  </template>
  <div v-else class="text-center pa-10">
    <v-progress-circular indeterminate color="primary" />
  </div>
</template>
