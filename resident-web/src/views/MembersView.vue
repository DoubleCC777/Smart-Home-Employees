<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useHouseStore } from '@/stores/house';
import { useAuthStore } from '@/stores/auth';
import { api } from '@/services/features.service';
import { initialOf } from '@/utils/format';
import type { HouseMember } from '@/types';
import InviteCard from '@/components/members/InviteCard.vue';

// สมาชิกในบ้าน — เจ้าของบ้านเพิ่มคนด้วยชื่อ + เบอร์โทร · เปลี่ยนสิทธิ์ · นำออก
// คนที่ถูกเพิ่ม: เปิดเว็บลูกบ้านด้วยเบอร์นั้น → ส่งคำขอเปิดใช้งาน → นิติบุคคลยืนยันตัวตน → ตั้ง PIN
const house = useHouseStore();
const auth = useAuthStore();
const members = ref<HouseMember[]>([]);
const loading = ref(false);
const error = ref('');
const isOwner = computed(() => house.current?.role === 'owner');
const ROLE: Record<string, string> = { owner: 'เจ้าของบ้าน', member: 'สมาชิก', guest: 'ผู้เข้าชั่วคราว' };
const PRES: Record<string, string> = { home: 'อยู่บ้าน', away: 'ไม่อยู่บ้าน' };
const phoneText = (m: HouseMember) => (m.phone ? m.phone.replace(/^(\d{3})(\d{3})(\d{4})$/, '$1-$2-$3') : '');

async function load() {
  if (!house.currentId) return;
  loading.value = true; error.value = '';
  try { members.value = await api.members(house.currentId); } catch (e) { error.value = (e as Error).message; } finally { loading.value = false; }
}
watch(() => house.currentId, load);
onMounted(load);

// เพิ่มสมาชิก
const dlg = ref(false);
const name = ref('');
const phone = ref('');
const role = ref<'member' | 'guest'>('member');
const days = ref(7);
const saving = ref(false);
const formErr = ref('');
const added = ref<{ name: string; phone: string } | null>(null);
const fmtPhone = (v: string) => { const d = v.replace(/\D/g, '').slice(0, 10); return d.length <= 3 ? d : d.length <= 6 ? `${d.slice(0, 3)}-${d.slice(3)}` : `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`; };
function openAdd() { name.value = ''; phone.value = ''; role.value = 'member'; days.value = 7; formErr.value = ''; added.value = null; dlg.value = true; }
async function add() {
  saving.value = true; formErr.value = '';
  try {
    const r = await api.addMember(house.currentId, { name: name.value, phone: phone.value.replace(/\D/g, ''), role: role.value, days: role.value === 'guest' ? days.value : undefined });
    added.value = { name: r.name, phone: r.phone };
    await load();
  } catch (e) { formErr.value = (e as Error).message; } finally { saving.value = false; }
}

// ส่งลิงก์เชิญให้สมาชิกที่ยังไม่ได้เข้าใช้
const inviteFor = ref<{ name: string; phone: string } | null>(null);

// เปลี่ยนสิทธิ์ / นำออก
const confirmRemove = ref<HouseMember | null>(null);
async function setRole(m: HouseMember, r: 'member' | 'guest') {
  try { await api.setRole(m.id, r); m.role = r; } catch (e) { error.value = (e as Error).message; }
}
async function remove() {
  const m = confirmRemove.value; if (!m) return;
  try { await api.removeMember(m.id); members.value = members.value.filter((x) => x.id !== m.id); confirmRemove.value = null; }
  catch (e) { error.value = (e as Error).message; confirmRemove.value = null; }
}
</script>

<template>
  <div class="wrap">
    <div class="d-flex align-center justify-space-between mb-2">
      <h1 class="h">สมาชิกในบ้าน</h1>
      <v-btn v-if="isOwner" color="primary" prepend-icon="mdi-account-plus-outline" @click="openAdd">เพิ่มสมาชิก</v-btn>
    </div>
    <p v-if="!isOwner" class="muted">เฉพาะเจ้าของบ้านเพิ่มหรือนำสมาชิกออกได้</p>
    <div v-if="error" class="err">{{ error }}</div>
    <div class="glass list">
      <div v-if="loading" class="text-center py-6"><v-progress-circular indeterminate color="secondary" /></div>
      <div v-for="m in members" :key="m.id" class="mem">
        <div class="av">{{ initialOf(m.name) }}</div>
        <div class="grow">
          <div class="nm">{{ m.name }} <span v-if="m.user_id === auth.user?.id" class="me">คุณ</span></div>
          <div class="muted text-body-2">
            {{ ROLE[m.role] }}<template v-if="phoneText(m)"> · {{ phoneText(m) }}</template>
            <template v-if="m.status === 'pending'"> · <span class="warn">รออนุมัติ</span></template>
            <template v-if="m.expires_at"> · ถึง {{ new Date(m.expires_at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' }) }}</template>
            <template v-if="(m as any).presence"> · {{ PRES[(m as any).presence] || '' }}</template>
          </div>
        </div>
        <template v-if="isOwner && m.role !== 'owner'">
          <select class="sel" :value="m.role" :aria-label="`สิทธิ์ของ ${m.name}`" @change="setRole(m, ($event.target as HTMLSelectElement).value as 'member' | 'guest')">
            <option value="member">สมาชิก</option><option value="guest">ผู้เข้าชั่วคราว</option>
          </select>
          <v-btn v-if="m.phone" icon="mdi-qrcode" variant="text" :aria-label="`ส่งลิงก์เชิญให้ ${m.name}`" title="ส่งลิงก์เชิญ" @click="inviteFor = { name: m.name, phone: m.phone }" />
          <v-btn icon="mdi-account-remove-outline" variant="text" color="error" :aria-label="`นำ ${m.name} ออก`" @click="confirmRemove = m" />
        </template>
      </div>
    </div>
    <div class="muted text-caption mt-2">สมาชิก: ดูและสั่งงานอุปกรณ์ได้ · ผู้เข้าชั่วคราว: ดูได้อย่างเดียว และหมดสิทธิ์อัตโนมัติตามวันที่กำหนด</div>

    <v-dialog v-model="dlg" max-width="440">
      <div class="glass glass-strong pa-5">
        <template v-if="!added">
          <div class="dh">เพิ่มสมาชิกในบ้าน</div>
          <v-text-field v-model="name" label="ชื่อ" autocomplete="off" class="mb-1" />
          <v-text-field :model-value="phone" label="เบอร์มือถือ" inputmode="tel" placeholder="081-234-5678" @update:model-value="phone = fmtPhone($event)" />
          <v-btn-toggle v-model="role" mandatory divided density="comfortable" class="mb-3" color="secondary">
            <v-btn value="member">สมาชิก</v-btn><v-btn value="guest">ผู้เข้าชั่วคราว</v-btn>
          </v-btn-toggle>
          <v-select v-if="role === 'guest'" v-model="days" :items="[1, 3, 7, 14, 30]" label="ใช้งานได้ (วัน)" />
          <div v-if="formErr" class="err">{{ formErr }}</div>
          <div class="d-flex justify-end ga-2 mt-2">
            <v-btn variant="text" @click="dlg = false">ยกเลิก</v-btn>
            <v-btn color="primary" :loading="saving" :disabled="name.trim().length < 2 || phone.replace(/\D/g, '').length < 9" @click="add">เพิ่ม</v-btn>
          </div>
        </template>
        <template v-else>
          <div class="text-center">
            <v-icon size="44" color="success">mdi-account-check</v-icon>
            <div class="dh mt-2">เพิ่ม {{ added.name }} แล้ว</div>
            <p class="muted mb-3">เข้าสู่ระบบด้วยเบอร์ {{ added.phone }} · นิติบุคคลยืนยันตัวตนครั้งแรก แล้วจึงตั้ง PIN ได้</p>
            <InviteCard :name="added.name" :phone="added.phone" :house-label="house.current?.unit_no" />
            <v-btn variant="text" block class="mt-3" @click="dlg = false">เรียบร้อย</v-btn>
          </div>
        </template>
      </div>
    </v-dialog>

    <v-dialog :model-value="!!inviteFor" max-width="400" @update:model-value="inviteFor = null">
      <div v-if="inviteFor" class="glass glass-strong pa-5">
        <div class="dh text-center">เชิญ {{ inviteFor.name }} เข้าใช้งาน</div>
        <InviteCard :name="inviteFor.name" :phone="inviteFor.phone" :house-label="house.current?.unit_no" />
        <v-btn variant="text" block class="mt-3" @click="inviteFor = null">ปิด</v-btn>
      </div>
    </v-dialog>

    <v-dialog :model-value="!!confirmRemove" max-width="380" @update:model-value="confirmRemove = null">
      <div v-if="confirmRemove" class="glass glass-strong pa-5">
        <div class="dh">นำ {{ confirmRemove.name }} ออกจากบ้าน?</div>
        <p class="muted">จะดูข้อมูลและสั่งงานบ้านนี้ไม่ได้อีก (เพิ่มกลับได้ภายหลัง)</p>
        <div class="d-flex justify-end ga-2"><v-btn variant="text" @click="confirmRemove = null">ยกเลิก</v-btn><v-btn color="error" @click="remove">นำออก</v-btn></div>
      </div>
    </v-dialog>
  </div>
</template>

<style scoped>
.wrap { max-width: 760px; margin: 0 auto; }
.h { font-size: 24px; margin: 0; }
.list { padding: 6px; }
.mem { display: flex; align-items: center; gap: 12px; padding: 10px; min-height: 64px; }
.mem + .mem { border-top: 1px solid var(--glass-border); }
.mem, .glass-strong > * { position: relative; z-index: 1; }
.av { width: 44px; height: 44px; flex: none; border-radius: 50%; display: grid; place-items: center; font-weight: 700; background: var(--grad); color: #fff; }
.grow { flex: 1; min-width: 0; }
.nm { font-weight: 600; }
.me { font-size: 11px; padding: 1px 6px; border-radius: 6px; background: rgba(141, 216, 232, 0.2); color: var(--info-text); }
.warn { color: var(--warn-text); }
.sel { background: var(--field); color: var(--text); border: 1px solid var(--field-border); border-radius: 10px; padding: 6px 8px; font: inherit; font-size: 13px; }
.dh { font-size: 18px; font-weight: 700; margin-bottom: 12px; }
.err { color: var(--bad-text); margin: 4px 0; }
</style>
