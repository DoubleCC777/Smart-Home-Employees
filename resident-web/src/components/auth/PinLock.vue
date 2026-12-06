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
    <div class="inner glass">
      <div class="avatar">{{ initialOf(auth.user?.name || '') }}</div>
      <div class="muted mb-6">ยินดีต้อนรับกลับ คุณ{{ auth.firstName }}</div>
      <PinPad title="ใส่ PIN เพื่อเข้าใช้งาน" :error="error" :busy="busy" show-forgot @complete="submit" @forgot="forgot" />
      <v-btn variant="text" class="mt-4" color="secondary" @click="switchUser">เข้าสู่ระบบด้วยเบอร์อื่น</v-btn>
    </div>
  </div>
</template>

<style scoped>
.lock { position: fixed; inset: 0; z-index: 3000; display: grid; place-items: center; background: var(--bg); overflow-y: auto; }
.inner { position: relative; z-index: 1; display: flex; flex-direction: column; align-items: center; padding: 30px 22px 22px; width: calc(100% - 32px); max-width: 410px; margin: 24px 0 calc(24px + var(--safe-bottom)); border-radius: 30px; }
.inner > * { position: relative; z-index: 1; }
.avatar {
  width: 76px; height: 76px; border-radius: 50%; display: grid; place-items: center; font-size: 32px; font-weight: 700; margin-bottom: 10px;
  background: var(--grad); color: #fff; border: 6px solid rgba(255, 255, 255, 0.14); background-clip: padding-box; box-shadow: 0 14px 34px -12px rgba(216, 67, 31, 0.8);
}
</style>
