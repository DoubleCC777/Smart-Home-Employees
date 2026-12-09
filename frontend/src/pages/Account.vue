<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import { get, put, post, del, session, auth, postWithPin, putWithPin } from '../api.js';
import { ROLE, dateTime, ago, CHANNEL } from '../lib/format.js';
import { toast } from '../lib/toast.js';
import { enablePush, disablePush, currentSubscription, pushSupported } from '../lib/push.js';
import { canInstall, installed, isIOS, promptInstall } from '../lib/install.js';
import { toDigits } from '../lib/pinDigits.js';
import PageHead from '../components/PageHead.vue';
import Confirm from '../components/Confirm.vue';
import PinDialog from '../components/PinDialog.vue';

const me = ref({ name: '', phone: '' });
const pw = ref({ current: '', next: '', confirm: '' });
const pinForm = ref({ password: '', pin: '', current: '' });
// เปลี่ยน PIN: ยืนยันด้วย PIN เดิม 6 หลัก · ลืม PIN หรือยังไม่เคยตั้ง -> ยืนยันด้วยรหัสผ่านแทน
const pinByPassword = ref(false);
const digits6 = (v) => toDigits(v, 6); // รองรับพิมพ์ตอนคีย์บอร์ดเป็นภาษาไทย
// เบราว์เซอร์กรอกรหัสผ่านที่จำไว้ให้เอง: ช่องโชว์ ●●●● แต่หน้าเว็บยังไม่รู้ค่า -> อ่านค่าจริงจากช่องตอนกดปุ่ม
// ช่องรหัสผ่านปัจจุบันล็อกไว้จนกว่าเจ้าของจะคลิกช่อง — เบราว์เซอร์จะไม่เติมรหัสที่จำไว้ให้เอง
const typed = ref({ pinPw: false, pwCur: false, pinCur: false });
const pinPwField = ref(null); const pwCurField = ref(null);
const fieldValue = (r) => r.value?.$el?.querySelector('input')?.value || '';
// PDPA
const cons = ref(null); const myReq = ref([]); const delDlg = ref(false); const delReason = ref('');
async function loadPrivacy() { try { [cons.value, myReq.value] = await Promise.all([get('/me/consents'), get('/me/data-requests')]); } catch { /* ไม่บล็อกหน้า */ } }
async function setLocation(v) { try { cons.value = await post('/me/consents', { location: !!v }); toast.ok(v ? 'ยินยอมการใช้ตำแหน่งแล้ว' : 'ถอนความยินยอมการใช้ตำแหน่งแล้ว'); } catch (e) { toast.err(e); await loadPrivacy(); } }
// ดาวน์โหลดข้อมูลของฉัน / ขอลบบัญชี: กดยืนยันก่อน แล้วกรอก PIN (หลังบ้านตรวจ PIN จริง)
const dlConfirm = ref(false);
const pinOpen = ref(false);
const pinJob = ref(null);
function askPin(job) {
  if (!auth.user?.has_pin) { toast.err('ต้องตั้ง PIN ก่อนจึงจะทำรายการนี้ได้ — ตั้งได้ที่กรอบ "PIN เข้าสู่ระบบ" ด้านล่าง'); return; }
  pinJob.value = job; pinOpen.value = true;
}
function confirmDownload() {
  dlConfirm.value = false;
  askPin({ title: 'ดาวน์โหลดข้อมูลของฉัน', subtitle: 'กรอก PIN 6 หลักเพื่อยืนยัน', run: downloadMyData });
}
async function downloadMyData(pin) {
  const r = await fetch('/api/me/data-export', { headers: { Authorization: `Bearer ${session.token}`, 'X-Confirm-Pin': pin } });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'ดาวน์โหลดไม่สำเร็จ'); // PIN ผิด → กล่อง PIN แสดงข้อความ
  const url = URL.createObjectURL(await r.blob()); const a = document.createElement('a'); a.href = url; a.download = 'my-data.json'; a.click(); URL.revokeObjectURL(url);
  toast.ok('ดาวน์โหลดข้อมูลแล้ว');
}
// ต้องกรอกเหตุผลก่อนส่งคำขอลบ
const delTried = ref(false);
const delMiss = computed(() => delTried.value && !String(delReason.value || '').trim());
function confirmDelete() {
  delTried.value = true;
  if (delMiss.value) return;
  delDlg.value = false;
  askPin({ title: 'ขอลบบัญชีและข้อมูล', subtitle: 'กรอก PIN 6 หลักเพื่อยืนยันส่งคำขอลบ', run: requestDelete });
}
async function requestDelete(pin) {
  await postWithPin('/me/deletion-request', { reason: delReason.value }, pin);
  delReason.value = ''; toast.ok('ส่งคำขอลบข้อมูลแล้ว — ผู้ดูแลจะดำเนินการภายใน 30 วัน'); await loadPrivacy();
}
const REQ_ST = { pending: ['รอดำเนินการ', 'warning'], done: ['ดำเนินการแล้ว', 'success'], rejected: ['ปฏิเสธ', 'grey'] };
const pinOk = (v) => /^[0-9]{6}$/.test(v || '');
const ch = ref(null);
const link = ref(null);
const thisDevice = ref(false);
const busy = ref('');
const testResult = ref(null);
let poll;

async function load() {
  me.value = await get('/me');
  ch.value = await get('/me/channels');
  thisDevice.value = !!(await currentSubscription().catch(() => null));
}
// บันทึกข้อมูลส่วนตัว: กดยืนยันก่อน แล้วกรอก PIN (หลังบ้านตรวจ PIN จริง)
const meConfirm = ref(false);
function confirmSaveMe() { meConfirm.value = false; askPin({ title: 'บันทึกข้อมูลส่วนตัว', subtitle: 'กรอก PIN 6 หลักเพื่อยืนยันการแก้ไข', run: saveMe }); }
async function saveMe(pin) { const u = await putWithPin('/me', { name: me.value.name, phone: me.value.phone }, pin); session.setUser(u); toast.ok('บันทึกข้อมูลแล้ว'); }
const curPinErr = ref(''); // ข้อความเมื่อ PIN ปัจจุบันไม่ถูกต้อง
async function savePin() {
  curPinErr.value = '';
  const byPin = auth.user?.has_pin && !pinByPassword.value;
  if (byPin) {
    if (!pinOk(pinForm.value.current)) return toast.err('กรอก PIN ปัจจุบัน 6 หลัก');
  } else {
    if (!pinForm.value.password) pinForm.value.password = fieldValue(pinPwField);
    if (!pinForm.value.password) return toast.err('กรอกรหัสผ่านปัจจุบันเพื่อยืนยัน');
  }
  if (!pinOk(pinForm.value.pin)) return toast.err('PIN ใหม่ต้องเป็นตัวเลข 6 หลัก');
  if (byPin && pinForm.value.pin === pinForm.value.current) return toast.err('PIN ใหม่ต้องไม่ซ้ำกับ PIN เดิม');
  busy.value = 'pin';
  try {
    await post('/me/pin', byPin ? { pin: pinForm.value.pin, currentPin: pinForm.value.current } : { pin: pinForm.value.pin, password: pinForm.value.password });
    pinByPassword.value = false;
    session.setUser({ has_pin: true });
    localStorage.setItem('sh-pin-user', JSON.stringify({ email: auth.user.email, name: auth.user.name }));
    pinForm.value = { password: '', pin: '', current: '' };
    toast.ok('ตั้ง PIN แล้ว — ครั้งต่อไปเข้าสู่ระบบด้วย PIN ได้เลย');
  } catch (e) {
    toast.err(e);
    // PIN ปัจจุบันผิด / ถูกล็อก → แสดงใต้ช่อง PIN ปัจจุบัน แล้วล้างให้กรอกใหม่ (หลังบ้านไม่เปลี่ยน PIN)
    if (byPin && /PIN/.test(e.message || '') && !/ไม่ซ้ำ/.test(e.message || '')) { curPinErr.value = e.message; pinForm.value.current = ''; }
  } finally { busy.value = ''; }
}
async function changePw() {
  if (!pw.value.current) pw.value.current = fieldValue(pwCurField);
  if (!pw.value.current) return toast.err('กรอกรหัสผ่านปัจจุบัน');
  if (pw.value.next.length < 8) return toast.err('รหัสผ่านใหม่ต้องมีอย่างน้อย 8 ตัว');
  if (pw.value.next === pw.value.current) return toast.err('รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม');
  if (pw.value.next !== pw.value.confirm) return toast.err('รหัสผ่านใหม่ไม่ตรงกัน');
  busy.value = 'pw';
  try { await post('/me/password', { current: pw.value.current, next: pw.value.next }); session.setUser({ must_change_password: false }); pw.value = { current: '', next: '', confirm: '' }; toast.ok('เปลี่ยนรหัสผ่านแล้ว'); }
  catch (e) { toast.err(e); } finally { busy.value = ''; }
}
async function lineCode() {
  busy.value = 'line';
  try {
    link.value = await post('/me/line/link-code');
    clearInterval(poll);
    poll = setInterval(async () => { ch.value = await get('/me/channels'); if (ch.value.line.linked) { clearInterval(poll); link.value = null; toast.ok('เชื่อม LINE สำเร็จ'); } }, 4000);
  } catch (e) { toast.err(e); } finally { busy.value = ''; }
}
async function lineUnlink() { await del('/me/line'); await load(); toast.ok('ยกเลิกการเชื่อม LINE แล้ว'); }
async function pushOn() { busy.value = 'push'; try { await enablePush(ch.value.push.publicKey); await load(); toast.ok('เปิดแจ้งเตือนบนอุปกรณ์นี้แล้ว'); } catch (e) { toast.err(e); } finally { busy.value = ''; } }
async function pushOff() { busy.value = 'push'; try { await disablePush(); await load(); toast.ok('ปิดแจ้งเตือนบนอุปกรณ์นี้แล้ว'); } catch (e) { toast.err(e); } finally { busy.value = ''; } }
async function test() { busy.value = 'test'; try { testResult.value = (await post('/me/notifications/test')).deliveries; } catch (e) { toast.err(e); } finally { busy.value = ''; } }
const deviceName = (ua) => (/iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'อุปกรณ์') + (/Edg\//.test(ua) ? ' · Edge' : /Chrome/.test(ua) ? ' · Chrome' : /Firefox/.test(ua) ? ' · Firefox' : /Safari/.test(ua) ? ' · Safari' : '');
onMounted(() => { load(); loadPrivacy(); });
onBeforeUnmount(() => clearInterval(poll));
</script>

<template>
  <PageHead title="บัญชีและช่องทางแจ้งเตือน" :sub="`${auth.user?.email} · ${ROLE[auth.user?.platform_role]}`" />
  <v-row>
    <v-col cols="12" lg="6">
      <v-card class="pa-5 mb-4">
        <div class="section-title"><v-icon icon="mdi-chat" color="success" />LINE</div>
        <template v-if="ch && !ch.line.available">
          <v-alert type="info" variant="tonal" density="compact">ผู้ดูแลระบบยังไม่ได้ตั้งค่า LINE Official Account (เมนู ระบบแจ้งเตือน)</v-alert>
        </template>
        <template v-else-if="ch?.line.linked">
          <div class="d-flex align-center ga-3">
            <v-avatar color="success" variant="tonal"><v-icon icon="mdi-check" /></v-avatar>
            <div class="mr-auto"><div class="font-weight-bold">เชื่อมแล้ว{{ ch.line.displayName ? ` · ${ch.line.displayName}` : '' }}</div><div class="text-caption" style="opacity:.6">ตั้งแต่ {{ dateTime(ch.line.linkedAt) }}</div></div>
            <v-btn variant="text" color="error" @click="lineUnlink">ยกเลิกการเชื่อม</v-btn>
          </div>
        </template>
        <template v-else-if="ch">
          <div class="text-body-2 mb-3" style="opacity:.8">รับแจ้งเตือนทาง LINE: เพิ่มเพื่อนบัญชีทางการ แล้วส่งรหัส 6 หลักในแชต</div>
          <div v-if="link" class="d-flex align-center ga-4 pa-4 mb-3" style="background:rgba(255,255,255,.05);border-radius:14px">
            <div><div class="text-caption" style="opacity:.6">รหัสของคุณ (หมดอายุใน 15 นาที)</div><div class="text-h4 font-weight-black" style="letter-spacing:6px">{{ link.code }}</div></div>
            <v-spacer />
            <v-btn v-if="link.addFriendUrl" :href="link.addFriendUrl" target="_blank" rel="noopener" color="success" variant="flat" prepend-icon="mdi-account-plus">เพิ่มเพื่อน {{ link.basicId }}</v-btn>
          </div>
          <v-btn color="success" variant="tonal" prepend-icon="mdi-link-variant" :loading="busy === 'line'" @click="lineCode">{{ link ? 'ขอรหัสใหม่' : 'เชื่อมบัญชี LINE' }}</v-btn>
        </template>
      </v-card>

      <v-card class="pa-5 mb-4">
        <div class="section-title"><v-icon icon="mdi-cellphone-message" color="info" />Web Push (มือถือ/คอมพิวเตอร์)</div>
        <v-alert v-if="!pushSupported()" type="warning" variant="tonal" density="compact" class="mb-3">เบราว์เซอร์นี้ใช้ Web Push ไม่ได้ — ต้องเปิดผ่าน https หรือ localhost (iPhone ต้อง "เพิ่มไปยังหน้าจอโฮม" ก่อน)</v-alert>
        <div class="d-flex align-center ga-3 mb-3">
          <div class="mr-auto"><div class="font-weight-bold">อุปกรณ์นี้</div><div class="text-caption" style="opacity:.6">{{ thisDevice ? 'เปิดรับแจ้งเตือนอยู่' : 'ยังไม่ได้เปิด' }}</div></div>
          <v-btn v-if="!thisDevice" color="info" variant="tonal" :disabled="!pushSupported() || !ch?.push.available" :loading="busy === 'push'" @click="pushOn">เปิดแจ้งเตือน</v-btn>
          <v-btn v-else variant="text" :loading="busy === 'push'" @click="pushOff">ปิดบนอุปกรณ์นี้</v-btn>
        </div>
        <v-list v-if="ch?.push.devices.length" density="compact" bg-color="transparent">
          <v-list-subheader>อุปกรณ์ที่ลงทะเบียน</v-list-subheader>
          <v-list-item v-for="d in ch.push.devices" :key="d.id" prepend-icon="mdi-devices" :title="deviceName(d.user_agent || '')" :subtitle="`เพิ่มเมื่อ ${dateTime(d.created_at)}${d.last_ok_at ? ` · ส่งล่าสุด ${ago(d.last_ok_at)}` : ''}`" />
        </v-list>
      </v-card>

      <v-card class="pa-5">
        <div class="section-title"><v-icon icon="mdi-bell-check" color="primary" />ทดสอบการแจ้งเตือน</div>
        <div class="text-body-2 mb-3" style="opacity:.75">ส่งข้อความทดสอบถึงตัวคุณทุกช่องทาง · ตั้งค่าว่าจะรับเหตุการณ์ไหนได้ที่หน้าบ้านแต่ละหลัง เมนู "การแจ้งเตือน"</div>
        <v-btn color="primary" variant="elevated" prepend-icon="mdi-send" :loading="busy === 'test'" @click="test">ส่งทดสอบ</v-btn>
        <div v-if="testResult" class="d-flex flex-wrap ga-2 mt-3">
          <v-chip color="success" variant="tonal" prepend-icon="mdi-bell">ในแอป: ส่งแล้ว</v-chip>
          <v-chip v-for="d in testResult" :key="d.channel" :color="d.ok ? 'success' : 'error'" variant="tonal" :prepend-icon="CHANNEL[d.channel]?.[1]">{{ CHANNEL[d.channel]?.[0] }}: {{ d.ok ? 'ส่งแล้ว' : d.error }}</v-chip>
        </div>
      </v-card>
    </v-col>

    <v-col cols="12" lg="6">
      <v-card class="pa-5 mb-4">
        <div class="section-title"><v-icon icon="mdi-account" color="primary" />ข้อมูลส่วนตัว</div>
        <div class="d-flex flex-column ga-3">
          <v-text-field v-model="me.name" label="ชื่อ-นามสกุล" />
          <v-text-field v-model="me.phone" label="เบอร์โทร" />
          <v-text-field :model-value="me.email" label="อีเมล" disabled />
        </div>
        <v-btn class="mt-4" color="primary" variant="tonal" :loading="busy === 'me'" @click="meConfirm = true">บันทึก</v-btn>
      </v-card>
      <v-card class="pa-5 mb-4">
        <div class="section-title"><v-icon icon="mdi-cellphone-arrow-down" color="primary" />ติดตั้งแอปบนมือถือ / คอมพิวเตอร์</div>
        <div v-if="installed" class="text-body-2"><v-icon icon="mdi-check-circle" color="success" size="18" /> กำลังใช้งานในโหมดแอปอยู่แล้ว</div>
        <template v-else>
          <p class="text-body-2 mb-3" style="opacity:.8">ติดตั้งไว้บนหน้าจอหลักเพื่อเปิดเร็ว เต็มจอ ใช้ได้ทั้ง Android, iPhone/iPad และคอมพิวเตอร์ (ไม่ต้องผ่านสโตร์) และรับแจ้งเตือนได้ดีขึ้น</p>
          <v-btn v-if="canInstall" color="primary" variant="elevated" prepend-icon="mdi-download" @click="promptInstall">ติดตั้งแอป</v-btn>
          <div v-else-if="isIOS()" class="text-body-2"><b>iPhone / iPad:</b> เปิดเว็บนี้ใน <b>Safari</b> → แตะปุ่มแชร์ <v-icon icon="mdi-export-variant" size="16" /> → เลือก <b>เพิ่มลงในหน้าจอโฮม</b></div>
          <div v-else class="text-body-2" style="opacity:.8"><b>Android / Chrome / Edge:</b> เปิดเมนูของเบราว์เซอร์ (⋮) แล้วเลือก <b>ติดตั้งแอป</b> หรือ <b>เพิ่มลงในหน้าจอหลัก</b> (ต้องเปิดผ่าน https)</div>
        </template>
      </v-card>
      <v-card class="pa-5 mb-4">
        <div class="section-title"><v-icon icon="mdi-shield-account-outline" color="primary" />ความเป็นส่วนตัวและข้อมูลของฉัน</div>
        <v-switch v-if="cons" :model-value="cons.location" color="primary" hide-details density="compact" label="ยินยอมให้ใช้ตำแหน่งจากมือถือ (Geofence)" @update:model-value="setLocation" />
        <div class="text-caption mb-3" style="opacity:.65">ปิดแล้วระบบจะไม่รับตำแหน่งของคุณ และไม่เปิด-ปิดโหมดบ้านอัตโนมัติจากการเดินทางของคุณ</div>
        <div class="d-flex flex-wrap ga-2">
          <v-btn variant="tonal" prepend-icon="mdi-file-document-outline" href="/privacy" target="_blank">นโยบายความเป็นส่วนตัว</v-btn>
          <v-btn variant="tonal" prepend-icon="mdi-download" @click="dlConfirm = true">ดาวน์โหลดข้อมูลของฉัน</v-btn>
          <v-btn variant="tonal" color="error" prepend-icon="mdi-account-remove-outline" :disabled="myReq.some((r) => r.status === 'pending')" @click="delTried = false; delDlg = true">ขอลบบัญชีและข้อมูล</v-btn>
        </div>
        <div v-for="r in myReq.slice(0, 3)" :key="r.id" class="text-caption mt-3">คำขอลบเมื่อ {{ dateTime(r.created_at) }} <v-chip size="x-small" variant="tonal" :color="REQ_ST[r.status][1]">{{ REQ_ST[r.status][0] }}</v-chip><span v-if="r.result_note"> · {{ r.result_note }}</span></div>
      </v-card>
      <v-dialog v-model="delDlg" max-width="460"><v-card class="pa-5"><div class="text-h6 font-weight-bold mb-2">ขอลบบัญชีและข้อมูล</div><p class="text-body-2" style="opacity:.8">ผู้ดูแลจะตรวจสอบและล้างข้อมูลส่วนบุคคลของคุณภายใน 30 วัน บัญชีจะถูกปิดและเข้าสู่ระบบไม่ได้อีก (เจ้าของบ้านที่ยังมีสมาชิกอื่นต้องโอนสิทธิ์เจ้าของก่อน)</p><v-textarea v-model="delReason" label="เหตุผล *" rows="2" class="mt-4" :hide-details="!delMiss" :error-messages="delMiss ? ['กรอกเหตุผลที่ขอลบ'] : []" @update:model-value="delTried = false" /><div class="d-flex justify-end ga-2"><v-btn variant="text" @click="delDlg = false">ยกเลิก</v-btn><v-btn color="error" variant="elevated" @click="confirmDelete">ยืนยันส่งคำขอลบ</v-btn></div></v-card></v-dialog>
      <v-card class="pa-5 mb-4">
        <div class="section-title"><v-icon icon="mdi-dialpad" color="primary" />PIN เข้าสู่ระบบ {{ auth.user?.has_pin ? '(ตั้งไว้แล้ว)' : '(ยังไม่ได้ตั้ง)' }}</div>
        <div class="text-caption mb-3" style="opacity:.7">PIN 6 หลักใช้เข้าสู่ระบบครั้งต่อไปบนอุปกรณ์นี้ แทนการกรอกอีเมลและรหัสผ่าน</div>
        <div class="d-flex flex-column ga-3">
          <v-text-field v-if="auth.user?.has_pin && !pinByPassword" :model-value="pinForm.current" @update:model-value="(v) => { pinForm.current = digits6(v); curPinErr = ''; }" :error-messages="curPinErr ? [curPinErr] : []" label="PIN ปัจจุบัน (ตัวเลข 6 หลัก)" type="password" inputmode="numeric" maxlength="6" name="current-pin" autocomplete="new-password" :readonly="!typed.pinCur" @focus="typed.pinCur = true" />
          <v-text-field v-else ref="pinPwField" v-model="pinForm.password" label="รหัสผ่านปัจจุบัน (เพื่อยืนยัน)" type="password" autocomplete="new-password" name="pin-confirm-password" :readonly="!typed.pinPw" @focus="typed.pinPw = true" />
          <v-text-field :model-value="pinForm.pin" @update:model-value="(v) => (pinForm.pin = digits6(v))" label="PIN ใหม่ (ตัวเลข 6 หลัก)" type="password" inputmode="numeric" maxlength="6" name="new-pin" :rules="[(v) => !v || pinOk(v) || 'ต้องเป็นตัวเลข 6 หลัก', (v) => !v || !pinForm.current || v !== pinForm.current || 'PIN ใหม่ต้องไม่ซ้ำกับ PIN เดิม']" autocomplete="new-password" />
        </div>
        <v-btn class="mt-4" color="primary" variant="tonal" :loading="busy === 'pin'" :disabled="!pinOk(pinForm.pin)" @click="savePin">{{ auth.user?.has_pin ? 'เปลี่ยน PIN' : 'ตั้ง PIN' }}</v-btn>
        <v-btn v-if="auth.user?.has_pin" class="mt-4 ml-2" variant="text" size="small" @click="pinByPassword = !pinByPassword; pinForm.current = ''; pinForm.password = ''">{{ pinByPassword ? 'ยืนยันด้วย PIN เดิม' : 'ลืม PIN? ยืนยันด้วยรหัสผ่านแทน' }}</v-btn>
      </v-card>
      <v-card class="pa-5">
        <div class="section-title"><v-icon icon="mdi-lock-reset" color="primary" />เปลี่ยนรหัสผ่าน</div>
        <div class="d-flex flex-column ga-3">
          <v-text-field ref="pwCurField" v-model="pw.current" label="รหัสผ่านปัจจุบัน" type="password" autocomplete="new-password" name="change-current-password" :readonly="!typed.pwCur" @focus="typed.pwCur = true" />
          <v-text-field v-model="pw.next" label="รหัสผ่านใหม่ (อย่างน้อย 8 ตัว)" :rules="[(v) => !v || !pw.current || v !== pw.current || 'รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม']" type="password" autocomplete="new-password" />
          <v-text-field v-model="pw.confirm" label="ยืนยันรหัสผ่านใหม่" type="password" autocomplete="new-password" />
        </div>
        <v-btn class="mt-4" color="primary" variant="tonal" :loading="busy === 'pw'" :disabled="pw.next.length < 8" @click="changePw">เปลี่ยนรหัสผ่าน</v-btn>
      </v-card>
    </v-col>
  </v-row>
  <Confirm v-model="meConfirm" title="บันทึกข้อมูลส่วนตัว" color="primary" :text="`บันทึกชื่อ ${me?.name || '-'} และเบอร์โทร ${me?.phone || '-'}`" confirm-text="ยืนยัน" @confirm="confirmSaveMe" />
  <Confirm v-model="dlConfirm" title="ดาวน์โหลดข้อมูลของฉัน" color="primary" text="ดาวน์โหลดไฟล์ข้อมูลส่วนบุคคลทั้งหมดของคุณ — ไฟล์มีข้อมูลส่วนตัว เก็บรักษาให้ดี" confirm-text="ยืนยัน" @confirm="confirmDownload" />
  <!-- กรอก PIN ยืนยัน: หลังบ้านตรวจ PIN จริง · ผิด = ขึ้นข้อความให้กรอกใหม่ -->
  <PinDialog v-model="pinOpen" :title="pinJob?.title" :subtitle="pinJob?.subtitle" :action="(pin) => pinJob.run(pin)" />
</template>
