<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import gsap from 'gsap';
import { NAV } from './nav';
import { useAuthStore } from '@/stores/auth';
import { useNotificationsStore } from '@/stores/notifications';

const auth = useAuthStore();
const notes = useNotificationsStore();
const open = ref(localStorage.getItem('rh_sidebar') === '1');
const list = ref<HTMLElement>();
watch(open, (v) => localStorage.setItem('rh_sidebar', v ? '1' : '0'));

onMounted(() => {
  if (!list.value) return;
  gsap.from(list.value.querySelectorAll('.item'), { x: -24, opacity: 0, duration: 0.45, stagger: 0.04, ease: 'power3.out' });
});
</script>

<template>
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
.items { display: flex; flex-direction: column; gap: 6px; flex: 1; margin-top: 6px; }
.item {
  display: flex; align-items: center; gap: 12px; height: 52px; padding: 0 16px; border-radius: 16px; color: rgba(var(--text-rgb), 0.72);
  text-decoration: none; white-space: nowrap; position: relative; transition: background 0.2s, color 0.2s; background: transparent; border: 0; cursor: pointer; font: inherit;
}
.item:hover { background: rgba(var(--brand-rgb), 0.22); color: var(--text); }
.item.active { background: linear-gradient(135deg, rgba(var(--brand2-rgb), 0.95), rgba(var(--brand-rgb), 0.95)); color: #141416; box-shadow: 0 8px 24px -8px rgba(var(--brand2-rgb), 0.9); }
.item.active .label { font-weight: 700; }
.ic { position: relative; display: grid; place-items: center; min-width: 24px; }
.label { opacity: 0; transform: translateX(-8px); transition: opacity 0.25s, transform 0.25s; font-size: 15px; }
.open .label { opacity: 1; transform: none; }
.badge { position: absolute; top: -6px; right: -10px; min-width: 18px; height: 18px; padding: 0 4px; border-radius: 9px; background: #ff7a8a; color: var(--text); font-size: 11px; display: grid; place-items: center; font-weight: 700; }
.logout { margin-top: auto; color: rgba(var(--text-rgb), 0.55); }
</style>
