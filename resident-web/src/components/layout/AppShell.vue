<script setup lang="ts">
import { computed, watch } from 'vue';
import { useDisplay } from 'vuetify';
import AppSidebar from './AppSidebar.vue';
import BottomNav from './BottomNav.vue';
import { sidebarOpen } from './sidebarState';
import AppHeader from './AppHeader.vue';
import { useAuthStore } from '@/stores/auth';
import { useHouseStore } from '@/stores/house';
import { useNotificationsStore } from '@/stores/notifications';
import { useDevicesStore } from '@/stores/devices';

// โครงหน้าจอ: จอใหญ่ = เมนูซ้าย · มือถือ = เมนูล่าง
const { mdAndUp, lgAndUp } = useDisplay();
const auth = useAuthStore();
const house = useHouseStore();
const notes = useNotificationsStore();
const devices = useDevicesStore();

// ผลการสั่งงาน (สำเร็จ / ไม่สำเร็จ / อุปกรณ์ไม่ตอบ) แสดงเป็นแถบด้านล่าง
const toastOpen = computed({ get: () => !!devices.toast, set: (v) => { if (!v) devices.toast = null; } });
// เปลี่ยนบ้าน → ฟังข้อมูลเรียลไทม์ของบ้านใหม่
watch(() => house.currentId, (id) => { if (id && auth.loggedIn) devices.wire(); });

// โหลดข้อมูลบ้านหลังปลดล็อก PIN แล้วเท่านั้น
watch(() => auth.loggedIn && !auth.locked, async (ready) => {
  if (!ready) return;
  try {
    await house.loadHouses();
    if (house.currentId) await Promise.all([house.loadDashboard(), notes.load(house.currentId).catch(() => {})]);
    devices.wire();
  } catch (e) {
    house.error = (e as Error).message;
  }
}, { immediate: true });
</script>

<template>
  <div class="shell" :class="{ desktop: mdAndUp, wide: mdAndUp && lgAndUp && sidebarOpen }">
    <AppSidebar v-if="mdAndUp" />
    <main class="main">
      <AppHeader class="mb-4" />
      <div v-if="auth.loggedIn && !auth.locked && !house.houses.length && !house.loading && house.error" class="glass pa-6 text-center">
        <v-icon size="40" color="warning">mdi-alert-circle-outline</v-icon>
        <div class="mt-2">{{ house.error }}</div>
      </div>
      <slot />
    </main>
    <BottomNav v-if="!mdAndUp" />
    <v-snackbar v-model="toastOpen" :color="devices.toast?.color" :timeout="3500" location="top" rounded="pill">
      {{ devices.toast?.text }}
    </v-snackbar>
  </div>
</template>

<style scoped>
.shell { position: relative; z-index: 1; min-height: 100dvh; }
.main { padding: 16px 14px calc(96px + var(--safe-bottom)); max-width: 1680px; margin: 0 auto; }
.desktop .main { padding: 18px 24px 24px 116px; transition: padding 0.35s cubic-bezier(0.2, 0.8, 0.2, 1); }
/* จอกว้าง: เมนูขยายแล้วดันเนื้อหา ไม่ทับ */
.wide .main { padding-left: 272px; }
@media (max-width: 1100px) { .desktop .main { padding-right: 16px; } }
</style>
