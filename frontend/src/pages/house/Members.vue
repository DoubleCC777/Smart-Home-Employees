<script setup>
import { ref, inject, computed, onMounted } from 'vue';
import { get, post, del, postWithPin, delWithPin, auth, isManager, isAdmin } from '../../api.js';
import { HOUSE_ROLE, dateTime, date, ago } from '../../lib/format.js';
import { toast } from '../../lib/toast.js';
import Confirm from '../../components/Confirm.vue';
import PinDialog from '../../components/PinDialog.vue';

const { id, role, changed } = inject('house');
const members = ref([]); const invites = ref([]); const plan = ref(null);
const dlg = ref(false); const inv = ref({ role: 'member', hours: 72, max_uses: 1, membership_days: null }); const qr = ref(null); const creating = ref(false);
const revoking = ref(null);
// จัดการได้: เจ้าของบ้าน หรือแอดมิน/นิติบุคคลที่ดูแลบ้านนี้ (role = 'manager')
const isOwner = computed(() => role.value === 'owner' || role.value === 'manager');
const isStaffView = computed(() => role.value === 'manager');
// กดอนุมัติเข้าบ้านได้เฉพาะเจ้าของบ้าน หรือแอดมิน (นิติบุคคลดูได้ ปฏิเสธได้ แต่อนุมัติไม่ได้)
const canApprove = computed(() => role.value === 'owner' || isAdmin());
// บัญชีพนักงานทุกรายการต้องยืนยันแล้วกรอก PIN (หลังบ้านตรวจ PIN จริง) · เจ้าของบ้านทั่วไปทำได้ทันทีเหมือนเดิม
const needPin = isManager();
const pinOpen = ref(false); const pinJob = ref(null);
const confirmJob = ref(null); // { title, text, color, run }
function guarded(title, text, run, color = 'primary') {
  if (!needPin) return run();
  confirmJob.value = { title, text, color, run };
}
function confirmGo() {
  const j = confirmJob.value; confirmJob.value = null;
  if (!auth.user?.has_pin) return toast.err('ต้องตั้ง PIN ก่อนจึงจะทำรายการนี้ได้ — ตั้งได้ที่หน้า "บัญชีและช่องทางแจ้งเตือน"');
  pinJob.value = { title: j.title, subtitle: 'กรอก PIN 6 หลักเพื่อยืนยัน', run: j.run }; pinOpen.value = true;
}
const send = (path, body, pin) => (pin ? postWithPin(path, body, pin) : post(path, body));
const pending = computed(() => members.value.filter((m) => m.status === 'pending'));
// เรียง: เจ้าของบ้านอยู่บนสุด → ลูกบ้าน → ผู้เข้าชั่วคราว (ในกลุ่มเดียวกันเรียงตามวันที่เข้าบ้าน)
const ROLE_ORDER = { owner: 0, member: 1, guest: 2 };
const active = computed(() => members.value.filter((m) => m.status === 'active')
  .sort((a, b) => (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9) || String(a.created_at).localeCompare(String(b.created_at))));
// บ้านต้องมีเจ้าของบ้านก่อน จึงจะเชิญ/อนุมัติลูกบ้านได้
const hasOwner = computed(() => active.value.some((m) => m.role === 'owner'));
function openInvite(r) { qr.value = null; inv.value.role = r || (hasOwner.value ? 'member' : 'owner'); if (inv.value.role === 'owner') inv.value.max_uses = 1; dlg.value = true; }
const limit = computed(() => plan.value?.member_limit ?? null);
const seatsUsed = computed(() => active.value.length);
const full = computed(() => limit.value !== null && seatsUsed.value + pending.value.length >= limit.value);
const loaded = ref(false);
async function load() { members.value = await get(`/houses/${id}/members`); plan.value = await get(`/houses/${id}/subscription`).catch(() => null); if (isOwner.value) invites.value = await get(`/houses/${id}/invitations`); loaded.value = true; }
const reload = async () => { await load(); changed?.(); }; // แจ้งหน้าแม่ให้อัปเดตตัวเลขรายการบ้าน
async function doCreate(pin) {
  creating.value = true;
  try { qr.value = await send(`/houses/${id}/invitations`, { ...inv.value, membership_days: inv.value.role === 'guest' ? inv.value.membership_days || 7 : null, ...(inv.value.role === 'owner' ? { max_uses: 1 } : {}) }, pin); await reload(); }
  catch (e) { if (pin) throw e; toast.err(e); } finally { creating.value = false; }
}
const create = () => guarded(inv.value.role === 'owner' ? 'ส่งมอบบ้านให้เจ้าของบ้าน' : 'สร้าง QR เชิญเข้าบ้าน', inv.value.role === 'owner' ? 'สร้าง QR สิทธิ์เจ้าของบ้าน ผู้ที่สแกนจะเป็นเจ้าของบ้านทันที' : `เชิญ${HOUSE_ROLE[inv.value.role]}เข้าบ้านนี้`, doCreate);
const joinLink = computed(() => (qr.value ? `${location.origin}/join?t=${qr.value.token}` : ''));
async function doAct(m, a, pin) {
  try { await send(`/memberships/${m.id}/${a}`, {}, pin); toast.ok(a === 'approve' ? 'อนุมัติแล้ว' : 'นำออกจากบ้านแล้ว'); revoking.value = null; await reload(); }
  catch (e) { if (pin) throw e; toast.err(e); }
}
function act(m, a) {
  revoking.value = null;
  if (a === 'approve') return guarded('อนุมัติสมาชิก', `อนุมัติ ${m.name} เข้าเป็น${HOUSE_ROLE[m.role]}`, (pin) => doAct(m, a, pin), 'success');
  if (needPin) return guarded(m.status === 'pending' ? 'ปฏิเสธคำขอ' : 'นำสมาชิกออกจากบ้าน', `${m.name} จะไม่เห็นกล้องและการแจ้งเตือนของบ้านนี้`, (pin) => doAct(m, a, pin), 'error');
  return doAct(m, a);
}
async function doSetRole(m, r, pin) {
  try { await send(`/memberships/${m.id}/role`, { role: r }, pin); toast.ok('เปลี่ยนบทบาทแล้ว'); await reload(); }
  catch (e) { if (pin) throw e; toast.err(e); }
}
const setRole = (m, r) => guarded('เปลี่ยนบทบาท', `เปลี่ยน ${m.name} เป็น${r === 'owner' ? 'เจ้าของร่วม' : HOUSE_ROLE[r]}`, (pin) => doSetRole(m, r, pin));
async function doRevokeInvite(i, pin) { pin ? await delWithPin(`/houses/${id}/invitations/${i.id}`, pin) : await del(`/houses/${id}/invitations/${i.id}`); await reload(); }
const revokeInvite = (i) => guarded('ยกเลิกคำเชิญ', `ยกเลิกคำเชิญ${HOUSE_ROLE[i.role]} — QR นี้จะใช้ไม่ได้อีก`, (pin) => doRevokeInvite(i, pin), 'error');
const copy = async (t) => { await navigator.clipboard.writeText(t); toast.ok('คัดลอกแล้ว'); };
onMounted(load);
</script>

<template>
  <v-row :class="{ 'mb-fill': isStaffView }">
    <v-col cols="12" lg="8" class="mb-col">
      <v-card v-if="isOwner && pending.length" class="pa-5 mb-4" style="border-color:rgba(255,179,71,.5) !important">
        <div class="section-title"><v-icon icon="mdi-account-clock" color="warning" />รออนุมัติ ({{ pending.length }})</div>
        <div v-for="m in pending" :key="m.id" class="d-flex align-center ga-3 py-2">
          <v-avatar color="warning" variant="tonal">{{ m.name[0] }}</v-avatar>
          <div class="mr-auto"><div class="font-weight-bold">{{ m.name }}</div><div class="text-caption" style="opacity:.6">{{ m.email }} · ขอเข้าเป็น{{ HOUSE_ROLE[m.role] }} · {{ ago(m.created_at) }}</div></div>
          <v-btn v-if="canApprove && (hasOwner || m.role === 'owner')" color="success" variant="tonal" @click="act(m, 'approve')">อนุมัติ</v-btn><v-chip v-else size="small" variant="tonal" color="warning" :title="hasOwner ? 'อนุมัติได้เฉพาะเจ้าของบ้านหรือแอดมิน' : 'ต้องมีเจ้าของบ้านก่อน'">{{ hasOwner ? 'รอเจ้าของบ้าน/แอดมินอนุมัติ' : 'ต้องมีเจ้าของบ้านก่อน' }}</v-chip><v-btn variant="text" color="error" @click="act(m, 'revoke')">ปฏิเสธ</v-btn>
        </div>
      </v-card>
      <v-alert v-if="loaded && !hasOwner" type="warning" variant="tonal" density="comfortable" class="mb-4" style="flex: 0 0 auto" icon="mdi-home-alert">
        <div class="font-weight-bold">บ้านนี้ยังไม่มีเจ้าของบ้าน</div>
        <div class="text-body-2">ต้องมีเจ้าของบ้านก่อน จึงจะเชิญหรืออนุมัติลูกบ้านได้<template v-if="isStaffView"> — {{ active.length ? 'ตั้งคนในบ้านเป็นเจ้าของบ้าน (กดที่บทบาท) หรือส่งมอบบ้านด้วย QR' : 'ส่งมอบบ้านด้วย QR ให้เจ้าของบ้าน' }}</template></div>
        <template v-if="isStaffView" #append><v-btn color="warning" variant="flat" prepend-icon="mdi-key-variant" @click="openInvite('owner')">ส่งมอบให้เจ้าของบ้าน</v-btn></template>
      </v-alert>
      <v-card class="pa-5 mb-card">
        <div class="section-title"><v-icon icon="mdi-account-group" color="primary" />สมาชิกในบ้าน ({{ active.length }}{{ limit !== null ? ` / ${limit}` : '' }})<v-spacer />
          <v-btn v-if="isOwner" color="primary" variant="elevated" prepend-icon="mdi-qrcode-plus" :disabled="full || !hasOwner" @click="openInvite()">เชิญด้วย QR</v-btn></div>
        <div v-if="limit !== null" class="mb-3">
          <div class="progress-thin"><div :style="{ width: `${Math.min(100, (seatsUsed / limit) * 100)}%` }" /></div>
          <div class="text-caption mt-1" style="opacity:.7">แพ็กเกจ {{ plan.package }} รองรับสมาชิกสูงสุด {{ limit }} คน · ใช้ไป {{ seatsUsed }} คน<span v-if="pending.length"> · รออนุมัติ {{ pending.length }} คน</span></div>
        </div>
        <v-alert v-if="isOwner && full" type="warning" variant="tonal" density="compact" class="mb-3">สมาชิกเต็มตามแพ็กเกจแล้ว — ติดต่อผู้ดูแลเพื่ออัปเกรดแพ็กเกจ หรือนำสมาชิกออกก่อนจึงจะเชิญเพิ่มได้</v-alert>
        <div class="mb-list">
        <div v-for="m in active" :key="m.id" class="d-flex align-center ga-3 py-2" style="border-bottom:1px solid var(--glass-border)">
          <v-avatar :color="m.role === 'owner' ? 'primary' : 'info'" variant="tonal">{{ m.name.replace('คุณ', '')[0] }}</v-avatar>
          <div class="mr-auto" style="min-width:0">
            <div class="font-weight-bold">{{ m.name }}</div>
            <div class="text-caption" style="opacity:.6">{{ m.email }}{{ m.phone ? ` · ${m.phone}` : '' }}{{ m.expires_at ? ` · ใช้ได้ถึง ${date(m.expires_at)}` : '' }}</div>
          </div>
          <v-chip v-if="m.presence" size="small" :color="m.presence === 'home' ? 'success' : 'grey'" variant="tonal" :prepend-icon="m.presence === 'home' ? 'mdi-home' : 'mdi-walk'">{{ m.presence === 'home' ? 'อยู่บ้าน' : 'ไม่อยู่' }}</v-chip>
          <v-menu v-if="isOwner && m.role !== 'owner'">
            <template #activator="{ props }"><v-chip v-bind="props" size="small" variant="outlined" append-icon="mdi-menu-down">{{ HOUSE_ROLE[m.role] }}</v-chip></template>
            <v-list density="compact">
              <v-list-item v-for="r in ['member', 'guest', 'owner']" :key="r" :title="r === 'owner' ? (hasOwner ? 'ตั้งเป็นเจ้าของร่วม' : 'ตั้งเป็นเจ้าของบ้าน') : HOUSE_ROLE[r]" @click="setRole(m, r)" />
              <v-divider /><v-list-item title="นำออกจากบ้าน" base-color="error" @click="needPin ? act(m, 'revoke') : (revoking = m)" />
            </v-list>
          </v-menu>
          <v-chip v-else size="small" variant="tonal" :color="m.role === 'owner' ? 'primary' : undefined">{{ HOUSE_ROLE[m.role] }}</v-chip>
        </div>
        </div>
      </v-card>
    </v-col>
    <v-col v-if="isOwner" cols="12" lg="4">
      <v-card class="pa-5">
        <div class="section-title"><v-icon icon="mdi-qrcode" color="secondary" />คำเชิญที่ยังใช้ได้</div>
        <div v-for="i in invites" :key="i.id" class="d-flex align-center ga-2 py-2">
          <div class="mr-auto"><div class="text-body-2 font-weight-bold">{{ HOUSE_ROLE[i.role] }}</div><div class="text-caption" style="opacity:.6">ใช้ไป {{ i.used_count }}/{{ i.max_uses }} · หมดอายุ {{ dateTime(i.expires_at) }}</div></div>
          <v-btn size="small" variant="text" color="error" @click="revokeInvite(i)">ยกเลิก</v-btn>
        </div>
        <div v-if="!invites.length" class="text-caption" style="opacity:.6">ไม่มีคำเชิญที่ใช้งานอยู่</div>
      </v-card>
    </v-col>
  </v-row>

  <v-dialog v-model="dlg" max-width="520">
    <v-card class="pa-5">
      <div class="text-h6 font-weight-bold mb-4">{{ inv.role === 'owner' ? 'ส่งมอบบ้านให้เจ้าของบ้าน' : 'เชิญเข้าบ้านด้วย QR' }}</div>
      <template v-if="!qr">
        <v-row dense>
          <v-col cols="12"><v-btn-toggle v-model="inv.role" mandatory variant="outlined" divided rounded="lg" class="w-100">
            <v-btn v-if="isStaffView" value="owner" class="flex-grow-1">เจ้าของบ้าน</v-btn><v-btn value="member" class="flex-grow-1" :disabled="!hasOwner">ลูกบ้าน</v-btn><v-btn value="guest" class="flex-grow-1" :disabled="!hasOwner">ผู้เข้าชั่วคราว</v-btn></v-btn-toggle></v-col>
          <v-col cols="6"><v-select v-model="inv.hours" :items="[{ title: '1 ชั่วโมง', value: 1 }, { title: '24 ชั่วโมง', value: 24 }, { title: '3 วัน', value: 72 }, { title: '7 วัน', value: 168 }]" label="QR ใช้ได้" /></v-col>
          <v-col v-if="inv.role !== 'owner'" cols="6"><v-text-field v-model.number="inv.max_uses" type="number" min="1" max="100" label="จำนวนคนที่ใช้ได้" /></v-col>
          <v-col v-if="inv.role === 'guest'" cols="12"><v-text-field v-model.number="inv.membership_days" type="number" min="1" label="สิทธิ์ผู้เข้าชั่วคราว (วัน)" placeholder="7" /></v-col>
        </v-row>
        <div class="text-caption mt-3" style="opacity:.65"><template v-if="inv.role === 'owner'">ผู้ที่สแกนจะได้สิทธิ์เจ้าของบ้านทันที (ใช้ได้ 1 คน) — ส่งให้เจ้าของบ้านตัวจริงเท่านั้น</template><template v-else>ผู้ที่สแกนจะต้องรอ{{ isStaffView ? 'เจ้าของบ้านหรือผู้ดูแล' : 'คุณ' }}อนุมัติก่อนเข้าถึงข้อมูลบ้าน</template></div>
        <div class="d-flex justify-end ga-2 mt-4"><v-btn variant="text" @click="dlg = false">ปิด</v-btn><v-btn color="primary" variant="elevated" :loading="creating" @click="create">สร้าง QR</v-btn></div>
      </template>
      <template v-else>
        <div class="text-center"><div class="qr-box"><img :src="qr.qr" width="240" height="240" alt="QR เชิญเข้าบ้าน" /></div></div>
        <div class="text-caption mt-3" style="opacity:.65">ให้สแกนด้วยแอป Smart Home หรือส่งลิงก์นี้</div>
        <div class="d-flex ga-2 mt-1"><v-text-field :model-value="joinLink" readonly density="compact" /><v-btn icon="mdi-content-copy" variant="tonal" @click="copy(joinLink)" /></div>
        <div class="d-flex justify-end mt-4"><v-btn color="primary" variant="tonal" @click="dlg = false">เสร็จสิ้น</v-btn></div>
      </template>
    </v-card>
  </v-dialog>
  <Confirm :model-value="!!revoking" title="นำสมาชิกออกจากบ้าน" :text="`${revoking?.name} จะไม่เห็นกล้องและการแจ้งเตือนของบ้านนี้อีก`" confirm-text="นำออก" @update:model-value="revoking = null" @confirm="act(revoking, 'revoke')" />
  <Confirm :model-value="!!confirmJob" :title="confirmJob?.title" :text="confirmJob?.text" :color="confirmJob?.color || 'primary'" confirm-text="ยืนยัน" @update:model-value="confirmJob = null" @confirm="confirmGo" />
  <PinDialog v-model="pinOpen" :title="pinJob?.title" :subtitle="pinJob?.subtitle" :action="(pin) => pinJob.run(pin)" />
</template>

<style scoped>
/* มุมมองผู้ดูแล (หน้า ลูกบ้าน): สูงพอดีกรอบ รายชื่อเลื่อนในการ์ดแทนการเลื่อนทั้งหน้า */
.mb-fill { height: calc(100% + 12px); flex-wrap: nowrap; }
.mb-fill > .mb-col { display: flex; flex-direction: column; min-height: 0; height: 100%; }
.mb-fill .mb-card { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.mb-fill .mb-list { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: thin; margin-right: -8px; padding-right: 8px; }
@media (max-width: 1279px) { .mb-fill { height: auto; flex-wrap: wrap; } .mb-fill > .mb-col { height: auto; } }
</style>
