<script setup>
import { ref, onMounted, watch } from 'vue';
import { get, put, post, del, session } from '../../api.js';
import { baht, dateTime } from '../../lib/format.js';
import { toast } from '../../lib/toast.js';
import PageHead from '../../components/PageHead.vue';

const s = ref(null); const busy = ref('');
const testTo = ref(''); const preview = ref(null); const backups = ref(null);
async function testEmail() { busy.value = 'etest'; try { const r = await post('/admin/email/test', { to: testTo.value }); r.ok ? toast.ok('ส่งอีเมลทดสอบแล้ว ตรวจกล่องจดหมาย') : toast.err(new Error(r.error)); } catch (e) { toast.err(e); } finally { busy.value = ''; } }
async function showPreview() { busy.value = 'prev'; try { preview.value = await get('/admin/reports/monthly'); } catch (e) { toast.err(e); } finally { busy.value = ''; } }
async function sendReport() { busy.value = 'rsend'; try { const r = await post('/admin/reports/send', {}); r.ok ? toast.ok(`ส่งรายงานงวด ${r.period} ถึง ${r.recipients} อีเมลแล้ว`) : toast.err(new Error(r.error)); } catch (e) { toast.err(e); } finally { busy.value = ''; } }
async function loadBackups() { try { backups.value = await get('/admin/backups'); } catch { /* ไม่บล็อกหน้า */ } }
async function backupNow() { busy.value = 'bk'; try { const r = await post('/admin/backups'); toast.ok(`สำรองข้อมูลแล้ว (${r.tables} ตาราง${r.mongoCollections ? ` + ${r.mongoCollections} คอลเลกชัน` : ''})`); await loadBackups(); } catch (e) { toast.err(e); } finally { busy.value = ''; } }
async function downloadBackup(name) {
  try {
    const r = await fetch(`/api/admin/backups/${name}/download`, { headers: { Authorization: `Bearer ${session.token}` } });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'ดาวน์โหลดไม่สำเร็จ');
    const url = URL.createObjectURL(await r.blob()); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
  } catch (e) { toast.err(e); }
}
async function removeBackup(name) { try { await del(`/admin/backups/${name}`); await loadBackups(); } catch (e) { toast.err(e); } }
const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`); const calcUnits = ref(400); const calc = ref(null);
async function load() { s.value = await get('/admin/settings'); runCalc(); }
async function save(sec) { busy.value = sec; try { s.value = await put(`/admin/settings/${sec}`, s.value[sec]); toast.ok('บันทึกแล้ว'); runCalc(); } catch (e) { toast.err(e); } finally { busy.value = ''; } }
async function runCalc() { calc.value = await get('/energy/calculate', { units: calcUnits.value }); }
watch(calcUnits, runCalc);
onMounted(() => { load(); loadBackups(); });
</script>
<template>
  <PageHead title="ตั้งค่าระบบ" sub="ข้อมูลบริษัทบนใบแจ้งหนี้ อัตราค่าไฟสำหรับพยากรณ์ และโหมดเดโม" />
  <v-row v-if="s">
    <v-col cols="12" lg="6">
      <v-card class="pa-5 mb-4">
        <div class="section-title"><v-icon icon="mdi-domain" color="primary" />ข้อมูลบริษัท (ใบแจ้งหนี้)</div>
        <v-row dense>
          <v-col cols="12"><v-text-field v-model="s.company.name" label="ชื่อบริษัท" /></v-col>
          <v-col cols="12" sm="6"><v-text-field v-model="s.company.taxId" label="เลขประจำตัวผู้เสียภาษี" /></v-col>
          <v-col cols="12" sm="6"><v-text-field v-model="s.company.phone" label="โทรศัพท์" /></v-col>
          <v-col cols="12"><v-textarea v-model="s.company.address" label="ที่อยู่" rows="2" /></v-col>
          <v-col cols="12" sm="6"><v-text-field v-model="s.company.email" label="อีเมล" /></v-col>
          <v-col cols="12" sm="6"><v-text-field v-model="s.company.bank" label="บัญชีรับชำระ" /></v-col>
        </v-row>
        <v-btn class="mt-4" color="primary" variant="elevated" :loading="busy === 'company'" @click="save('company')">บันทึก</v-btn>
      </v-card>
      <v-card class="pa-5 mb-4">
        <div class="section-title"><v-icon icon="mdi-receipt-text" color="secondary" />ใบแจ้งหนี้</div>
        <v-row dense><v-col cols="6"><v-text-field v-model.number="s.invoice.dueDay" type="number" label="ครบกำหนดวันที่ (ของเดือน)" /></v-col><v-col cols="6"><v-text-field v-model.number="s.invoice.vatPct" type="number" label="VAT (%)" /></v-col></v-row>
        <v-switch v-model="s.invoice.autoSend" color="primary" hide-details density="compact" class="mt-2" label="ส่งใบแจ้งหนี้ให้เจ้าของบ้านอัตโนมัติ (อีเมล + LINE + ในแอป)" />
        <v-row v-if="s.invoice.autoSend" dense class="mt-1">
          <v-col cols="6"><v-text-field v-model.number="s.invoice.remindDays" type="number" min="1" max="30" label="เตือนก่อนครบกำหนด (วัน)" /></v-col>
          <v-col cols="6"><v-text-field v-model.number="s.invoice.repeatDays" type="number" min="1" max="60" label="เตือนซ้ำเมื่อเกินกำหนดทุก (วัน)" /></v-col>
        </v-row>
        <div class="text-caption" style="opacity:.6">ส่งเมื่อออกใบแจ้งหนี้ · เตือนก่อนครบกำหนดหนึ่งครั้ง · เตือนซ้ำเมื่อเกินกำหนด · ต้องตั้งค่าอีเมลด้านล่าง และ/หรือเชื่อม LINE ไว้</div>
        <v-btn class="mt-4" variant="tonal" :loading="busy === 'invoice'" @click="save('invoice')">บันทึก</v-btn>
      </v-card>
      <v-card class="pa-5 mb-4">
        <div class="section-title"><v-icon icon="mdi-email-outline" color="primary" />อีเมล (SMTP)</div>
        <v-switch v-model="s.email.enabled" color="primary" hide-details density="compact" label="เปิดใช้การส่งอีเมล" />
        <v-row dense class="mt-1">
          <v-col cols="8"><v-text-field v-model="s.email.host" label="เซิร์ฟเวอร์ SMTP" placeholder="smtp.gmail.com" /></v-col>
          <v-col cols="4"><v-text-field v-model.number="s.email.port" type="number" label="พอร์ต" /></v-col>
          <v-col cols="12"><v-switch v-model="s.email.secure" color="primary" hide-details density="compact" label="ใช้ SSL/TLS โดยตรง (พอร์ต 465) — ปิดไว้สำหรับพอร์ต 587" /></v-col>
          <v-col cols="6"><v-text-field v-model="s.email.user" label="ผู้ใช้" autocomplete="off" /></v-col>
          <v-col cols="6"><v-text-field v-model="s.email.pass" label="รหัสผ่าน / App Password" type="password" autocomplete="new-password" /></v-col>
          <v-col cols="12"><v-text-field v-model="s.email.from" label="อีเมลผู้ส่ง" placeholder="Smart Home &lt;no-reply@company.com&gt;" /></v-col>
        </v-row>
        <div class="d-flex ga-2 flex-wrap align-center">
          <v-btn color="primary" variant="elevated" :loading="busy === 'email'" @click="save('email')">บันทึก</v-btn>
          <v-text-field v-model="testTo" label="ส่งทดสอบไปที่" density="compact" hide-details style="max-width:240px" />
          <v-btn variant="tonal" :loading="busy === 'etest'" :disabled="!testTo" @click="testEmail">ส่งทดสอบ</v-btn>
        </div>
        <div class="text-caption mt-2" style="opacity:.6">บันทึกก่อนแล้วจึงกดส่งทดสอบ · Gmail ต้องใช้ App Password</div>
      </v-card>
      <v-card class="pa-5 mb-4">
        <div class="section-title"><v-icon icon="mdi-file-chart-outline" color="secondary" />รายงานประจำเดือนถึงแอดมิน</div>
        <v-switch v-model="s.report.enabled" color="primary" hide-details density="compact" label="ส่งรายงานอัตโนมัติทางอีเมล" />
        <v-row dense class="mt-1">
          <v-col cols="12" sm="8"><v-text-field v-model="s.report.recipients" label="อีเมลผู้รับ (คั่นด้วยจุลภาค)" /></v-col>
          <v-col cols="12" sm="4"><v-text-field v-model.number="s.report.day" type="number" min="1" max="28" label="ส่งวันที่ของเดือน" /></v-col>
        </v-row>
        <div class="text-caption" style="opacity:.6">สรุปรายได้ ค้างชำระ และอุปกรณ์ออฟไลน์ของเดือนที่แล้ว ส่งหลัง 08:00 น.<span v-if="s.report.lastPeriod"> · ส่งล่าสุดงวด {{ s.report.lastPeriod }}</span></div>
        <div class="d-flex ga-2 flex-wrap mt-3">
          <v-btn color="primary" variant="elevated" :loading="busy === 'report'" @click="save('report')">บันทึก</v-btn>
          <v-btn variant="tonal" :loading="busy === 'prev'" @click="showPreview">ดูตัวอย่าง</v-btn>
          <v-btn variant="tonal" :loading="busy === 'rsend'" @click="sendReport">ส่งตอนนี้</v-btn>
        </div>
      </v-card>
      <v-card class="pa-5">
        <div class="section-title"><v-icon icon="mdi-flask" color="warning" />โหมดเดโม</div>
        <v-switch v-model="s.app.demoMode" color="warning" hide-details label="จำลองอุปกรณ์ออนไลน์และค่าไฟรายชั่วโมงต่อเนื่อง" />
        <div class="text-caption mb-3" style="opacity:.6">เปิดไว้สำหรับนำเสนอลูกค้า · ปิดเมื่อใช้งานจริง (อุปกรณ์จริงจะส่งสัญญาณเอง)</div>
        <v-btn variant="tonal" :loading="busy === 'app'" @click="save('app')">บันทึก</v-btn>
      </v-card>
    </v-col>
    <v-col cols="12" lg="6">
      <v-card class="pa-5">
        <div class="section-title"><v-icon icon="mdi-lightning-bolt" color="secondary" />อัตราค่าไฟ (ใช้พยากรณ์ค่าไฟของลูกบ้าน)</div>
        <v-row dense>
          <v-col cols="6" sm="4"><v-text-field v-model.number="s.tariff.ft" type="number" step="0.0001" label="ค่า Ft (บาท/หน่วย)" /></v-col>
          <v-col cols="6" sm="4"><v-text-field v-model.number="s.tariff.vatPct" type="number" label="VAT (%)" /></v-col>
          <v-col cols="6" sm="4"><v-text-field v-model.number="s.tariff.buybackRate" type="number" step="0.01" label="รับซื้อไฟโซลาร์ (บาท/หน่วย)" /></v-col>
          <v-col cols="6"><v-text-field v-model.number="s.tariff.tou.peak" type="number" step="0.0001" label="TOU On-Peak" /></v-col>
          <v-col cols="6"><v-text-field v-model.number="s.tariff.tou.offPeak" type="number" step="0.0001" label="TOU Off-Peak" /></v-col>
        </v-row>
        <div class="text-caption mt-2" style="opacity:.6">อัตราก้าวหน้าบ้านอยู่อาศัย (1.1.1 / 1.1.2) ใช้ตามโครงสร้างที่ประกาศ · ค่า Ft ปรับทุก 4 เดือนตามประกาศ กกพ. (ค่าเริ่มต้น {{ s.tariffDefault.ft }})</div>
        <v-btn class="mt-4" color="primary" variant="elevated" :loading="busy === 'tariff'" @click="save('tariff')">บันทึกอัตรา</v-btn>
        <v-divider class="my-5" />
        <div class="section-title"><v-icon icon="mdi-calculator" color="info" />ทดลองคำนวณ</div>
        <v-slider v-model="calcUnits" :min="50" :max="1500" :step="10" color="primary" hide-details thumb-label><template #append><b>{{ calcUnits }} หน่วย</b></template></v-slider>
        <v-row v-if="calc" dense class="mt-2">
          <v-col cols="6"><v-card variant="tonal" class="pa-3"><div class="text-caption">อัตราปกติ ({{ calc.normal.scheme }})</div><div class="metric-sm">{{ baht(calc.normal.total) }}</div></v-card></v-col>
          <v-col cols="6"><v-card variant="tonal" class="pa-3"><div class="text-caption">TOU (Peak 45%)</div><div class="metric-sm">{{ baht(calc.tou.total) }}</div></v-card></v-col>
        </v-row>
      </v-card>
      <v-card class="pa-5 mt-4">
        <div class="section-title"><v-icon icon="mdi-database-arrow-down-outline" color="primary" />สำรองข้อมูล<v-spacer /><v-btn color="primary" variant="elevated" size="small" prepend-icon="mdi-backup-restore" :loading="busy === 'bk'" @click="backupNow">สำรองตอนนี้</v-btn></div>
        <div v-if="backups" class="d-flex flex-wrap ga-2 mb-2">
          <v-chip size="small" variant="tonal" color="success" prepend-icon="mdi-clock-outline">อัตโนมัติทุกวัน หลัง 03:00 · เก็บ {{ backups.keep }} ไฟล์ล่าสุด</v-chip>
          <v-chip size="small" variant="tonal" :color="backups.encrypted ? 'success' : 'warning'" :prepend-icon="backups.encrypted ? 'mdi-lock' : 'mdi-lock-open-variant-outline'">{{ backups.encrypted ? 'เข้ารหัสไฟล์สำรอง' : 'ไม่เข้ารหัส (ตั้ง BACKUP_KEY)' }}</v-chip>
        </div>
        <div v-for="b in backups?.items || []" :key="b.name" class="d-flex align-center ga-2 py-2" style="border-bottom:1px solid var(--line)">
          <div class="mr-auto" style="min-width:0"><div class="text-body-2 font-weight-medium" style="word-break:break-all">{{ b.name }}</div><div class="text-caption" style="opacity:.6">{{ dateTime(b.at) }} · {{ kb(b.size) }}</div></div>
          <v-btn icon="mdi-download" size="small" variant="text" aria-label="ดาวน์โหลด" @click="downloadBackup(b.name)" /><v-btn icon="mdi-delete" size="small" variant="text" color="error" aria-label="ลบ" @click="removeBackup(b.name)" />
        </div>
        <div v-if="backups && !backups.items.length" class="text-caption" style="opacity:.6">ยังไม่มีไฟล์สำรอง</div>
        <v-alert type="info" variant="tonal" density="compact" class="mt-3" style="font-size:.8rem">สำรองข้อมูลลูกค้า บ้าน ใบแจ้งหนี้ ตั้งค่า และเหตุการณ์/พลังงาน <b>ไม่รวมไฟล์รูปและคลิป</b> (ไฟล์ใหญ่ ให้สำรองด้วย mongodump แยก) เก็บไฟล์ไว้นอกเครื่องเซิร์ฟเวอร์ด้วย · กู้คืน: หยุดเซิร์ฟเวอร์แล้วรัน <code>npm run restore -- &lt;ไฟล์&gt; --yes</code> ในโฟลเดอร์ backend</v-alert>
      </v-card>
    </v-col>
  </v-row>
  <v-dialog :model-value="!!preview" max-width="680" scrollable @update:model-value="preview = null">
    <v-card v-if="preview"><v-card-title class="text-subtitle-1 font-weight-bold">ตัวอย่างรายงาน · {{ preview.subject }}</v-card-title><v-card-text><iframe :srcdoc="preview.html" sandbox="" style="width:100%;height:480px;border:0;background:#fff;border-radius:8px" /></v-card-text><v-card-actions><v-spacer /><v-btn @click="preview = null">ปิด</v-btn></v-card-actions></v-card>
  </v-dialog>
</template>
