<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useHouseStore } from '@/stores/house';
import { useDevicesStore } from '@/stores/devices';
import { api } from '@/services/features.service';
import { mediaUrl } from '@/services/api';
import { timeAgo } from '@/utils/format';
import ModeSwitch from '@/components/common/ModeSwitch.vue';
import type { SecurityEvent } from '@/types';

// ความปลอดภัย: กล้อง (ภาพล่าสุด สถานะ) · เหตุการณ์จากกล้อง/ระบบ (กรอง รับทราบ ดูภาพ) · โหมดบ้าน
// ไม่แสดง URL สตรีม/รหัสกล้อง — ภาพมาจากลิงก์ที่หลังบ้านเซ็นให้และหมดอายุเร็ว
const house = useHouseStore();
const devices = useDevicesStore();
const cams = computed(() => house.dashboard?.cameras || []);
const tab = ref<'events' | 'cameras'>('events');
const cat = ref<string>('all');
const unacked = ref(false);
const items = ref<SecurityEvent[]>([]);
const next = ref<string | null>(null);
const loading = ref(false);
const error = ref('');
const viewing = ref<SecurityEvent | null>(null);
const CATS = [['all', 'ทั้งหมด'], ['security', 'กล้อง/ความปลอดภัย'], ['presence', 'เข้า-ออกบ้าน'], ['energy', 'พลังงาน'], ['system', 'ระบบ']];
const sevIcon: Record<string, string> = { critical: 'mdi-alert-octagon', warning: 'mdi-alert', info: 'mdi-information' };

async function load(more = false) {
  if (!house.currentId) return;
  loading.value = true; error.value = '';
  try {
    const r = await api.events(house.currentId, { category: cat.value === 'all' ? undefined : cat.value, unacked: unacked.value, before: more ? next.value || undefined : undefined, limit: 30 });
    items.value = more ? [...items.value, ...r.items] : r.items;
    next.value = r.next;
  } catch (e) { error.value = (e as Error).message; } finally { loading.value = false; }
}
async function ack(e: SecurityEvent) {
  try { await api.ack(house.currentId, e._id); e.ackAt = new Date().toISOString(); } catch (er) { error.value = (er as Error).message; }
}
async function ackAll() {
  try { await api.ackAll(house.currentId); items.value.forEach((e) => { e.ackAt = e.ackAt || new Date().toISOString(); }); } catch (er) { error.value = (er as Error).message; }
}
watch([cat, unacked, () => house.currentId], () => load());
// เหตุการณ์ใหม่แบบเรียลไทม์
watch(() => devices.lastEvent, (e) => { if (e && e.houseId === house.currentId && !items.value.some((x) => x._id === e._id)) items.value = [e, ...items.value]; });
onMounted(() => load());
const detail = (e: SecurityEvent) => {
  const d = e.data || {};
  return [d.member, d.device, d.action, d.reason, e.camera].filter(Boolean).join(' · ');
};
</script>

<template>
  <div class="wrap">
    <h1 class="h">ความปลอดภัย</h1>
    <div class="glass pa-4 mb-3">
      <div class="st">โหมดบ้าน</div>
      <ModeSwitch />
    </div>

    <v-tabs v-model="tab" color="accent" class="mb-2" grow>
      <v-tab value="events"><v-icon start>mdi-timeline-alert-outline</v-icon>เหตุการณ์</v-tab>
      <v-tab value="cameras"><v-icon start>mdi-cctv</v-icon>กล้อง {{ cams.length }}</v-tab>
    </v-tabs>

    <template v-if="tab === 'events'">
      <div class="filters">
        <v-chip-group v-model="cat" mandatory selected-class="chip-on">
          <v-chip v-for="[k, l] in CATS" :key="k" :value="k" variant="tonal">{{ l }}</v-chip>
        </v-chip-group>
        <div class="d-flex align-center ga-2">
          <v-switch v-model="unacked" label="ยังไม่รับทราบ" color="primary" hide-details density="compact" inset />
          <v-btn variant="text" size="small" color="secondary" @click="ackAll">รับทราบทั้งหมด</v-btn>
        </div>
      </div>
      <div v-if="error" class="err">{{ error }}</div>
      <div class="glass list">
        <div v-if="!items.length && !loading" class="empty muted"><v-icon size="40">mdi-shield-check-outline</v-icon><div>ไม่มีเหตุการณ์</div></div>
        <div v-for="e in items" :key="e._id" class="ev" :class="[e.severity, { acked: !!e.ackAt }]">
          <button v-if="e.snapshotUrl" class="thumb" :aria-label="`ดูภาพ ${e.label}`" @click="viewing = e"><img :src="mediaUrl(e.snapshotUrl)" alt="" loading="lazy" /></button>
          <span v-else class="sev"><v-icon>{{ sevIcon[e.severity] || 'mdi-information' }}</v-icon></span>
          <div class="grow">
            <div class="t">{{ e.label || e.type }}</div>
            <div class="muted text-body-2">{{ detail(e) }}</div>
            <div class="muted text-caption">{{ timeAgo(e.at) }} · {{ new Date(e.at).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) }}</div>
          </div>
          <v-btn v-if="!e.ackAt" size="small" variant="tonal" color="accent" @click="ack(e)">รับทราบ</v-btn>
          <v-icon v-else size="18" class="muted" title="รับทราบแล้ว">mdi-check-all</v-icon>
        </div>
        <div v-if="loading" class="text-center py-4"><v-progress-circular indeterminate color="secondary" /></div>
        <v-btn v-else-if="next" block variant="text" @click="load(true)">ดูเพิ่ม</v-btn>
      </div>
    </template>

    <template v-else>
      <div v-if="!cams.length" class="glass empty muted"><v-icon size="40">mdi-cctv-off</v-icon><div>ยังไม่มีกล้องในบ้านนี้</div></div>
      <div class="cams">
        <div v-for="c in cams" :key="c.id" class="cam glass">
          <div class="snap">
            <img v-if="c.snapshot" :src="mediaUrl(c.snapshot.url)" :alt="`ภาพล่าสุด ${c.location || c.name}`" />
            <div v-else class="muted no"><v-icon>mdi-image-off-outline</v-icon> ยังไม่มีภาพล่าสุด</div>
            <span class="badge" :class="c.status">{{ c.status === 'online' ? 'ออนไลน์' : 'ออฟไลน์' }}</span>
          </div>
          <div class="pa-3">
            <div class="font-weight-bold">{{ c.location || c.name }}</div>
            <div class="muted text-body-2">{{ c.snapshot ? `ภาพล่าสุด ${timeAgo(c.snapshot.at)}` : `ติดต่อล่าสุด ${timeAgo(c.last_seen)}` }}</div>
          </div>
        </div>
      </div>
      <div class="muted text-caption mt-2">ภาพสดจากกล้องดูได้ในแอปของกล้อง/ระบบหลัก · หน้านี้แสดงภาพล่าสุดที่หลังบ้านเก็บไว้</div>
    </template>

    <v-dialog :model-value="!!viewing" max-width="720" @update:model-value="viewing = null">
      <div v-if="viewing" class="glass glass-strong pa-3">
        <img :src="mediaUrl(viewing.snapshotUrl)" class="big" :alt="viewing.label" />
        <div class="d-flex align-center justify-space-between mt-2">
          <div><b>{{ viewing.label }}</b> <span class="muted">· {{ timeAgo(viewing.at) }}</span></div>
          <v-btn variant="text" @click="viewing = null">ปิด</v-btn>
        </div>
      </div>
    </v-dialog>
  </div>
</template>

<style scoped>
.wrap { max-width: 980px; margin: 0 auto; }
.h { font-size: 24px; margin: 0 0 10px; }
.st { font-weight: 700; color: var(--secondary); margin-bottom: 8px; }
.filters { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px; }
.list { padding: 6px; }
.ev { display: flex; align-items: center; gap: 12px; padding: 10px; border-radius: 14px; }
.ev + .ev { border-top: 1px solid rgba(var(--brand2-rgb), 0.12); }
.ev.acked { opacity: 0.62; }
.sev { width: 52px; height: 52px; flex: none; border-radius: 14px; display: grid; place-items: center; background: rgba(141, 216, 232, 0.14); color: var(--info-text); }
.ev.warning .sev { background: rgba(255, 179, 107, 0.16); color: var(--warn-text); }
.ev.critical .sev { background: rgba(255, 122, 138, 0.18); color: var(--bad-text); }
.thumb { width: 72px; height: 52px; flex: none; border-radius: 12px; overflow: hidden; padding: 0; border: 0; cursor: pointer; background: #0c0c0e; }
.thumb img, .big { width: 100%; height: 100%; object-fit: cover; display: block; }
.big { border-radius: 14px; max-height: 70vh; object-fit: contain; }
.grow { flex: 1; min-width: 0; }
.t { font-weight: 600; }
.empty { padding: 36px; text-align: center; }
.err { color: var(--bad-text); padding: 6px 2px; }
.cams { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
.cam { overflow: hidden; padding: 0; }
.snap { position: relative; aspect-ratio: 16 / 10; background: #0c0c0e; display: grid; place-items: center; }
.snap img { width: 100%; height: 100%; object-fit: cover; }
.no { display: flex; gap: 6px; align-items: center; }
.badge { position: absolute; top: 8px; left: 8px; font-size: 12px; padding: 2px 10px; border-radius: 999px; background: rgba(127, 224, 176, 0.9); color: #10261b; font-weight: 600; }
.badge.offline { background: rgba(255, 122, 138, 0.9); color: #2b0d12; }
:deep(.chip-on) { background: linear-gradient(135deg, var(--brand-2), var(--brand)) !important; color: #141416 !important; }
</style>
