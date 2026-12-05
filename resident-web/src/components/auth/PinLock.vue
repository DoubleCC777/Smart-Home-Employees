<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import PinPad from './PinPad.vue';
import { useAuthStore } from '@/stores/auth';
import { initialOf } from '@/utils/format';

// หน้าล็อก: เปิดแอปใหม่หรือหายไปนานเกิน 5 นาที ต้องใส่ PIN ก่อนเห็นข้อมูลบ้าน
const auth = useAuthStore();
const router = useRouter();
const error = ref('');
const busy = ref(false);

async function submit(pin: string) {
  busy.value = true;
  error.value = '';
  try {
    await auth.unlock(pin);
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
function forgot() {
  auth.logout();
  router.replace({ name: 'login', query: { forgot: '1' } });
}
function switchUser() {
  auth.logout();
  router.replace({ name: 'login' });
}
</script>

<template>
  <div class="lock">
    <div class="app-bg" />
    <div class="inner">
      <div class="avatar">{{ initialOf(auth.user?.name || '') }}</div>
      <div class="muted mb-6">ยินดีต้อนรับกลับ คุณ{{ auth.firstName }}</div>
      <PinPad title="ใส่ PIN เพื่อเข้าใช้งาน" :error="error" :busy="busy" show-forgot @complete="submit" @forgot="forgot" />
      <v-btn variant="text" class="mt-4" color="secondary" @click="switchUser">เข้าสู่ระบบด้วยเบอร์อื่น</v-btn>
    </div>
  </div>
</template>

<style scoped>
.lock { position: fixed; inset: 0; z-index: 3000; display: grid; place-items: center; background: var(--bg); overflow-y: auto; }
.inner { position: relative; z-index: 1; display: flex; flex-direction: column; align-items: center; padding: 32px 20px calc(24px + var(--safe-bottom)); width: 100%; }
.avatar {
  width: 76px; height: 76px; border-radius: 50%; display: grid; place-items: center; font-size: 32px; font-weight: 700; margin-bottom: 10px;
  background: linear-gradient(135deg, var(--brand-2), var(--brand)); box-shadow: 0 0 30px rgba(var(--brand2-rgb), 0.55); animation: float 4s ease-in-out infinite;
}
</style>
