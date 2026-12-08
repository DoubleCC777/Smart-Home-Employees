<script setup>
import { ref } from 'vue';
import PageHead from '../../components/PageHead.vue';
import HouseTable from '../../components/HouseTable.vue';
import ExportMenu from '../../components/ExportMenu.vue';
import { HOUSE_STATUS, HOUSE_TYPE, SUB_STATUS } from '../../lib/format.js';

const table = ref(null);
// ส่งออก Excel/PDF: ทุกแถวตามตัวกรองที่ตั้งไว้ในตาราง (ต้องกรอก PIN)
const exportFilters = () => table.value?.filters || {};
const exportCols = [
  { title: 'ยูนิต', get: (r) => r.unit_no, width: 10 },
  { title: 'บ้านเลขที่', get: (r) => r.house_no, width: 12 },
  { title: 'โซน', get: (r) => r.zone, width: 12 },
  { title: 'โครงการ', get: (r) => r.project, width: 30 },
  { title: 'ประเภท', get: (r) => HOUSE_TYPE[r.house_type] || r.house_type, width: 14 },
  { title: 'สถานะ', get: (r) => HOUSE_STATUS[r.status]?.[0] || r.status, width: 12 },
  { title: 'เจ้าของ', get: (r) => r.owner_name, width: 24 },
  { title: 'เบอร์เจ้าของ', get: (r) => r.owner_phone, width: 14 },
  { title: 'แพ็กเกจ', get: (r) => (r.package ? `${r.package} (${SUB_STATUS[r.sub_status]?.[0] || r.sub_status})` : ''), width: 20 },
  { title: 'อุปกรณ์ออนไลน์', get: (r) => (r.devices ? `${r.devices_online}/${r.devices}` : ''), width: 14 },
];
</script>
<template>
  <PageHead class="tight-head" title="บ้านทั้งหมด" sub="ค้นหาและจัดการข้อมูลบ้านทุกโครงการที่คุณดูแล — เพิ่มบ้านใหม่ได้ที่หน้าโครงการ">
    <ExportMenu what="houses" :filters="exportFilters" :columns="exportCols" filename="houses" title="บ้านทั้งหมด" />
  </PageHead>
  <HouseTable ref="table" big />
</template>

<style scoped>
/* ดันกรอบตารางขึ้นใกล้หัวข้อ (ปกติเว้น 26px) */
.tight-head { margin-bottom: 10px !important; }
</style>
