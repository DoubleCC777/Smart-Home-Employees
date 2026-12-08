<script setup>
// ปุ่ม "ส่งออก" -> Excel / PDF ของตารางตามตัวกรองที่ใช้อยู่ (ทุกแถว ไม่ใช่แค่หน้าที่เห็น)
// ต้องกรอก PIN ทุกครั้ง — หลังบ้านตรวจ PIN จริงแล้วจึงส่งข้อมูลมา และจดประวัติว่าใครส่งออกอะไร กี่รายการ
// what: 'projects' | 'houses' · filters: ตัวกรองปัจจุบัน (ค่า หรือฟังก์ชันคืนค่า) · columns: ดู lib/exporter.js
import { ref } from 'vue';
import { postWithPin, auth } from '../api.js';
import { toExcel, toPdf } from '../lib/exporter.js';
import { toast } from '../lib/toast.js';
import PinDialog from './PinDialog.vue';

const props = defineProps({
  what: { type: String, required: true },
  filters: { type: [Object, Function], default: () => ({}) },
  columns: { type: Array, required: true },
  filename: { type: String, required: true },
  title: { type: String, required: true },
  subtitle: String,
});
const kind = ref('');
const pinDlg = ref(false);
const label = { excel: 'Excel', pdf: 'PDF' };

function ask(k) {
  if (!auth.user?.has_pin) { toast.err('ต้องตั้ง PIN ก่อนจึงจะส่งออกได้ — ตั้งได้ที่หน้า "บัญชีของฉัน"'); return; }
  kind.value = k;
  pinDlg.value = true;
}
// PinDialog เรียกพร้อม PIN — ถ้า PIN ผิด จะโยน error กลับให้กล่องขึ้นข้อความแล้วให้กรอกใหม่
async function run(pin) {
  const filters = typeof props.filters === 'function' ? props.filters() : props.filters;
  const { items } = await postWithPin(`/manage/export/${props.what}`, { format: kind.value, filters }, pin);
  if (!items.length) { toast.err('ไม่มีข้อมูลให้ส่งออก'); return; }
  const opt = { filename: props.filename, title: props.title, subtitle: props.subtitle, columns: props.columns, rows: items };
  if (kind.value === 'excel') toExcel(opt); else await toPdf(opt);
  toast.ok(`ส่งออก ${label[kind.value]} ${items.length} รายการแล้ว`);
}
</script>

<template>
  <v-menu location="bottom end">
    <template #activator="{ props: p }">
      <v-btn v-bind="p" variant="tonal" prepend-icon="mdi-download" append-icon="mdi-chevron-down">ส่งออก</v-btn>
    </template>
    <v-list density="compact" min-width="200">
      <v-list-item title="Excel (.xlsx)" subtitle="เปิดใน Excel / Google Sheets" @click="ask('excel')">
        <template #prepend><v-icon icon="mdi-microsoft-excel" color="#1d6f42" /></template>
      </v-list-item>
      <v-list-item title="PDF" subtitle="ดาวน์โหลดไฟล์ PDF ทันที" @click="ask('pdf')">
        <template #prepend><v-icon icon="mdi-file-pdf-box" color="#e53935" /></template>
      </v-list-item>
    </v-list>
  </v-menu>
  <PinDialog v-model="pinDlg" title="กรอก PIN เพื่อส่งออก" :subtitle="`ส่งออก ${title} เป็น ${label[kind] || ''}`" :action="run" />
</template>
