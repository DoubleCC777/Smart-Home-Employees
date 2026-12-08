<script setup lang="ts">
import { onMounted } from 'vue';
import { useNotificationsStore } from '@/stores/notifications';
import { useHouseStore } from '@/stores/house';
import { timeAgo } from '@/utils/format';

const notes = useNotificationsStore();
const house = useHouseStore();
onMounted(() => { if (house.currentId) notes.load(house.currentId).catch(() => {}); });
const sevIcon: Record<string, string> = { critical: 'mdi-alert-octagon-outline', warning: 'mdi-alert-outline', info: 'mdi-information-outline' };
</script>

<template>
  <div class="wrap">
    <h1 class="h">แจ้งเตือน</h1>
    <div v-if="notes.loading && !notes.items.length" class="text-center py-10"><v-progress-circular indeterminate color="secondary" /></div>
    <div v-else-if="!notes.items.length" class="glass empty">
      <v-icon size="40" color="secondary">mdi-bell-check-outline</v-icon>
      <div class="mt-2">ยังไม่มีแจ้งเตือน</div>
    </div>
    <div v-for="n in notes.items" :key="n._id" class="item glass" :class="[n.severity, { unread: !n.readAt }]">
      <v-icon :color="n.severity === 'critical' ? 'error' : n.severity === 'warning' ? 'warning' : 'accent'">{{ sevIcon[n.severity] || sevIcon.info }}</v-icon>
      <div class="grow">
        <div class="t">{{ n.title }}</div>
        <div class="muted b">{{ n.body }}</div>
      </div>
      <div class="muted when">{{ timeAgo(n.at) }}</div>
    </div>
  </div>
</template>

<style scoped>
.wrap { max-width: 760px; margin: 0 auto; display: flex; flex-direction: column; gap: 10px; }
.h { font-size: 24px; margin: 0 0 6px; }
.empty { padding: 40px; text-align: center; }
.item { display: flex; gap: 12px; align-items: flex-start; padding: 14px 16px; border-radius: 20px !important; }
.item.unread { border-color: rgba(141, 216, 232, 0.55); }
.grow { flex: 1; min-width: 0; }
.t { font-weight: 600; }
.b { font-size: 14px; }
.when { font-size: 12px; white-space: nowrap; }
</style>
