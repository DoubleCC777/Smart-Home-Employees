<script setup>
import { ref, computed, onMounted, watch } from "vue";
import { get, put, post, delWithPin, session } from "../../api.js";
import { baht, dateTime } from "../../lib/format.js";
import { toast } from "../../lib/toast.js";
import { vDigits, formatDigits, parseDigits } from "../../lib/digits.js";
import PageHead from "../../components/PageHead.vue";
import Confirm from "../../components/Confirm.vue";
import PinDialog from "../../components/PinDialog.vue";

const s = ref(null);
const busy = ref("");
const testTo = ref("");
const preview = ref(null);
const backups = ref(null);
async function testEmail() {
  busy.value = "etest";
  try {
    const r = await post("/admin/email/test", { to: testTo.value });
    r.ok
      ? toast.ok("ส่งอีเมลทดสอบแล้ว ตรวจกล่องจดหมาย")
      : toast.err(new Error(r.error));
  } catch (e) {
    toast.err(e);
  } finally {
    busy.value = "";
  }
}
async function showPreview() {
  busy.value = "prev";
  try {
    preview.value = await get("/admin/reports/monthly");
  } catch (e) {
    toast.err(e);
  } finally {
    busy.value = "";
  }
}
async function sendReport() {
  busy.value = "rsend";
  try {
    const r = await post("/admin/reports/send", {});
    r.ok
      ? toast.ok(`ส่งรายงานงวด ${r.period} ถึง ${r.recipients} อีเมลแล้ว`)
      : toast.err(new Error(r.error));
  } catch (e) {
    toast.err(e);
  } finally {
    busy.value = "";
  }
}
async function loadBackups() {
  try {
    backups.value = await get("/admin/backups");
  } catch {
    /* ไม่บล็อกหน้า */
  }
}
async function backupNow() {
  busy.value = "bk";
  try {
    const r = await post("/admin/backups");
    toast.ok(
      `สำรองข้อมูลแล้ว (${r.tables} ตาราง${r.mongoCollections ? ` + ${r.mongoCollections} คอลเลกชัน` : ""})`,
    );
    await loadBackups();
  } catch (e) {
    toast.err(e);
  } finally {
    busy.value = "";
  }
}
// ดาวน์โหลด/ลบไฟล์สำรอง: ต้องกด "ยืนยัน" แล้วกรอก PIN 6 หลัก (หลังบ้านตรวจ PIN ซ้ำอีกชั้น)
async function downloadBackup(name, pin) {
  const r = await fetch(`/api/admin/backups/${name}/download`, {
    headers: { Authorization: `Bearer ${session.token}`, "X-Confirm-Pin": pin },
  });
  if (!r.ok)
    throw new Error(
      (await r.json().catch(() => ({}))).error || "ดาวน์โหลดไม่สำเร็จ",
    );
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
async function removeBackup(name, pin) {
  await delWithPin(`/admin/backups/${name}`, pin);
  toast.ok("ลบไฟล์สำรองแล้ว");
  await loadBackups();
}
// 2 ขั้น: (1) กล่องยืนยัน "ลบ/ดาวน์โหลด?" -> (2) กล่องกรอก PIN เพื่อตรวจสิทธิ์ แล้วจึงทำรายการ
const bkAsk = ref(null); // { kind: 'download' | 'remove', name }
const bkDlg = ref(false); // ขั้นที่ 1 (แยกจาก bkAsk เพื่อให้ข้อความไม่เปลี่ยนระหว่างกล่องกำลังปิด)
const pinDlg = ref(false); // ขั้นที่ 2
const askBackup = (kind, name) => {
  bkAsk.value = { kind, name };
  bkDlg.value = true;
};
function toPinStep() {
  bkDlg.value = false;
  pinDlg.value = true;
}
// PinDialog เรียกพร้อม PIN — โยน error กลับ (เช่น PIN ผิด) แล้วกล่องจะให้กรอกใหม่เอง
const runBackup = (pin) =>
  bkAsk.value.kind === "download" ? downloadBackup(bkAsk.value.name, pin) : removeBackup(bkAsk.value.name, pin);
const kb = (n) =>
  n > 1048576
    ? `${(n / 1048576).toFixed(1)} MB`
    : `${Math.max(1, Math.round(n / 1024))} KB`;
const calcUnits = ref(0); // เริ่มที่ 0 รอให้พิมพ์จำนวนหน่วยเอง
const calc = ref(null);
// การ์ดเปรียบเทียบ 2 แบบ · ตัวที่ถูกกว่าได้กรอบสี + ป้าย "ถูกกว่า"
const calcDiff = computed(() =>
  calc.value ? Math.abs(calc.value.normal.total - calc.value.tou.total) : 0,
);
const calcPlans = computed(() => {
  if (!calc.value) return [];
  const { normal, tou } = calc.value;
  const touCheaper = tou.total < normal.total;
  return [
    {
      key: "normal",
      name: "อัตราปกติ",
      sub: `อัตราก้าวหน้า ${normal.scheme}`,
      icon: "mdi-lightning-bolt",
      color: "#f59e0b",
      data: normal,
      best: !touCheaper && normal.total !== tou.total,
    },
    {
      key: "tou",
      name: "TOU",
      sub: `${tou.scheme} · ใช้ช่วง Peak 45%`,
      icon: "mdi-clock-time-four-outline",
      color: "#8b5cf6",
      data: tou,
      best: touCheaper,
    },
  ];
});
async function load() {
  s.value = await get("/admin/settings");
  runCalc();
}
async function save(sec) {
  busy.value = sec;
  try {
    s.value = await put(`/admin/settings/${sec}`, s.value[sec]);
    toast.ok("บันทึกแล้ว");
    runCalc();
  } catch (e) {
    toast.err(e);
  } finally {
    busy.value = "";
  }
}
async function runCalc() {
  const units = Number(calcUnits.value);
  if (!Number.isFinite(units) || calcUnits.value === "") return; // ช่องว่างระหว่างพิมพ์: ยังไม่คำนวณ
  calc.value = await get("/energy/calculate", { units });
}
// รอให้พิมพ์เสร็จก่อนค่อยคำนวณ (ไม่ยิง API ทุกตัวอักษร)
let calcTimer;
watch(calcUnits, () => {
  clearTimeout(calcTimer);
  calcTimer = setTimeout(runCalc, 250);
});
onMounted(() => {
  load();
  loadBackups();
});
</script>
<template>
  <PageHead
    title="ตั้งค่าระบบ"
    sub="ข้อมูลบริษัทบนใบแจ้งหนี้ อัตราค่าไฟสำหรับพยากรณ์ และโหมดเดโม"
  />
  <v-row v-if="s">
    <v-col cols="12" lg="6">
      <v-card class="pa-5 mb-4">
        <div class="section-title">
          <v-icon icon="mdi-domain" color="primary" />ข้อมูลบริษัท (ใบแจ้งหนี้)
        </div>
        <v-row dense class="spaced-fields">
          <v-col cols="12"
            ><v-text-field v-model="s.company.name" label="ชื่อบริษัท"
          /></v-col>
          <v-col cols="12" sm="6"
            ><v-text-field
              v-model="s.company.taxId"
              label="เลขประจำตัวผู้เสียภาษี"
          /></v-col>
          <v-col cols="12" sm="6"
            ><v-text-field v-model="s.company.phone" label="โทรศัพท์"
          /></v-col>
          <v-col cols="12"
            ><v-textarea v-model="s.company.address" label="ที่อยู่" rows="2"
          /></v-col>
          <v-col cols="12" sm="6"
            ><v-text-field v-model="s.company.email" label="อีเมล"
          /></v-col>
          <v-col cols="12" sm="6"
            ><v-text-field v-model="s.company.bank" label="บัญชีรับชำระ"
          /></v-col>
          <v-col cols="12" sm="6"
            ><v-text-field v-model="s.company.promptpay" label="รหัสพร้อมเพย์ (สร้าง QR ชำระเงินในใบแจ้งหนี้)"
              hint="เบอร์มือถือ 10 หลัก หรือเลขผู้เสียภาษี 13 หลัก · เว้นว่าง = ใช้ QR ตัวอย่าง" persistent-hint
          /></v-col>
        </v-row>
        <v-btn
          class="mt-4"
          color="primary"
          variant="elevated"
          :loading="busy === 'company'"
          @click="save('company')"
          >บันทึก</v-btn
        >
      </v-card>
      <v-card class="pa-5 mb-4">
        <div class="section-title">
          <v-icon icon="mdi-receipt-text" color="secondary" />ใบแจ้งหนี้
        </div>
        <v-row dense
          ><v-col cols="6"
            ><v-text-field
              v-model.number="s.invoice.dueDay"
              type="number"
              label="ครบกำหนดวันที่ (ของเดือน)" /></v-col
          ><v-col cols="6"
            ><v-text-field
              v-model.number="s.invoice.vatPct"
              type="number"
              label="VAT (%)" /></v-col
        ></v-row>
        <v-switch
          v-model="s.invoice.autoSend"
          color="primary"
          hide-details
          density="compact"
          class="mt-2"
          label="ส่งใบแจ้งหนี้ให้เจ้าของบ้านอัตโนมัติ (อีเมล + LINE + ในแอป)"
        />
        <v-row v-if="s.invoice.autoSend" dense class="mt-1">
          <v-col cols="6"
            ><v-text-field
              v-model.number="s.invoice.remindDays"
              type="number"
              min="1"
              max="30"
              label="เตือนก่อนครบกำหนด (วัน)"
          /></v-col>
          <v-col cols="6"
            ><v-text-field
              v-model.number="s.invoice.repeatDays"
              type="number"
              min="1"
              max="60"
              label="เตือนซ้ำเมื่อเกินกำหนดทุก (วัน)"
          /></v-col>
        </v-row>
        <div class="text-caption" style="opacity: 0.6">
          ส่งเมื่อออกใบแจ้งหนี้ · เตือนก่อนครบกำหนดหนึ่งครั้ง ·
          เตือนซ้ำเมื่อเกินกำหนด · ต้องตั้งค่าอีเมลด้านล่าง และ/หรือเชื่อม LINE
          ไว้
        </div>
        <v-btn
          class="mt-4"
          variant="tonal"
          :loading="busy === 'invoice'"
          @click="save('invoice')"
          >บันทึก</v-btn
        >
      </v-card>
      <v-card class="pa-5 mb-4">
        <div class="section-title">
          <v-icon icon="mdi-email-outline" color="primary" />อีเมล (SMTP)
        </div>
        <v-switch
          v-model="s.email.enabled"
          color="primary"
          hide-details
          density="compact"
          label="เปิดใช้การส่งอีเมล"
        />
        <v-row dense class="spaced-fields mt-3">
          <v-col cols="8"
            ><v-text-field
              v-model="s.email.host"
              label="เซิร์ฟเวอร์ SMTP"
              placeholder="smtp.gmail.com"
          /></v-col>
          <v-col cols="4"
            ><v-text-field
              v-model.number="s.email.port"
              type="number"
              label="พอร์ต"
          /></v-col>
          <v-col cols="12"
            ><v-switch
              v-model="s.email.secure"
              color="primary"
              hide-details
              density="compact"
              label="ใช้ SSL/TLS โดยตรง (พอร์ต 465) — ปิดไว้สำหรับพอร์ต 587"
          /></v-col>
          <v-col cols="6"
            ><v-text-field
              v-model="s.email.user"
              label="ผู้ใช้"
              autocomplete="off"
          /></v-col>
          <v-col cols="6"
            ><v-text-field
              v-model="s.email.pass"
              label="รหัสผ่าน / App Password"
              type="password"
              autocomplete="new-password"
          /></v-col>
          <v-col cols="12"
            ><v-text-field
              v-model="s.email.from"
              label="อีเมลผู้ส่ง"
              placeholder="Smart Home &lt;no-reply@company.com&gt;"
          /></v-col>
        </v-row>
        <v-btn
          class="mt-4"
          color="primary"
          variant="elevated"
          :loading="busy === 'email'"
          @click="save('email')"
          >บันทึก</v-btn
        >
        <v-divider class="my-5" />
        <div class="sub-title">ทดสอบการส่งอีเมล</div>
        <div class="d-flex ga-3 align-center">
          <v-text-field
            v-model="testTo"
            label="ส่งทดสอบไปที่"
            placeholder="you@example.com"
            density="compact"
            hide-details
            class="flex-grow-1"
          />
          <v-btn
            variant="tonal"
            height="40"
            prepend-icon="mdi-send"
            :loading="busy === 'etest'"
            :disabled="!testTo"
            @click="testEmail"
            >ส่งทดสอบ</v-btn
          >
        </div>
        <div class="text-caption mt-2" style="opacity: 0.6">
          บันทึกก่อนแล้วจึงกดส่งทดสอบ · Gmail ต้องใช้ App Password
        </div>
      </v-card>
      <v-card class="pa-5 mb-4">
        <div class="section-title">
          <v-icon
            icon="mdi-file-chart-outline"
            color="secondary"
          />รายงานประจำเดือนถึงแอดมิน
        </div>
        <v-switch
          v-model="s.report.enabled"
          color="primary"
          hide-details
          density="compact"
          label="ส่งรายงานอัตโนมัติทางอีเมล"
        />
        <v-row dense class="spaced-fields mt-3">
          <v-col cols="12" sm="8"
            ><v-text-field
              v-model="s.report.recipients"
              label="อีเมลผู้รับ (คั่นด้วยจุลภาค)"
          /></v-col>
          <v-col cols="12" sm="4"
            ><v-text-field
              v-model.number="s.report.day"
              type="number"
              min="1"
              max="28"
              label="ส่งวันที่ของเดือน"
          /></v-col>
        </v-row>
        <div class="text-caption mt-3" style="opacity: 0.6">
          สรุปรายได้ ค้างชำระ และอุปกรณ์ออฟไลน์ของเดือนที่แล้ว ส่งหลัง 08:00
          น.<span v-if="s.report.lastPeriod">
            · ส่งล่าสุดงวด {{ s.report.lastPeriod }}</span
          >
        </div>
        <div class="d-flex ga-2 flex-wrap mt-4">
          <v-btn
            color="primary"
            variant="elevated"
            :loading="busy === 'report'"
            @click="save('report')"
            >บันทึก</v-btn
          >
          <v-btn
            variant="tonal"
            prepend-icon="mdi-eye-outline"
            :loading="busy === 'prev'"
            @click="showPreview"
            >ดูตัวอย่าง</v-btn
          >
          <v-btn
            variant="tonal"
            prepend-icon="mdi-send"
            :loading="busy === 'rsend'"
            @click="sendReport"
            >ส่งตอนนี้</v-btn
          >
        </div>
      </v-card>
      <v-card class="pa-5">
        <div class="section-title">
          <v-icon icon="mdi-flask" color="warning" />โหมดเดโม
        </div>
        <v-switch
          v-model="s.app.demoMode"
          color="warning"
          hide-details
          label="จำลองอุปกรณ์ออนไลน์และค่าไฟรายชั่วโมงต่อเนื่อง"
        />
        <div class="text-caption" style="opacity: 0.6">
          เปิดไว้สำหรับนำเสนอลูกค้า · ปิดเมื่อใช้งานจริง
          (อุปกรณ์จริงจะส่งสัญญาณเอง)
        </div>
        <v-btn
          class="mt-4"
          variant="tonal"
          :loading="busy === 'app'"
          @click="save('app')"
          >บันทึก</v-btn
        >
      </v-card>
    </v-col>
    <v-col cols="12" lg="6">
      <v-card class="pa-5">
        <div class="section-title">
          <v-icon icon="mdi-lightning-bolt" color="secondary" />อัตราค่าไฟ
          (ใช้พยากรณ์ค่าไฟของลูกบ้าน)
        </div>
        <v-row dense class="spaced-fields">
          <v-col cols="6" sm="4"
            ><v-text-field
              v-model.number="s.tariff.ft"
              type="number"
              step="0.0001"
              label="ค่า Ft (บาท/หน่วย)"
          /></v-col>
          <v-col cols="6" sm="4"
            ><v-text-field
              v-model.number="s.tariff.vatPct"
              type="number"
              label="VAT (%)"
          /></v-col>
          <v-col cols="6" sm="4"
            ><v-text-field
              v-model.number="s.tariff.buybackRate"
              type="number"
              step="0.01"
              label="รับซื้อไฟโซลาร์ (บาท/หน่วย)"
          /></v-col>
          <v-col cols="6"
            ><v-text-field
              v-model.number="s.tariff.tou.peak"
              type="number"
              step="0.0001"
              label="TOU On-Peak"
          /></v-col>
          <v-col cols="6"
            ><v-text-field
              v-model.number="s.tariff.tou.offPeak"
              type="number"
              step="0.0001"
              label="TOU Off-Peak"
          /></v-col>
        </v-row>
        <div class="text-caption mt-2" style="opacity: 0.6">
          อัตราก้าวหน้าบ้านอยู่อาศัย (1.1.1 / 1.1.2) ใช้ตามโครงสร้างที่ประกาศ ·
          ค่า Ft ปรับทุก 4 เดือนตามประกาศ กกพ. (ค่าเริ่มต้น
          {{ s.tariffDefault.ft }})
        </div>
        <v-btn
          class="mt-4"
          color="primary"
          variant="elevated"
          :loading="busy === 'tariff'"
          @click="save('tariff')"
          >บันทึกอัตรา</v-btn
        >
        <v-divider class="my-5" />
        <!-- ทดลองคำนวณ: พิมพ์จำนวนหน่วยในช่องขวาบน แล้วเทียบอัตราปกติกับ TOU -->
        <div class="calc">
          <div class="calc-head">
            <div>
              <div class="section-title mb-1">
                <v-icon
                  icon="mdi-calculator-variant-outline"
                  color="info"
                />ทดลองคำนวณค่าไฟ
              </div>
              <div class="muted text-caption">
                ประมาณค่าไฟต่อเดือนของบ้าน 1 หลัง จากอัตราด้านบน (รวม Ft และ
                VAT)
              </div>
            </div>
            <label class="calc-units">
              <!-- แสดงแบบมีจุลภาค เช่น 34,444 แต่เก็บค่าเป็นตัวเลข 34444 -->
              <input
                :value="formatDigits(calcUnits)"
                v-digits.comma
                aria-label="จำนวนหน่วย"
                @input="calcUnits = parseDigits($event.target.value)"
                placeholder="0"
              />
              <span>หน่วย/เดือน</span>
            </label>
          </div>

          <v-row v-if="calc" dense class="mt-1">
            <v-col v-for="pl in calcPlans" :key="pl.key" cols="12" sm="6">
              <div class="plan" :class="{ best: pl.best }">
                <div class="plan-top">
                  <span class="plan-ic" :style="{ color: pl.color }"
                    ><v-icon :icon="pl.icon" size="15"
                  /></span>
                  <div class="mr-auto">
                    <div class="plan-name">{{ pl.name }}</div>
                    <div class="muted text-caption">{{ pl.sub }}</div>
                  </div>
                  <span v-if="pl.best && calcDiff > 0" class="plan-badge">
                    <v-icon icon="mdi-check-circle" size="11" />ถูกกว่า
                    {{ baht(calcDiff) }}
                  </span>
                </div>
                <div class="plan-total">{{ baht(pl.data.total) }}</div>
                <div
                  class="muted text-caption"
                  style="font-size: 0.68rem !important"
                >
                  เฉลี่ย
                  {{
                    pl.data.units ? baht(pl.data.total / pl.data.units) : "-"
                  }}
                  / หน่วย
                </div>
              </div>
            </v-col>
          </v-row>
        </div>
      </v-card>
      <v-card class="pa-5 mt-4">
        <div class="section-title">
          <v-icon
            icon="mdi-database-arrow-down-outline"
            color="primary"
          />สำรองข้อมูล<v-spacer /><v-btn
            color="primary"
            variant="elevated"
            size="small"
            prepend-icon="mdi-backup-restore"
            :loading="busy === 'bk'"
            @click="backupNow"
            >สำรองตอนนี้</v-btn
          >
        </div>
        <div v-if="backups" class="d-flex flex-wrap ga-2 mb-2">
          <v-chip
            size="small"
            variant="tonal"
            color="success"
            prepend-icon="mdi-clock-outline"
            >อัตโนมัติทุกวัน หลัง 03:00 · เก็บ
            {{ backups.keep }} ไฟล์ล่าสุด</v-chip
          >
          <v-chip
            size="small"
            variant="tonal"
            :color="backups.encrypted ? 'success' : 'warning'"
            :prepend-icon="
              backups.encrypted ? 'mdi-lock' : 'mdi-lock-open-variant-outline'
            "
            >{{
              backups.encrypted
                ? "เข้ารหัสไฟล์สำรอง"
                : "ไม่เข้ารหัส (ตั้ง BACKUP_KEY)"
            }}</v-chip
          >
        </div>
        <div
          v-for="b in backups?.items || []"
          :key="b.name"
          class="d-flex align-center ga-2 py-2"
          style="border-bottom: 1px solid var(--line)"
        >
          <div class="mr-auto" style="min-width: 0">
            <div
              class="text-body-2 font-weight-medium"
              style="word-break: break-all"
            >
              {{ b.name }}
            </div>
            <div class="text-caption" style="opacity: 0.6">
              {{ dateTime(b.at) }} · {{ kb(b.size) }}
            </div>
          </div>
          <v-btn
            icon="mdi-download"
            size="small"
            variant="text"
            aria-label="ดาวน์โหลด"
            title="ดาวน์โหลด"
            @click="askBackup('download', b.name)"
          /><v-btn
            icon="mdi-delete"
            size="small"
            variant="text"
            color="error"
            aria-label="ลบ"
            title="ลบ"
            @click="askBackup('remove', b.name)"
          />
        </div>
        <Confirm
          v-model="bkDlg"
          :title="bkAsk?.kind === 'download' ? 'ดาวน์โหลดไฟล์สำรอง?' : 'ลบไฟล์สำรอง?'"
          :confirm-text="bkAsk?.kind === 'download' ? 'ดาวน์โหลด' : 'ลบ'"
          :color="bkAsk?.kind === 'download' ? 'primary' : 'error'"
          @confirm="toPinStep"
        >
          <b>{{ bkAsk?.name }}</b>
          <div v-if="bkAsk?.kind === 'remove'" class="mt-1 text-body-2">ลบแล้วกู้คืนไม่ได้</div>
        </Confirm>
        <PinDialog
          v-model="pinDlg"
          :subtitle="`ยืนยันสิทธิ์${bkAsk?.kind === 'download' ? 'ดาวน์โหลด' : 'ลบ'} ${bkAsk?.name || ''}`"
          :action="runBackup"
        />
        <div
          v-if="backups && !backups.items.length"
          class="text-caption"
          style="opacity: 0.6"
        >
          ยังไม่มีไฟล์สำรอง
        </div>
        <v-alert
          type="info"
          variant="tonal"
          density="compact"
          class="mt-3"
          style="font-size: 0.8rem"
          >สำรองข้อมูลลูกค้า บ้าน ใบแจ้งหนี้ ตั้งค่า และเหตุการณ์/พลังงาน
          <b>ไม่รวมไฟล์รูปและคลิป</b> (ไฟล์ใหญ่ ให้สำรองด้วย mongodump แยก)
          เก็บไฟล์ไว้นอกเครื่องเซิร์ฟเวอร์ด้วย · กู้คืน: หยุดเซิร์ฟเวอร์แล้วรัน
          <code>npm run restore -- &lt;ไฟล์&gt; --yes</code> ในโฟลเดอร์
          backend</v-alert
        >
      </v-card>
    </v-col>
  </v-row>
  <v-dialog
    :model-value="!!preview"
    max-width="680"
    scrollable
    @update:model-value="preview = null"
  >
    <v-card v-if="preview"
      ><v-card-title class="text-subtitle-1 font-weight-bold"
        >ตัวอย่างรายงาน · {{ preview.subject }}</v-card-title
      ><v-card-text
        ><iframe
          :srcdoc="preview.html"
          sandbox=""
          style="
            width: 100%;
            height: 480px;
            border: 0;
            background: #fff;
            border-radius: 8px;
          " /></v-card-text
      ><v-card-actions
        ><v-spacer /><v-btn @click="preview = null">ปิด</v-btn></v-card-actions
      ></v-card
    >
  </v-dialog>
</template>

<style scoped>
/* ข้อมูลบริษัท: เว้นระยะระหว่างช่องให้ห่างขึ้น (ทั้งแนวตั้งและแนวนอน) */
.spaced-fields {
  margin: -10px -12px;
}
/* ชื่อช่องที่ลอยอยู่บนกรอบ (ตอนมีค่าแล้ว) ใหญ่ขึ้น อ่านง่าย — ปกติ Vuetify ย่อเหลือ 0.75 */
:deep(.v-field-label--floating) {
  --v-field-label-scale: 0.88em;
  font-weight: 500;
}
.sub-title {
  font-weight: 600;
  font-size: 0.9rem;
  margin-bottom: 12px;
}
.spaced-fields > [class*="v-col"] {
  padding: 10px 12px;
}
/* ---- ทดลองคำนวณค่าไฟ ---- */
.calc-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.calc-units {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 6px 14px;
  border-radius: 12px;
  cursor: text;
  background: var(--hover);
  border: 1px solid var(--line-2);
  transition:
    border-color 0.2s,
    box-shadow 0.2s;
}
.calc-units:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}
.calc-units input {
  width: 10ch;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: inherit;
  text-align: right;
  font-size: 1.4rem;
  font-weight: 700;
  letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums;
}
.calc-units span {
  color: var(--muted);
  font-size: 0.8rem;
  font-weight: 600;
  white-space: nowrap;
}

.calc-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin: 10px 0 2px;
}
.calc-presets button {
  padding: 1px 9px;
  border-radius: 999px;
  font-size: 0.7rem;
  font-weight: 600;
  color: var(--muted);
  border: 1px solid var(--line-2);
  background: transparent;
  transition: all 0.15s;
  font-variant-numeric: tabular-nums;
}
.calc-presets button:hover {
  color: inherit;
  background: var(--hover);
}
.calc-presets button.on {
  color: var(--accent);
  border-color: var(--accent);
  background: var(--accent-soft);
}

.plan {
  height: 100%;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--hover);
  border: 1px solid var(--line-2);
  transition:
    border-color 0.2s,
    box-shadow 0.2s;
}
.plan.best {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-soft);
}
.plan-top {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}
.plan-ic {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: 7px;
  background: currentColor;
}
.plan-ic :deep(.v-icon) {
  color: #fff;
}
.plan-name {
  font-weight: 700;
  font-size: 0.85rem;
  line-height: 1.2;
}
.plan-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 7px;
  border-radius: 999px;
  white-space: nowrap;
  font-size: 0.65rem;
  font-weight: 700;
  color: var(--accent);
  background: var(--accent-soft);
}
.plan-total {
  font-size: 1.2rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}
</style>
