<script setup>
import { ref, inject, computed, onMounted } from 'vue';
import { get, put, post } from '../../api.js';
import { eventStyle, CHANNEL, SEVERITY } from '../../lib/format.js';
import { toast } from '../../lib/toast.js';

const { id } = inject('house');
const p = ref(null); const ch = ref(null); const saving = ref(false); const quiet = ref(false);
const CAT = { security: 'ความปลอดภัย (กล้อง)', presence: 'เข้า-ออกบ้าน', energy: 'พลังงาน', system: 'ระบบ' };
const groups = computed(() => Object.entries(CAT).map(([k, l]) => ({ k, l, items: (p.value?.types || []).filter((t) => t.category === k) })));
const isOn = (t) => !p.value.event_types.includes(t);
const toggle = (t) => { p.value.event_types = isOn(t) ? [...p.value.event_types, t] : p.value.event_types.filter((x) => x !== t); };
async function load() {
  [p.value, ch.value] = await Promise.all([get(`/houses/${id}/notification-prefs`), get('/me/channels')]);
  quiet.value = !!p.value.quiet_from;
  p.value.quiet_from = p.value.quiet_from?.slice(0, 5) || '22:00'; p.value.quiet_to = p.value.quiet_to?.slice(0, 5) || '07:00';
}
async function save() {
  saving.value = true;
  try { await put(`/houses/${id}/notification-prefs`, { ...p.value, quiet_from: quiet.value ? p.value.quiet_from : null, quiet_to: quiet.value ? p.value.quiet_to : null }); toast.ok('บันทึกการตั้งค่าแจ้งเตือนแล้ว'); }
  catch (e) { toast.err(e); } finally { saving.value = false; }
}
async function test() { const r = await post('/me/notifications/test'); toast.ok(r.deliveries.map((d) => `${CHANNEL[d.channel][0]}: ${d.ok ? 'ส่งแล้ว' : d.error}`).join(' · ') || 'ส่งเข้ากล่องแจ้งเตือนแล้ว'); }
onMounted(load);
</script>

<template>
  <v-row v-if="p && ch">
    <v-col cols="12" lg="7">
      <v-card class="pa-5">
        <div class="section-title"><v-icon icon="mdi-bell-ring" color="primary" />แจ้งเตือนเรื่องอะไรบ้าง</div>
        <div v-for="g in groups" :key="g.k" class="mb-3">
          <div class="text-caption mb-1" style="opacity:.6">{{ g.l }}</div>
          <div v-for="t in g.items" :key="t.type" class="d-flex align-center ga-3 py-1">
            <v-icon :icon="eventStyle(t.type).icon" :color="eventStyle(t.type).color" />
            <div class="mr-auto"><div class="text-body-2">{{ t.label }}</div>
              <div v-if="t.awayOnly && p.away_only" class="text-caption" style="opacity:.55">แจ้งเฉพาะโหมด "ไม่อยู่บ้าน"</div></div>
            <v-chip v-if="t.severity !== 'info'" size="x-small" :color="SEVERITY[t.severity][1]" variant="tonal">{{ SEVERITY[t.severity][0] }}</v-chip>
            <v-switch :model-value="isOn(t.type)" color="primary" hide-details density="compact" inset @update:model-value="toggle(t.type)" />
          </div>
        </div>
        <v-divider class="my-3" />
        <v-switch v-model="p.away_only" color="primary" hide-details label="แจ้งคน/รถ/สัตว์ เฉพาะตอนไม่มีใครอยู่บ้าน" />
        <div class="text-caption" style="opacity:.6">ลดการแจ้งเตือนรบกวนตอนคุณอยู่บ้าน — "คนยืนหน้าบ้านนาน" และ "พัสดุ" ยังแจ้งเสมอ</div>
      </v-card>
    </v-col>
    <v-col cols="12" lg="5">
      <v-card class="pa-5 mb-4">
        <div class="section-title"><v-icon icon="mdi-send" color="info" />ช่องทาง</div>
        <div class="d-flex align-center py-1"><v-icon :icon="CHANNEL.inapp[1]" class="mr-3" /><div class="mr-auto">ในแอป (กระดิ่ง)</div><v-switch v-model="p.channels.inapp" color="primary" hide-details density="compact" inset /></div>
        <div class="d-flex align-center py-1"><v-icon :icon="CHANNEL.push[1]" class="mr-3" /><div class="mr-auto">Push<div class="text-caption" style="opacity:.6">{{ ch.push.devices.length ? `${ch.push.devices.length} อุปกรณ์` : 'ยังไม่ได้เปิดบนอุปกรณ์ใด' }}</div></div><v-switch v-model="p.channels.push" color="primary" hide-details density="compact" inset /></div>
        <div class="d-flex align-center py-1"><v-icon :icon="CHANNEL.line[1]" class="mr-3" /><div class="mr-auto">LINE<div class="text-caption" style="opacity:.6">{{ ch.line.linked ? `เชื่อมแล้ว${ch.line.displayName ? ` · ${ch.line.displayName}` : ''}` : 'ยังไม่ได้เชื่อมบัญชี' }}</div></div><v-switch v-model="p.channels.line" color="primary" hide-details density="compact" inset /></div>
        <v-btn v-if="!ch.line.linked || !ch.push.devices.length" class="mt-2" variant="text" to="/account" prepend-icon="mdi-link-variant">เชื่อม LINE / เปิด Push</v-btn>
      </v-card>
      <v-card class="pa-5 mb-4">
        <div class="section-title"><v-icon icon="mdi-weather-night" color="secondary" />ช่วงเวลาห้ามรบกวน</div>
        <v-switch v-model="quiet" color="primary" hide-details label="เปิดช่วงห้ามรบกวน" />
        <v-row dense class="mt-1"><v-col cols="6"><v-text-field v-model="p.quiet_from" type="time" label="ตั้งแต่" :disabled="!quiet" /></v-col><v-col cols="6"><v-text-field v-model="p.quiet_to" type="time" label="ถึง" :disabled="!quiet" /></v-col></v-row>
        <div class="text-caption mt-2" style="opacity:.6">ช่วงนี้จะเก็บไว้ในกล่องแจ้งเตือนอย่างเดียว ยกเว้นเหตุการณ์ด่วน (คนยืนหน้าบ้านนาน)</div>
      </v-card>
      <div class="d-flex ga-2"><v-btn color="primary" variant="elevated" :loading="saving" class="flex-grow-1" @click="save">บันทึก</v-btn><v-btn variant="tonal" prepend-icon="mdi-bell-check" @click="test">ทดสอบ</v-btn></div>
    </v-col>
  </v-row>
</template>
