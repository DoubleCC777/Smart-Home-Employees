<script setup>
import { ref, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { post } from '../api.js';

const route = useRoute(); const router = useRouter();
const state = ref('loading'); const msg = ref(''); const houseId = ref(null);
onMounted(async () => {
  try {
    const r = await post('/invitations/redeem', { token: route.query.t });
    houseId.value = r.house_id; state.value = r.status;
    if (r.status === 'active') setTimeout(() => router.push(`/house/${r.house_id}`), 1200);
  } catch (e) { state.value = 'error'; msg.value = e.message; }
});
</script>
<template>
  <v-card class="pa-8 mx-auto text-center" max-width="520">
    <v-progress-circular v-if="state === 'loading'" indeterminate color="primary" />
    <template v-else-if="state === 'active'"><v-icon icon="mdi-check-circle" color="success" size="56" /><div class="text-h6 mt-3">เข้าบ้านสำเร็จ</div></template>
    <template v-else-if="state === 'pending'"><v-icon icon="mdi-timer-sand" color="warning" size="56" /><div class="text-h6 mt-3">ส่งคำขอแล้ว</div><div style="opacity:.7">รอเจ้าของบ้านอนุมัติ</div><v-btn class="mt-4" to="/">กลับหน้าแรก</v-btn></template>
    <template v-else><v-icon icon="mdi-alert-circle" color="error" size="56" /><div class="text-h6 mt-3">ใช้ QR นี้ไม่ได้</div><div style="opacity:.7">{{ msg }}</div><v-btn class="mt-4" to="/">กลับหน้าแรก</v-btn></template>
  </v-card>
</template>
