<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { MOBILE_MAIN, NAV } from './nav';
import { useNotificationsStore } from '@/stores/notifications';

const route = useRoute();
const notes = useNotificationsStore();
const more = ref(false);
const main = computed(() => NAV.filter((n) => MOBILE_MAIN.includes(n.name)));
const rest = computed(() => NAV.filter((n) => !MOBILE_MAIN.includes(n.name)));
const moreActive = computed(() => rest.value.some((n) => n.name === route.name));
</script>

<template>
  <nav class="bottom glass glass-strong" aria-label="เมนูหลัก">
    <router-link v-for="n in main" :key="n.name" :to="n.to" class="tab" exact-active-class="active">
      <v-icon size="24">{{ n.icon }}</v-icon>
      <span>{{ n.label }}</span>
    </router-link>
    <button class="tab" :class="{ active: moreActive }" @click="more = true">
      <span class="ic"><v-icon size="24">mdi-dots-grid</v-icon><span v-if="notes.unread" class="badge" /></span>
      <span>เพิ่มเติม</span>
    </button>
  </nav>
  <v-bottom-sheet v-model="more">
    <div class="sheet glass glass-strong">
      <div class="grab" />
      <div class="grid">
        <router-link v-for="n in rest" :key="n.name" :to="n.to" class="cell" @click="more = false">
          <span class="cell-ic"><v-icon size="26">{{ n.icon }}</v-icon></span>
          <span>{{ n.label }}</span>
          <span v-if="n.name === 'notifications' && notes.unread" class="count">{{ notes.unread }}</span>
        </router-link>
      </div>
    </div>
  </v-bottom-sheet>
</template>

<style scoped>
.bottom {
  position: fixed; left: 10px; right: 10px; bottom: calc(10px + var(--safe-bottom)); z-index: 30; height: 68px;
  display: grid; grid-template-columns: repeat(5, 1fr); padding: 6px; border-radius: 24px;
}
.tab { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; font-size: 11px; color: rgba(var(--text-rgb), 0.65); text-decoration: none; border-radius: 18px; background: transparent; border: 0; font-family: inherit; cursor: pointer; }
.tab.active { color: #141416; background: linear-gradient(135deg, var(--brand-2), var(--brand)); font-weight: 700; }
.ic { position: relative; }
.badge { position: absolute; top: -2px; right: -4px; width: 9px; height: 9px; border-radius: 50%; background: #ff7a8a; }
.sheet { padding: 10px 16px calc(24px + var(--safe-bottom)); border-radius: 26px 26px 0 0; }
.grab { width: 44px; height: 5px; border-radius: 3px; background: rgba(var(--text-rgb), 0.3); margin: 2px auto 14px; }
.grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
.cell { position: relative; display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 12px 4px; border-radius: 18px; color: var(--text); text-decoration: none; font-size: 13px; background: rgba(var(--brand-rgb), 0.16); }
.cell-ic { width: 46px; height: 46px; border-radius: 14px; display: grid; place-items: center; background: rgba(var(--brand-rgb), 0.35); }
.count { position: absolute; top: 6px; right: 10px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: #ff7a8a; font-size: 11px; display: grid; place-items: center; }
</style>
