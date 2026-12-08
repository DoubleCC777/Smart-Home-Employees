<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useDisplay } from 'vuetify';
import gsap from 'gsap';
import { NAV } from './nav';
import { sidebarOpen as open } from './sidebarState';
import { useAuthStore } from '@/stores/auth';
import { useNotificationsStore } from '@/stores/notifications';

const auth = useAuthStore();
const notes = useNotificationsStore();
const list = ref<HTMLElement>();
// จอกลาง (960–1279px): เมนูขยายแบบลอยทับ — เปลี่ยนหน้าแล้วหุบเอง
const { lgAndUp } = useDisplay();
const route = useRoute();
watch(() => route.fullPath, () => { if (!lgAndUp.value) open.value = false; });

onMounted(() => {
  if (!list.value) return;
  gsap.from(list.value.querySelectorAll('.item'), { x: -24, opacity: 0, duration: 0.45, stagger: 0.04, ease: 'power3.out' });
});
</script>

<template>
  <transition name="fade"><div v-if="open && !lgAndUp" class="scrim" aria-hidden="true" @click="open = false" /></transition>
  <aside class="sidebar glass" :class="{ open }">
    <button class="toggle" :aria-label="open ? 'ย่อเมนู' : 'ขยายเมนู'" @click="open = !open">
      <v-icon>{{ open ? 'mdi-menu-open' : 'mdi-menu' }}</v-icon>
    </button>
    <nav ref="list" class="items">
      <router-link v-for="n in NAV" :key="n.name" :to="n.to" class="item" active-class="" exact-active-class="active" :title="n.label">
        <span class="ic">
          <v-icon size="22">{{ n.icon }}</v-icon>
          <span v-if="n.name === 'notifications' && notes.unread" class="badge">{{ notes.unread > 9 ? '9+' : notes.unread }}</span>
        </span>
        <span class="label">{{ n.label }}</span>
      </router-link>
    </nav>
    <button class="item logout" title="ออกจากระบบ" @click="auth.logout(); $router.replace('/login')">
      <span class="ic"><v-icon size="22">mdi-logout</v-icon></span>
      <span class="label">ออกจากระบบ</span>
    </button>
  </aside>
</template>

<style scoped>
.sidebar {
  position: fixed; left: 16px; top: 16px; bottom: 16px; z-index: 20; width: 76px; padding: 12px 10px;
  display: flex; flex-direction: column; gap: 6px; transition: width 0.35s cubic-bezier(0.2, 0.8, 0.2, 1);
  overflow: hidden;
}
.sidebar.open { width: 232px; }
.toggle { height: 44px; border-radius: 14px; color: var(--text); display: grid; place-items: center; width: 56px; background: transparent; border: 0; cursor: pointer; }
.items { display: flex; flex-direction: column; gap: 4px; flex: 1; margin-top: 6px; overflow-y: auto; overflow-x: hidden; scrollbar-width: none; min-height: 0; }
.items::-webkit-scrollbar { display: none; }
.scrim { position: fixed; inset: 0; z-index: 19; background: rgba(20, 8, 2, 0.35); backdrop-filter: blur(3px); }
.fade-enter-active, .fade-leave-active { transition: opacity 0.25s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
.item {
  display: flex; align-items: center; gap: 12px; height: 50px; flex: none; padding: 0 16px; border-radius: 16px; color: rgba(var(--text-rgb), 0.72);
  text-decoration: none; white-space: nowrap; position: relative; transition: background 0.2s, color 0.2s; background: transparent; border: 0; cursor: pointer; font: inherit;
}
.item:hover { background: rgba(var(--text-rgb), 0.08); color: var(--text); }
.item.active { background: var(--grad); color: #fff; box-shadow: inset 0 1px 0 rgba(255,255,255,.35), 0 10px 24px -10px rgba(216, 67, 31, 0.85); }
.item.active .label { font-weight: 700; }
.ic { position: relative; display: grid; place-items: center; min-width: 24px; }
.label { opacity: 0; transform: translateX(-8px); transition: opacity 0.25s, transform 0.25s; font-size: 15px; }
.open .label { opacity: 1; transform: none; }
.badge { position: absolute; top: -6px; right: -10px; min-width: 18px; height: 18px; padding: 0 4px; border-radius: 9px; background: #ff7a8a; color: var(--text); font-size: 11px; display: grid; place-items: center; font-weight: 700; }
.logout { margin-top: 4px; flex: none; color: rgba(var(--text-rgb), 0.55); }
/* จอเตี้ย (แล็ปท็อปเล็ก/แนวนอน): ลดความสูงปุ่ม */
@media (max-height: 820px) { .item { height: 42px; } .items { gap: 2px; } .toggle { height: 38px; } }
@media (max-height: 640px) { .item { height: 36px; } }
</style>
