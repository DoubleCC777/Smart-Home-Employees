<script setup>
import { ref, onMounted } from 'vue';
import { get, post } from '../api.js';
import { ago, dateTime, eventStyle, CHANNEL, SEVERITY } from '../lib/format.js';
import PageHead from '../components/PageHead.vue';
import Empty from '../components/Empty.vue';

const items = ref([]); const unread = ref(0); const onlyUnread = ref(false); const loading = ref(false); const more = ref(true);
async function load(reset = true) {
  loading.value = true;
  try {
    const before = reset ? undefined : items.value.at(-1)?.at;
    const r = await get('/me/inbox', { unread: onlyUnread.value || undefined, before, limit: 30 });
    items.value = reset ? r.items : [...items.value, ...r.items]; unread.value = r.unread; more.value = r.items.length === 30;
  } finally { loading.value = false; }
}
async function read(ids) { unread.value = (await post('/me/inbox/read', ids ? { ids } : {})).unread; items.value = items.value.map((n) => (!ids || ids.includes(n._id) ? { ...n, readAt: n.readAt || new Date() } : n)); }
onMounted(load);
</script>
<template>
  <PageHead title="กล่องแจ้งเตือน" :sub="`ยังไม่ได้อ่าน ${unread} รายการ · เก็บย้อนหลัง 60 วัน`">
    <v-switch v-model="onlyUnread" label="เฉพาะที่ยังไม่อ่าน" color="primary" hide-details density="compact" @update:model-value="load()" />
    <v-btn variant="tonal" prepend-icon="mdi-check-all" :disabled="!unread" @click="read()">อ่านทั้งหมด</v-btn>
  </PageHead>
  <v-card class="pa-2">
    <div v-for="n in items" :key="n._id" class="ev-row" :class="{ unacked: !n.readAt }" @click="!n.readAt && read([n._id])">
      <div class="ev-ico" :style="`background:${eventStyle(n.type).color}22;color:${eventStyle(n.type).color}`"><v-icon :icon="eventStyle(n.type).icon" /></div>
      <div class="mr-auto" style="min-width:0">
        <div :class="{ 'font-weight-bold': !n.readAt }">{{ n.title }}</div>
        <div class="text-body-2" style="opacity:.75">{{ n.body }}</div>
        <div class="d-flex flex-wrap ga-1 mt-1">
          <v-chip v-if="n.severity !== 'info'" size="x-small" :color="SEVERITY[n.severity]?.[1]" variant="tonal">{{ SEVERITY[n.severity]?.[0] }}</v-chip>
          <v-chip v-for="d in n.deliveries" :key="d.channel" size="x-small" :color="d.ok ? 'success' : 'error'" variant="tonal" :prepend-icon="CHANNEL[d.channel]?.[1]" :title="d.error || ''">{{ CHANNEL[d.channel]?.[0] }} {{ d.ok ? 'ส่งแล้ว' : 'ไม่สำเร็จ' }}</v-chip>
        </div>
      </div>
      <div class="text-right text-caption" style="opacity:.6;white-space:nowrap" :title="dateTime(n.at)">{{ ago(n.at) }}</div>
      <v-btn v-if="n.houseId" icon="mdi-chevron-right" variant="text" density="comfortable" :to="`/house/${n.houseId}/events`" @click.stop />
    </div>
    <Empty v-if="!loading && !items.length" icon="mdi-bell-check-outline" title="ไม่มีการแจ้งเตือน" />
    <div v-if="more && items.length" class="text-center pa-3"><v-btn variant="tonal" :loading="loading" @click="load(false)">โหลดเพิ่ม</v-btn></div>
  </v-card>
</template>
