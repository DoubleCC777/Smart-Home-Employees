<script setup lang="ts">
import { computed, ref } from 'vue';
import { useDisplay, useTheme } from 'vuetify';
import { useThemeStore } from '@/stores/theme';
import { useAuthStore } from '@/stores/auth';
import { useHouseStore } from '@/stores/house';
import { useNotificationsStore } from '@/stores/notifications';
import { thaiDate, thaiTime, useClock } from '@/composables/useClock';
import { useWeather } from '@/composables/useWeather';
import { initialOf } from '@/utils/format';

const auth = useAuthStore();
const house = useHouseStore();
const notes = useNotificationsStore();
const { mdAndUp } = useDisplay();
const themeStore = useThemeStore();
const vTheme = useTheme();
const toggleTheme = () => themeStore.toggle(vTheme as unknown as { global: { name: { value: string } } });
const now = useClock();
const coords = computed(() => (house.dashboard ? { lat: house.dashboard.house.lat, lng: house.dashboard.house.lng } : null));
const weather = useWeather(coords);
const addDialog = ref(false);
const canAdd = computed(() => house.current?.role === 'owner');
const greet = computed(() => {
  const h = now.value.getHours();
  return h < 12 ? 'อรุณสวัสดิ์' : h < 17 ? 'สวัสดีตอนบ่าย' : 'สวัสดีตอนเย็น';
});
</script>

<template>
  <header class="header">
    <div class="who">
      <router-link to="/profile" class="avatar" aria-label="โปรไฟล์">{{ initialOf(auth.user?.name || '') }}</router-link>
      <div class="min-w-0">
        <div class="muted sub">{{ greet }} · {{ thaiDate(now) }} {{ thaiTime(now) }}<template v-if="weather && !mdAndUp"> · <v-icon size="14">{{ weather.icon }}</v-icon> {{ weather.temp }}°</template></div>
        <div class="hello">คุณ{{ auth.firstName }} <span class="wave">👋</span></div>
      </div>
    </div>

    <div class="tools">
      <v-menu v-if="house.houses.length > 1" location="bottom end">
        <template #activator="{ props }">
          <button v-bind="props" class="chip glass">
            <v-icon size="18">mdi-home-city-outline</v-icon>
            <span>{{ house.current?.unit_no }}</span>
            <v-icon size="16">mdi-chevron-down</v-icon>
          </button>
        </template>
        <v-list class="glass glass-strong" rounded="xl">
          <v-list-item v-for="h in house.houses" :key="h.id" :active="h.id === house.currentId" @click="house.select(h.id); house.loadDashboard()">
            <v-list-item-title>บ้าน {{ h.unit_no }}</v-list-item-title>
            <v-list-item-subtitle>{{ h.project }}</v-list-item-subtitle>
          </v-list-item>
        </v-list>
      </v-menu>
      <div v-if="weather && mdAndUp" class="chip glass" :title="weather.label">
        <v-icon size="20" color="warning">{{ weather.icon }}</v-icon>
        <span class="temp">{{ weather.temp }}°C</span>
        <span class="muted d-none d-lg-inline">{{ weather.label }}</span>
      </div>
      <button class="round glass d-none d-sm-grid" :aria-label="themeStore.light ? 'เปลี่ยนเป็นธีมมืด' : 'เปลี่ยนเป็นธีมสว่าง'" :title="themeStore.light ? 'ธีมมืด' : 'ธีมสว่าง'" @click="toggleTheme">
        <v-icon>{{ themeStore.light ? 'mdi-weather-night' : 'mdi-white-balance-sunny' }}</v-icon>
      </button>
      <router-link to="/notifications" class="round glass" aria-label="แจ้งเตือน">
        <v-icon>mdi-bell-outline</v-icon>
        <span v-if="notes.unread" class="badge">{{ notes.unread > 9 ? '9+' : notes.unread }}</span>
      </router-link>
      <v-btn v-if="canAdd" color="secondary" class="add d-none d-sm-flex" :icon="!mdAndUp" :prepend-icon="mdAndUp ? 'mdi-plus' : undefined" @click="addDialog = true">
        <v-icon v-if="!mdAndUp">mdi-plus</v-icon>
        <span v-else>เพิ่มอุปกรณ์</span>
      </v-btn>
    </div>

    <v-dialog v-model="addDialog" max-width="440">
      <div class="glass glass-strong pa-6">
        <div class="d-flex align-center ga-3 mb-3">
          <div class="dlg-ic"><v-icon>mdi-plus-network-outline</v-icon></div>
          <div class="text-h6">เพิ่มอุปกรณ์</div>
        </div>
        <p class="muted mb-3">การเชื่อมอุปกรณ์จริง (ไฟ แอร์ ม่าน ปลั๊ก ผ่าน Tuya / Home Assistant) จะเปิดในส่วนที่ 2 ของระบบ</p>
        <p class="muted text-body-2">ตอนนี้กล้องที่ติดตั้งโดยนิติบุคคลจะขึ้นในบ้าน 3D ให้อัตโนมัติ</p>
        <v-btn block color="primary" class="mt-4" @click="addDialog = false">เข้าใจแล้ว</v-btn>
      </div>
    </v-dialog>
  </header>
</template>

<style scoped>
.header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.who { display: flex; align-items: center; gap: 12px; min-width: 0; }
.avatar {
  width: 48px; height: 48px; flex: none; border-radius: 50%; display: grid; place-items: center; font-weight: 700; font-size: 20px; color: var(--text); text-decoration: none;
  background: linear-gradient(135deg, var(--brand-2), var(--brand)); box-shadow: 0 0 0 3px rgba(var(--brand2-rgb), 0.25), 0 8px 24px -8px rgba(var(--brand-rgb), 0.9);
}
.hello { font-size: 20px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sub { font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.wave { display: inline-block; animation: float 3s ease-in-out infinite; }
.min-w-0 { min-width: 0; }
.tools { display: flex; align-items: center; gap: 10px; flex: none; }
.chip { display: flex; align-items: center; gap: 6px; height: 46px; padding: 0 14px; border-radius: 999px !important; color: var(--text); font: inherit; cursor: pointer; white-space: nowrap; }
.temp { font-weight: 700; }
.round { cursor: pointer; font: inherit; position: relative; width: 46px; height: 46px; border-radius: 50% !important; display: grid; place-items: center; color: var(--text); text-decoration: none; }
.badge { position: absolute; top: 4px; right: 4px; min-width: 18px; height: 18px; padding: 0 4px; border-radius: 9px; background: #ff7a8a; font-size: 11px; font-weight: 700; display: grid; place-items: center; }
.add { height: 46px !important; color: #17152e !important; font-weight: 700; }
.dlg-ic { width: 44px; height: 44px; border-radius: 14px; display: grid; place-items: center; background: rgba(var(--brand-rgb), 0.4); }
@media (max-width: 599px) { .hello { font-size: 18px; } .sub { font-size: 12px; } .avatar { width: 42px; height: 42px; font-size: 18px; } .round, .chip { height: 42px; } .round { width: 42px; } }
</style>
