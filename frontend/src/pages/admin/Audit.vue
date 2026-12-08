<script setup>
import { ref } from "vue";
import { dateTime, period } from "../../lib/format.js";
import { useServerTable } from "../../lib/useServerTable.js";
import PageHead from "../../components/PageHead.vue";

const filters = ref({ q: "", action: null, from: "", to: "" });
const t = useServerTable("/admin/audit", filters, { size: 10 }); // เปิดหน้ามาแสดง 10 รายการเสมอ
const actions = ref([]);
const load = async (o) => {
  await t.load(o);
};
const LABEL = {
  user: "ผู้ใช้",
  project: "โครงการ",
  house: "บ้าน",
  device: "อุปกรณ์",
  invoice: "ใบแจ้งหนี้",
  package: "แพ็กเกจ",
  subscription: "แพ็กเกจบ้าน",
  membership: "สมาชิกบ้าน",
  invitation: "คำเชิญ",
  settings: "ตั้งค่า",
  template: "เทมเพลต",
  media: "สื่อ",
  rules: "กฎตรวจจับ",
  geofence: "Geofence",
  line: "LINE",
  backup: "สำรองข้อมูล",
  auth: "ความปลอดภัย",
  export: "ส่งออกไฟล์",
  privacy: "PDPA",
  report: "รายงาน",
};
// แปลรหัสการกระทำ (เช่น invoice.paid) เป็นประโยคภาษาไทย — รหัสเดิมยังแสดงตัวเล็กไว้ด้านล่างเผื่อค้นหา/ตรวจสอบ
const ACTION_TH = {
  "auth.locked": "บัญชีถูกล็อก (ใส่รหัสผ่านผิดหลายครั้ง)",
  "auth.pin.locked": "PIN ถูกล็อก (ใส่ PIN ผิดหลายครั้ง)",
  "user.create": "สร้างผู้ใช้ใหม่",
  "user.update": "แก้ไขข้อมูลผู้ใช้",
  "user.activate": "เปิดใช้งานบัญชีผู้ใช้",
  "user.suspend": "ระงับบัญชีผู้ใช้",
  "user.password.reset": "รีเซ็ตรหัสผ่านให้ผู้ใช้",
  "user.password.change": "เปลี่ยนรหัสผ่านของตัวเอง",
  "user.pin.set": "ตั้ง/เปลี่ยน PIN",
  "backup.create": "สร้างไฟล์สำรองข้อมูล",
  "backup.download": "ดาวน์โหลดไฟล์สำรองข้อมูล",
  "backup.delete": "ลบไฟล์สำรองข้อมูล",
  "backup.startup": "สำรองข้อมูลอัตโนมัติตอนเปิดระบบ",
  "backup.auto": "สำรองข้อมูลอัตโนมัติตามรอบ",
  "package.upsert": "เพิ่ม/แก้ไขแพ็กเกจ",
  "subscription.trial": "ตั้งแพ็กเกจบ้านเป็นทดลองใช้",
  "subscription.active": "เปิดใช้แพ็กเกจของบ้าน",
  "subscription.expired": "ตั้งแพ็กเกจบ้านเป็นหมดอายุ",
  "subscription.cancelled": "ยกเลิกแพ็กเกจของบ้าน",
  "invoice.generate": "ออกใบแจ้งหนี้ประจำเดือน",
  "invoice.paid": "บันทึกรับชำระใบแจ้งหนี้",
  "invoice.issued": "ยกเลิกการรับชำระ (กลับเป็นรอชำระ)",
  "invoice.overdue": "ตั้งใบแจ้งหนี้เป็นค้างชำระ",
  "invoice.void": "ยกเลิกใบแจ้งหนี้",
  "device.create": "เพิ่มอุปกรณ์",
  "device.update": "แก้ไขอุปกรณ์",
  "device.delete": "ลบอุปกรณ์",
  "device.control.on": "สั่งเปิดอุปกรณ์",
  "device.control.off": "สั่งปิดอุปกรณ์",
  "device.control.lock": "สั่งล็อกประตู",
  "device.control.unlock": "สั่งปลดล็อกประตู",
  "geofence.set": "ตั้งพิกัดบ้าน (Geofence)",
  "house.mode.home": 'เปลี่ยนโหมดบ้านเป็น "อยู่บ้าน"',
  "house.mode.away": 'เปลี่ยนโหมดบ้านเป็น "ไม่อยู่บ้าน"',
  "project.create": "สร้างโครงการ",
  "project.update": "แก้ไขโครงการ",
  "project.delete": "ลบโครงการ",
  "project.staff.add": "เพิ่มเจ้าหน้าที่โครงการ",
  "project.staff.remove": "นำเจ้าหน้าที่ออกจากโครงการ",
  "house.create": "เพิ่มบ้าน",
  "house.bulk_create": "เพิ่มบ้านหลายหลังพร้อมกัน",
  "house.update": "แก้ไขข้อมูลบ้าน",
  "house.delete": "ลบบ้าน",
  "invitation.create": "สร้างคำเชิญเข้าบ้าน",
  "invitation.redeem": "ใช้คำเชิญเข้าร่วมบ้าน",
  "invitation.revoke": "ยกเลิกคำเชิญ",
  "membership.role.owner": "ตั้งสมาชิกเป็นเจ้าของบ้าน",
  "membership.role.member": "ตั้งสมาชิกเป็นลูกบ้าน",
  "membership.approve": "อนุมัติสมาชิกเข้าบ้าน",
  "membership.revoke": "นำสมาชิกออกจากบ้าน",
  "media.snapshot": "อัปโหลดรูปจากกล้อง",
  "media.clip": "อัปโหลดคลิปวิดีโอ",
  "line.link": "เชื่อมบัญชี LINE",
  "line.unlink": "ยกเลิกการเชื่อม LINE",
  "template.update": "แก้ไขเทมเพลตข้อความแจ้งเตือน",
  "privacy.consent": "ยอมรับ/เปลี่ยนความยินยอม PDPA",
  "privacy.export": "ขอส่งออกข้อมูลส่วนบุคคล",
  "privacy.delete.request": "ขอลบข้อมูลส่วนบุคคล",
  "privacy.request.reject": "ปฏิเสธคำขอข้อมูลส่วนบุคคล",
  "privacy.request.create": "บันทึกคำขอข้อมูลส่วนบุคคลแทนผู้ใช้",
  "privacy.request.execute": "ดำเนินการคำขอข้อมูลส่วนบุคคล",
  "export.projects": "ส่งออกรายชื่อสถานที่ (Excel/PDF)",
  "export.houses": "ส่งออกรายชื่อบ้านทั้งหมด (Excel/PDF)",
  "report.send": "ส่งรายงานรายเดือน",
  "report.auto": "ส่งรายงานรายเดือนอัตโนมัติ",
  "rules.update": "แก้ไขกฎตรวจจับของบ้าน",
  "settings.push.regenerate": "สร้างคีย์ Push ใหม่",
};
const SETTINGS_TH = {
  tariff: "ค่าไฟ",
  invoice: "ใบแจ้งหนี้",
  email: "อีเมล",
  report: "รายงาน",
  app: "ระบบ",
  company: "ข้อมูลบริษัท",
  line: "LINE",
  push: "Push",
  sms: "SMS",
};
const describe = (a) =>
  ACTION_TH[a] ||
  (a.startsWith("settings.")
    ? `แก้ไขตั้งค่า${SETTINGS_TH[a.slice(9)] ? ` ${SETTINGS_TH[a.slice(9)]}` : ` (${a.slice(9)})`}`
    : a);
// แปลหมายเหตุที่เป็นรหัสรวม (เช่น "2026-12:0") เป็นข้อความอ่านง่าย — คืน null ถ้าไม่ต้องแปล (แสดงค่าเดิม)
const num = (n) => Number(n).toLocaleString("th-TH");
const note = (it) => {
  const t = it.target || "";
  if (t === "demo") return "ข้อมูลตัวอย่างตอนติดตั้งระบบครั้งแรก";
  const [a, b] = t.split(":");
  const isPeriod = /^\d{4}-\d{2}$/.test(a);
  if (it.action === "invoice.generate" && isPeriod)
    return `งวด ${period(a)} · ${Number(b) ? `ออกใหม่ ${num(b)} ใบ` : "ไม่มีใบใหม่ (ออกครบทุกบ้านแล้ว)"}`;
  if (it.action === "house.bulk_create" && b !== undefined) return `เพิ่มบ้าน ${num(b)} หลัง`;
  if (it.action.startsWith("report.") && isPeriod) {
    const err = t.slice(a.length + 1);
    return `รายงานงวด ${period(a)} · ${b === "ok" ? "ส่งสำเร็จ" : `ส่งไม่สำเร็จ${err && err !== "fail" ? `: ${err}` : ""}`}`;
  }
  if (it.action.startsWith("export.")) {
    const [fmt, n, kinds] = t.split(":");
    const KIND = { village: "หมู่บ้าน", office: "บริษัท", factory: "โรงงาน", hotel: "โรงแรม", condo: "คอนโด" };
    const which = (kinds || "").split(",").filter(Boolean).map((k) => KIND[k] || k).join(" / ");
    return `ไฟล์ ${fmt === "pdf" ? "PDF" : "Excel"} · ${num(n || 0)} รายการ${which ? ` · ${which}` : ""}`;
  }
  if (it.action === "privacy.request.create") {
    const [k, ...rest] = t.split(":");
    return `${k === "export" ? "ขอสำเนาข้อมูล" : "ขอลบข้อมูล"} · ${rest.join(":")}`;
  }
  if (it.action === "privacy.consent") {
    const parts = [];
    if (t.includes("privacy")) parts.push("ยอมรับนโยบายความเป็นส่วนตัว");
    if (t.includes("location=true")) parts.push("อนุญาตใช้ตำแหน่ง");
    if (t.includes("location=false")) parts.push("ไม่อนุญาตใช้ตำแหน่ง");
    return parts.join(" · ") || null;
  }
  return null;
};
const headers = [
  { title: "เวลา", key: "at", sortable: false },
  { title: "ผู้ทำรายการ", key: "actor", sortable: false },
  { title: "การกระทำ", key: "action", sortable: false },
  { title: "หมายเหตุ", key: "target", sortable: false },
];
</script>
<template>
  <PageHead
    class="tight-head"
    title="Audit log"
    sub="บันทึกการกระทำสำคัญทุกอย่างในระบบ (ตรวจสอบย้อนหลัง/PDPA)"
  />
  <v-card v-fit-rows class="pa-4 fill-card">
    <v-row dense class="mb-1">
      <v-col cols="12" md
        ><v-text-field
          v-model="filters.q"
          prepend-inner-icon="mdi-magnify"
          label="ค้นหาผู้ทำรายการ / หมายเหตุ"
          hide-details
          clearable
          density="compact"
      /></v-col>
      <v-col cols="6" md="3"
        ><v-select
          v-model="filters.action"
          :items="
            Object.entries(LABEL).map(([k, v]) => ({ title: v, value: k }))
          "
          label="หมวด"
          clearable
          density="compact"
      /></v-col>
      <!-- ช่องวันที่กว้างพอดีวันที่ + ไอคอน ไม่เหลือที่ว่างโล่ง -->
      <v-col cols="6" md="auto"
        ><v-text-field
          v-model="filters.from"
          type="date"
          class="date-f"
          label="ตั้งแต่"
          density="compact"
      /></v-col>
      <v-col cols="6" md="auto"
        ><v-text-field
          v-model="filters.to"
          type="date"
          class="date-f"
          label="ถึง"
          density="compact"
      /></v-col>
    </v-row>
    <v-data-table-server
      style="--big-table-offset: 385px"
      :class="['big-table', 'fit-screen']"
      :headers="headers"
      :items="t.items.value"
      :items-length="t.total.value"
      :loading="t.loading.value"
      :items-per-page="t.options.value.itemsPerPage"
      :page="t.options.value.page"
      :items-per-page-options="[10, 20, 50, 100]"
      @update:options="load"
    >
      <template #item.at="{ item }">{{ dateTime(item.at) }}</template>
      <template #item.actor="{ item }"
        ><template v-if="item.actor_name || item.actor"
          ><div>{{ item.actor_name || "-" }}</div>
          <div class="text-caption" style="opacity: 0.6">
            {{ item.actor }}
          </div></template
        ><!-- ไม่มีผู้ใช้ = ระบบทำเอง (สำรองข้อมูล/ส่งรายงานอัตโนมัติ) --><template
          v-else
          ><div class="d-flex align-center ga-1">
            <v-icon
              icon="mdi-robot-outline"
              size="18"
              color="primary"
            />ระบบอัตโนมัติ
          </div>
          <div class="text-caption" style="opacity: 0.6">
            ทำงานเองตามที่ตั้งไว้
          </div></template
        ></template
      >
      <template #item.action="{ item }"
        ><v-chip size="small" variant="tonal">{{
          LABEL[item.action.split(".")[0]] || item.action.split(".")[0]
        }}</v-chip>
        <span class="font-weight-medium ml-1">{{ describe(item.action) }}</span>
        <div class="text-caption" style="opacity: 0.5">
          {{ item.action }}
        </div></template
      >
      <template #item.target="{ item }"
        ><!-- ทุกแถวใช้สี/ขนาดตัวอักษรเดียวกัน ไม่ว่าจะแปลแล้วหรือเป็นชื่อไฟล์/รหัส -->{{
          note(item) || item.target
        }}</template
      >
    </v-data-table-server>
  </v-card>
</template>
<style scoped>
.tight-head {
  margin-bottom: 10px !important;
}
.fill-card {
  margin-bottom: -24px;
}
@media (min-width: 960px) {
  .date-f {
    width: 170px;
  }
}
</style>
