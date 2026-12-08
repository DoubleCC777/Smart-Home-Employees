<script setup lang="ts">
import { useRoute } from 'vue-router';
import AppShell from '@/components/layout/AppShell.vue';
import PinLock from '@/components/auth/PinLock.vue';
import { useAuthStore } from '@/stores/auth';

const route = useRoute();
const auth = useAuthStore();
</script>

<template>
  <v-app>
    <div class="app-bg" />
    <router-view v-if="route.meta.public || route.meta.bare" />
    <AppShell v-else-if="auth.loggedIn">
      <router-view v-slot="{ Component }">
        <transition name="fade-up" mode="out-in">
          <component :is="Component" />
        </transition>
      </router-view>
    </AppShell>
    <PinLock v-if="auth.loggedIn && auth.locked && !route.meta.public" />
  </v-app>
</template>
