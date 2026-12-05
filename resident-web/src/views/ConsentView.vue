<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import ConsentForm from '@/components/pdpa/ConsentForm.vue';
import { useAuthStore } from '@/stores/auth';
import { consentService } from '@/services/consent.service';
import type { ConsentChoice, Legal } from '@/types';

/** ยอมรับเงื่อนไขใหม่ เมื่อเงื่อนไข/ประกาศความเป็นส่วนตัวเปลี่ยนเวอร์ชันหลังจากล็อกอินไว้แล้ว */
const auth = useAuthStore();
const router = useRouter();
const route = useRoute();
const legal = ref<Legal | null>(null);
const busy = ref(false);
const error = ref('');

onMounted(async () => {
  try { legal.value = await consentService.legal(); } catch (e) { error.value = (e as Error).message; }
});

async function submit(c: ConsentChoice) {
  busy.value = true;
  error.value = '';
  try {
    await auth.updateConsent(c);
    router.replace(typeof route.query.next === 'string' ? route.query.next : '/');
  } catch (e) { error.value = (e as Error).message; } finally { busy.value = false; }
}
function decline() { auth.logout(); router.replace('/login'); }
const initial = () => {
  const p = auth.consent?.purposes;
  return p ? { location: p.location?.granted, marketing: p.marketing?.granted } : undefined;
};
</script>

<template>
  <div class="page">
    <div class="wrap">
      <div class="card glass glass-strong">
        <ConsentForm v-if="legal" :legal="legal" :busy="busy" :error="error" :initial="initial()" updated @submit="submit" @decline="decline" />
        <div v-else class="text-center py-10">
          <v-progress-circular v-if="!error" indeterminate color="secondary" />
          <div class="err">{{ error }}</div>
        </div>
      </div>
      <div class="muted text-caption text-center mt-3">กด “ไม่ยอมรับ” จะออกจากระบบ</div>
    </div>
  </div>
</template>

<style scoped>
.page { min-height: 100dvh; display: grid; place-items: center; padding: 20px 16px calc(20px + var(--safe-bottom)); }
.wrap { position: relative; z-index: 1; width: 100%; max-width: 460px; }
.card { padding: 26px 20px 20px; }
.err { color: var(--bad-text); padding-top: 8px; }
</style>
