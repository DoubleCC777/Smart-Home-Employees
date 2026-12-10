<script setup>
import { ref, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { get } from '../api.js';
import { baht, date, period, INV_STATUS, PAY_METHOD } from '../lib/format.js';

const inv = ref(null); const err = ref('');
const print = () => window.print();
onMounted(async () => { try { inv.value = await get(`/invoices/${useRoute().params.id}`); } catch (e) { err.value = e.message; } });
</script>
<template>
  <div class="pa-4 no-print d-flex ga-2" style="max-width:860px;margin:0 auto">
    <v-btn variant="text" prepend-icon="mdi-arrow-left" @click="$router.back()">กลับ</v-btn><v-spacer />
    <v-btn color="primary" variant="elevated" prepend-icon="mdi-printer" @click="print()">พิมพ์ / บันทึก PDF</v-btn>
  </div>
  <v-alert v-if="err" type="error" class="ma-4">{{ err }}</v-alert>
  <div v-if="inv" class="invoice">
    <div class="d-flex justify-space-between align-start">
      <div><div class="inv-brand">{{ inv.company.name }}</div><div class="inv-muted">{{ inv.company.address }}</div>
        <div class="inv-muted">โทร {{ inv.company.phone }} · {{ inv.company.email }}</div><div v-if="inv.company.taxId" class="inv-muted">เลขประจำตัวผู้เสียภาษี {{ inv.company.taxId }}</div></div>
      <div class="text-right"><div class="inv-title">{{ inv.status === 'paid' ? 'ใบเสร็จรับเงิน' : 'ใบแจ้งหนี้' }}</div><div>เลขที่ <b>{{ inv.no }}</b></div><div>งวด {{ period(inv.period) }}</div>
        <div class="inv-status" :class="inv.status">{{ INV_STATUS[inv.status][0] }}</div></div>
    </div>
    <div class="inv-box mt-6">
      <div class="inv-muted">ลูกค้า</div>
      <div><b>{{ inv.owner?.name || '-' }}</b></div>
      <div>{{ inv.project }} บ้านเลขที่ {{ inv.house_no || '-' }} (ยูนิต {{ inv.unit_no }}{{ inv.zone ? `, ${inv.zone}` : '' }})</div>
      <div class="inv-muted">{{ inv.project_address }} {{ inv.province }}</div>
    </div>
    <table class="inv-table mt-6">
      <thead><tr><th>รายการ</th><th class="text-right">จำนวนเงิน (บาท)</th></tr></thead>
      <tbody><tr><td>{{ inv.kind === 'service' ? inv.description : `ค่าบริการระบบ Smart Home 3 in 1 แพ็กเกจ ${inv.package_name} ประจำเดือน ${period(inv.period)}` }}<div v-if="inv.note" class="inv-muted">{{ inv.note }}</div></td><td class="text-right">{{ baht(inv.amount).slice(1) }}</td></tr></tbody>
      <tfoot>
        <tr><td class="text-right">รวมก่อนภาษี</td><td class="text-right">{{ baht(inv.amount).slice(1) }}</td></tr>
        <tr><td class="text-right">ภาษีมูลค่าเพิ่ม</td><td class="text-right">{{ baht(inv.vat).slice(1) }}</td></tr>
        <tr class="total"><td class="text-right">ยอดชำระทั้งสิ้น</td><td class="text-right">{{ baht(inv.total).slice(1) }}</td></tr>
      </tfoot>
    </table>
    <div class="d-flex justify-space-between mt-6">
      <div><div>ครบกำหนดชำระ <b>{{ date(inv.due_date) }}</b></div><div v-if="inv.company.bank" class="inv-muted">ชำระโดยโอนเข้าบัญชี {{ inv.company.bank }}</div></div>
      <div v-if="inv.status === 'paid'" class="text-right"><div>ชำระแล้วเมื่อ {{ date(inv.paid_at) }}</div><div class="inv-muted">{{ PAY_METHOD[inv.pay_method] }} {{ inv.pay_ref || '' }}</div></div>
    </div>
    <!-- สแกนจ่ายด้วยแอปธนาคาร (Thai QR / พร้อมเพย์) ล็อกยอดตามใบนี้ -->
    <div v-if="inv.pay_qr" class="inv-pay mt-6">
      <div class="inv-qr">
        <div class="pp-head">PromptPay · พร้อมเพย์</div>
        <img :src="inv.pay_qr.image" width="168" height="168" alt="QR พร้อมเพย์สำหรับชำระเงิน" />
        <div v-if="inv.pay_qr.sample" class="pp-sample">ตัวอย่าง — ห้ามโอนจริง</div>
      </div>
      <div>
        <div class="font-weight-bold" style="font-size:16px">สแกนเพื่อชำระเงิน</div>
        <div class="inv-muted mt-1">เปิดแอปธนาคารใดก็ได้ → สแกน/จ่ายบิล → สแกนคิวอาร์นี้ ยอดเงินขึ้นให้อัตโนมัติ</div>
        <div class="mt-3">ยอดชำระ <b style="font-size:18px">{{ baht(inv.pay_qr.amount) }}</b></div>
        <div class="inv-muted">ผู้รับเงิน {{ inv.company.name }} · พร้อมเพย์ {{ inv.pay_qr.account }}</div>
        <div class="inv-muted">ชำระแล้วโปรดเก็บสลิปไว้ หรือส่งให้นิติบุคคล/ผู้ให้บริการ เพื่อยืนยันการชำระ</div>
        <div v-if="inv.pay_qr.sample" class="pp-note mt-2">คิวอาร์นี้สร้างจากรหัสตัวอย่าง เพราะยังไม่ได้ตั้ง "รหัสพร้อมเพย์" ในหน้าตั้งค่าระบบ → ข้อมูลบริษัท</div>
      </div>
    </div>
    <div class="inv-muted mt-10 text-center">เอกสารนี้ออกโดยระบบอิเล็กทรอนิกส์</div>
  </div>
</template>
<style scoped>
.invoice { background: #fff; color: #1a1a1a; max-width: 860px; margin: 0 auto 40px; padding: 48px; border-radius: 8px; font-size: 14px; }
.invoice * { color: inherit; }
.inv-pay { display: flex; gap: 24px; align-items: center; border: 1px solid #e5e5e5; border-radius: 10px; padding: 16px 20px; break-inside: avoid; }
.inv-qr { text-align: center; flex: none; border: 1px solid #e5e5e5; border-radius: 8px; overflow: hidden; }
.inv-qr img { display: block; margin: 6px auto; }
.pp-head { background: #113566; color: #fff !important; font-weight: 700; font-size: 12px; padding: 6px 10px; letter-spacing: .3px; }
.pp-sample { background: #c62828; color: #fff !important; font-size: 11px; font-weight: 700; padding: 3px 6px; }
.pp-note { font-size: 12px; color: #b45309 !important; }
.inv-brand { font-size: 20px; font-weight: 800; }
.inv-title { font-size: 26px; font-weight: 800; color: #ff6a3d !important; }
.inv-muted { color: #666 !important; font-size: 13px; }
.inv-box { border: 1px solid #e5e5e5; border-radius: 8px; padding: 14px 16px; }
.inv-table { width: 100%; border-collapse: collapse; }
.inv-table th { background: #f6f6f6; text-align: left; padding: 10px; border-bottom: 2px solid #ddd; }
.inv-table td { padding: 10px; border-bottom: 1px solid #eee; }
.inv-table tfoot td { border: 0; padding: 6px 10px; }
.inv-table tr.total td { font-size: 17px; font-weight: 800; border-top: 2px solid #333; }
.inv-status { display: inline-block; margin-top: 6px; padding: 2px 10px; border-radius: 6px; font-weight: 700; background: #fff3e0; color: #e65100 !important; }
.inv-status.paid { background: #e8f5e9; color: #2e7d32 !important; }
.inv-status.overdue { background: #ffebee; color: #c62828 !important; }
@media print { .invoice { margin: 0; padding: 24px; border-radius: 0; } }
</style>
