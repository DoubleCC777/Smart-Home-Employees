<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useHouseStore } from '@/stores/house';
import { isNative, nativeCall } from '@/utils/native';
import { billingApi, type Invoice, type InvoiceDetail, type Subscription } from '@/services/features.service';

// บิลและแพ็กเกจของบ้าน — ข้อมูลจริงจากระบบ (นิติบุคคล/บริษัทเป็นผู้ออกบิล) · เจ้าของบ้านเห็น สมาชิกอื่นไม่เห็น
const house = useHouseStore();
const isOwner = computed(() => house.current?.role === 'owner');
const sub = ref<Subscription | null>(null);
const invoices = ref<Invoice[]>([]);
const loading = ref(false);
const error = ref('');
const detail = ref<InvoiceDetail | null>(null);
const detailBusy = ref('');

const baht = (n: number | string) => `฿${Number(n).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const periodText = (p: string) => { const [y, m] = p.split('-').map(Number); return `${MONTHS[m - 1]} ${y + 543}`; };
const dateText = (d?: string | null) => (d ? new Date(d).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : '-');
const STATUS: Record<string, [string, string, string]> = {
  issued: ['รอชำระ', 'warn', 'mdi-clock-outline'],
  overdue: ['เกินกำหนด', 'bad', 'mdi-alert-circle-outline'],
  paid: ['ชำระแล้ว', 'ok', 'mdi-check-circle-outline'],
  void: ['ยกเลิก', 'muted', 'mdi-cancel'],
};
const SUB: Record<string, [string, string]> = { active: ['ใช้งานอยู่', 'ok'], trial: ['ทดลองใช้', 'info'], expired: ['หมดอายุ', 'bad'], cancelled: ['ยกเลิกแล้ว', 'muted'] };
const PAY: Record<string, string> = { transfer: 'โอนเงิน', promptpay: 'พร้อมเพย์', card: 'บัตร', cash: 'เงินสด', other: 'อื่นๆ' };

const outstanding = computed(() => invoices.value.filter((i) => i.status === 'issued' || i.status === 'overdue'));
const dueTotal = computed(() => outstanding.value.reduce((s, i) => s + Number(i.total), 0));
const overdue = computed(() => outstanding.value.some((i) => i.status === 'overdue'));
const daysLeft = computed(() => (sub.value?.expires_at ? Math.ceil((new Date(sub.value.expires_at).getTime() - Date.now()) / 864e5) : null));

async function load() {
  if (!house.currentId || !isOwner.value) return;
  loading.value = true; error.value = '';
  try {
    const [s, inv] = await Promise.all([billingApi.subscription(house.currentId), billingApi.invoices(house.currentId)]);
    sub.value = s; invoices.value = inv;
  } catch (e) { error.value = (e as Error).message; } finally { loading.value = false; }
}
async function open(i: Invoice) {
  detailBusy.value = i.id;
  try { detail.value = await billingApi.invoice(i.id); } catch (e) { error.value = (e as Error).message; } finally { detailBusy.value = ''; }
}
// พิมพ์/บันทึก PDF — เบราว์เซอร์ใช้ window.print · แอปมือถือส่งใบแจ้งหนี้แบบ HTML ให้ระบบพิมพ์ของมือถือ (มี "บันทึกเป็น PDF")
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
function invoiceHtml(d: InvoiceDetail) {
  const st = STATUS[d.status]?.[0] || d.status;
  const pay = d.status === 'paid'
    ? `<p class="ok">ชำระแล้วเมื่อ ${esc(dateText(d.paid_at))}${d.pay_method ? ` · ${esc(PAY[d.pay_method] || d.pay_method)}` : ''}</p>`
    : d.status !== 'void' ? `<p><b>วิธีชำระ</b><br>${esc(d.company?.bank)}<br><span class="m">โอนแล้วแจ้งสลิปกับนิติบุคคล${d.company?.phone ? ` โทร ${esc(d.company.phone)}` : ''}</span></p>` : '';
  return `<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><style>
body{font-family:'Noto Sans Thai',sans-serif;color:#2b1a12;margin:32px;font-size:14px}
h1{font-size:22px;margin:0}.m{color:#7a6658;font-size:12px}.top{display:flex;justify-content:space-between;align-items:flex-start}
.pill{border:1px solid #c9b6a8;border-radius:99px;padding:4px 12px;font-size:12px}.two{display:flex;gap:24px;margin:24px 0}.two>div{flex:1}
table{width:100%;border-collapse:collapse;margin-top:8px}td{padding:10px 0;border-bottom:1px solid #eadbd0}td:last-child{text-align:right}
tr.t td{font-weight:800;font-size:17px;border-bottom:0}.ok{color:#1d7a46;font-weight:700}</style></head><body>
<div class="top"><div><div class="m">ใบแจ้งหนี้</div><h1>${esc(d.no)}</h1></div><span class="pill">${esc(st)}</span></div>
<div class="two"><div><div class="m">จาก</div><b>${esc(d.company?.name)}</b><div class="m">${esc(d.company?.address)}</div>${d.company?.taxId ? `<div class="m">เลขผู้เสียภาษี ${esc(d.company.taxId)}</div>` : ''}</div>
<div><div class="m">ถึง</div><b>${esc(d.owner?.name || 'เจ้าของบ้าน')}</b><div class="m">${esc(d.project)} · บ้าน ${esc(d.unit_no)}${d.house_no ? ` (${esc(d.house_no)})` : ''}</div></div></div>
<table><tr><td>${esc(d.package_name)} · ${esc(periodText(d.period))}</td><td>${esc(baht(d.amount))}</td></tr>
<tr class="m"><td>ภาษีมูลค่าเพิ่ม</td><td>${esc(baht(d.vat))}</td></tr><tr class="t"><td>รวมทั้งสิ้น</td><td>${esc(baht(d.total))}</td></tr></table>
<p class="m">ครบกำหนดชำระ ${esc(dateText(d.due_date))}</p>${pay}</body></html>`;
}
async function print() {
  if (isNative() && detail.value) {
    try { await nativeCall('printHtml', { html: invoiceHtml(detail.value), name: `ใบแจ้งหนี้-${detail.value.no}` }); } catch (e) { error.value = (e as Error).message; }
    return;
  }
  window.print();
}
watch(() => [house.currentId, isOwner.value], load);
onMounted(load);
</script>

<template>
  <div class="wrap">
    <h1 class="h mb-1">บิลและแพ็กเกจ</h1>
    <p class="muted mb-4">ค่าบริการระบบสมาร์ทโฮมของบ้าน {{ house.current?.unit_no }} — ออกบิลทุกต้นเดือนโดยนิติบุคคล</p>

    <div v-if="!isOwner" class="glass pa-6 text-center muted">
      <v-icon size="40" class="mb-2">mdi-lock-outline</v-icon>
      <div>บิลและแพ็กเกจดูได้เฉพาะเจ้าของบ้าน</div>
    </div>

    <template v-else>
      <div v-if="error" class="glass pa-4 mb-3 err">{{ error }}</div>
      <div class="top">
        <!-- ยอดค้าง -->
        <div class="glass card due" :class="{ late: overdue }">
          <div class="d-flex align-center ga-2 muted"><v-icon size="18">mdi-receipt-text-outline</v-icon> ยอดที่ต้องชำระ</div>
          <div class="big">{{ baht(dueTotal) }}</div>
          <div v-if="outstanding.length" class="muted text-body-2">{{ outstanding.length }} บิล{{ overdue ? ' · มีบิลเกินกำหนด' : '' }} · ครบกำหนด {{ dateText(outstanding[outstanding.length - 1].due_date) }}</div>
          <div v-else-if="!loading" class="ok-t text-body-2"><v-icon size="16">mdi-check-circle</v-icon> ไม่มียอดค้างชำระ</div>
        </div>
        <!-- แพ็กเกจ -->
        <div class="glass card pkg">
          <div class="d-flex align-center justify-space-between ga-2">
            <div class="d-flex align-center ga-3">
              <span class="pk-ic"><v-icon color="white">mdi-crown-outline</v-icon></span>
              <div>
                <div class="muted text-body-2">แพ็กเกจปัจจุบัน</div>
                <div class="pk-name">{{ sub?.package || 'ยังไม่มีแพ็กเกจ' }}</div>
              </div>
            </div>
            <span v-if="sub" class="pill" :class="SUB[sub.status]?.[1]">{{ SUB[sub.status]?.[0] }}</span>
          </div>
          <template v-if="sub">
            <div class="pk-price">{{ Number(sub.price_month) ? baht(sub.price_month) : 'ฟรี' }}<small v-if="Number(sub.price_month)"> /เดือน (ก่อน VAT)</small></div>
            <div class="limits">
              <div><v-icon size="18">mdi-cctv</v-icon><b>{{ sub.camera_limit }}</b><span>กล้อง</span></div>
              <div><v-icon size="18">mdi-history</v-icon><b>{{ sub.video_days }}</b><span>วันย้อนหลัง</span></div>
              <div><v-icon size="18">mdi-account-group-outline</v-icon><b>{{ sub.member_limit }}</b><span>สมาชิก</span></div>
            </div>
            <ul v-if="sub.features?.length" class="feats"><li v-for="f in sub.features" :key="f"><v-icon size="16" color="primary">mdi-check</v-icon>{{ f }}</li></ul>
            <div class="muted text-caption mt-2">
              {{ sub.expires_at ? `ใช้ได้ถึง ${dateText(sub.expires_at)}` : '' }}<template v-if="daysLeft !== null && daysLeft <= 14 && daysLeft >= 0"> · เหลือ {{ daysLeft }} วัน</template>
              · เปลี่ยนแพ็กเกจติดต่อนิติบุคคล
            </div>
          </template>
          <div v-else class="muted text-body-2 mt-2">บ้านนี้ยังไม่ได้สมัครแพ็กเกจ — ติดต่อนิติบุคคลของโครงการ</div>
        </div>
      </div>

      <div class="sec mt-5 mb-2">ประวัติบิล</div>
      <div class="glass list">
        <div v-if="loading" class="pa-6 text-center"><v-progress-circular indeterminate color="primary" /></div>
        <div v-else-if="!invoices.length" class="pa-6 text-center muted">ยังไม่มีบิล</div>
        <button v-for="i in invoices" :key="i.id" class="row" @click="open(i)">
          <span class="st-ic" :class="STATUS[i.status][1]"><v-icon size="20">{{ STATUS[i.status][2] }}</v-icon></span>
          <div class="grow min-w-0 text-left">
            <div class="font-weight-bold">ค่าบริการ {{ periodText(i.period) }}</div>
            <div class="muted text-body-2 ell">{{ i.no }} · {{ i.package_name }} · ครบกำหนด {{ dateText(i.due_date) }}</div>
          </div>
          <div class="text-right">
            <div class="font-weight-bold">{{ baht(i.total) }}</div>
            <span class="pill sm" :class="STATUS[i.status][1]">{{ STATUS[i.status][0] }}</span>
          </div>
          <v-progress-circular v-if="detailBusy === i.id" indeterminate size="18" width="2" class="ml-1" />
          <v-icon v-else class="muted">mdi-chevron-right</v-icon>
        </button>
      </div>
    </template>

    <!-- ใบแจ้งหนี้ -->
    <v-dialog :model-value="!!detail" max-width="560" scrollable @update:model-value="detail = null">
      <div v-if="detail" class="glass glass-strong pa-6 inv">
        <div class="d-flex align-start justify-space-between ga-3">
          <div>
            <div class="muted text-body-2">ใบแจ้งหนี้</div>
            <div class="inv-no">{{ detail.no }}</div>
          </div>
          <span class="pill" :class="STATUS[detail.status][1]">{{ STATUS[detail.status][0] }}</span>
        </div>
        <div class="two mt-4">
          <div><div class="muted text-caption">จาก</div><div class="font-weight-medium">{{ detail.company?.name }}</div><div class="muted text-caption">{{ detail.company?.address }}</div><div v-if="detail.company?.taxId" class="muted text-caption">เลขผู้เสียภาษี {{ detail.company.taxId }}</div></div>
          <div><div class="muted text-caption">ถึง</div><div class="font-weight-medium">{{ detail.owner?.name || 'เจ้าของบ้าน' }}</div><div class="muted text-caption">{{ detail.project }} · บ้าน {{ detail.unit_no }}{{ detail.house_no ? ` (${detail.house_no})` : '' }}</div></div>
        </div>
        <div class="lines mt-4">
          <div class="ln"><span>{{ detail.package_name }} · {{ periodText(detail.period) }}</span><span>{{ baht(detail.amount) }}</span></div>
          <div class="ln muted"><span>ภาษีมูลค่าเพิ่ม</span><span>{{ baht(detail.vat) }}</span></div>
          <div class="ln total"><span>รวมทั้งสิ้น</span><span>{{ baht(detail.total) }}</span></div>
        </div>
        <div class="muted text-body-2 mt-3">ครบกำหนดชำระ {{ dateText(detail.due_date) }}</div>
        <div v-if="detail.status === 'paid'" class="paid mt-3"><v-icon size="18">mdi-check-decagram</v-icon> ชำระแล้วเมื่อ {{ dateText(detail.paid_at) }}{{ detail.pay_method ? ` · ${PAY[detail.pay_method] || detail.pay_method}` : '' }}</div>
        <div v-else-if="detail.status !== 'void'" class="howto mt-3">
          <div class="font-weight-bold mb-1">วิธีชำระ</div>
          <div v-if="detail.company?.bank" class="text-body-2">{{ detail.company.bank }}</div>
          <div class="text-body-2 muted">โอนแล้วแจ้งสลิปกับนิติบุคคล{{ detail.company?.phone ? ` โทร ${detail.company.phone}` : '' }} — ระบบจะเปลี่ยนเป็น "ชำระแล้ว" เมื่อนิติบุคคลยืนยัน</div>
        </div>
        <div class="d-flex justify-end ga-2 mt-5 noprint">
          <v-btn variant="text" @click="detail = null">ปิด</v-btn>
          <v-btn color="primary" prepend-icon="mdi-printer-outline" @click="print">พิมพ์ / บันทึก PDF</v-btn>
        </div>
      </div>
    </v-dialog>
  </div>
</template>

<style scoped>
.wrap { max-width: 980px; margin: 0 auto; }
.h { font-size: 24px; margin: 0; }
.err { color: var(--bad-text); }
.sec { font-weight: 700; color: rgba(var(--text-rgb), 0.85); }
.top { display: grid; grid-template-columns: 1fr 1.3fr; gap: 14px; }
.card { padding: 20px; }
.card > * { position: relative; z-index: 1; }
.big { font-size: 40px; font-weight: 800; letter-spacing: -0.5px; margin: 6px 0 2px; }
.due.late .big { color: var(--bad-text); }
.ok-t { color: var(--ok-text); }
.pk-ic { width: 46px; height: 46px; border-radius: 15px; display: grid; place-items: center; background: var(--grad); box-shadow: inset 0 1px 0 rgba(255,255,255,.4); }
.pk-name { font-size: 20px; font-weight: 800; }
.pk-price { font-size: 24px; font-weight: 800; margin: 14px 0 10px; }
.pk-price small { font-size: 13px; font-weight: 500; color: var(--muted); }
.limits { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.limits > div { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 10px 12px; border-radius: 16px; background: rgba(var(--text-rgb), 0.06); border: 1px solid var(--glass-border); }
.limits b { font-size: 20px; }
.limits span { font-size: 12px; color: var(--muted); }
.feats { list-style: none; padding: 0; margin: 12px 0 0; display: grid; gap: 4px; font-size: 14px; }
.feats li { display: flex; gap: 6px; align-items: center; }
.pill { font-size: 12px; padding: 3px 10px; border-radius: 999px; white-space: nowrap; display: inline-block; }
.pill.sm { font-size: 11px; padding: 2px 8px; margin-top: 2px; }
.ok { background: rgba(127, 224, 176, 0.16); color: var(--ok-text); }
.bad { background: rgba(255, 122, 138, 0.16); color: var(--bad-text); }
.warn { background: rgba(255, 179, 107, 0.18); color: var(--warn-text); }
.info { background: rgba(141, 216, 232, 0.16); color: var(--info-text); }
.pill.muted, .st-ic.muted { background: rgba(var(--text-rgb), 0.08); }
.list { padding: 6px; }
.row { position: relative; z-index: 1; display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px; border-radius: 18px; border: 0; background: transparent; color: var(--text); font: inherit; cursor: pointer; }
.row:hover { background: rgba(var(--text-rgb), 0.06); }
.st-ic { width: 42px; height: 42px; flex: none; border-radius: 14px; display: grid; place-items: center; }
.grow { flex: 1; }
.min-w-0 { min-width: 0; }
.ell { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.inv > * { position: relative; z-index: 1; }
.inv-no { font-size: 20px; font-weight: 800; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.lines { border-radius: 16px; border: 1px solid var(--glass-border); overflow: hidden; }
.ln { display: flex; justify-content: space-between; gap: 12px; padding: 10px 14px; border-bottom: 1px solid var(--glass-border); }
.ln.total { font-weight: 800; font-size: 18px; border-bottom: 0; background: rgba(var(--brand-rgb), 0.12); }
.paid { display: flex; align-items: center; gap: 6px; color: var(--ok-text); }
.howto { padding: 12px 14px; border-radius: 16px; background: rgba(var(--text-rgb), 0.05); }
@media (max-width: 760px) { .top { grid-template-columns: 1fr; } .big { font-size: 34px; } .two { grid-template-columns: 1fr; } }
@media print {
  .noprint { display: none !important; }
}
</style>
