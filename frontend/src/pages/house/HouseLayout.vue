<script setup>
import { ref, provide, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { get, put } from '../../api.js';
import { HOUSE_ROLE, MODE } from '../../lib/format.js';
import { toast } from '../../lib/toast.js';

const route = useRoute(); const router = useRouter();
const id = route.params.id;
const house = ref(null); const role = ref(''); const error = ref('');

async function reload() { house.value = await get(`/houses/${id}`); }
async function setMode(mode) {
  try { await put(`/houses/${id}/mode`, { mode }); house.value.security_mode = mode; toast.ok(`เปลี่ยนเป็นโหมด ${MODE[mode][0]}`); } catch (e) { toast.err(e); }
}
provide('house', { id, house, role, reload, setMode });

onMounted(async () => {
  try {
    role.value = (await get(`/houses/${id}/access`)).role;
    if (role.value === 'manager') return router.replace(`/manage/houses/${id}`); // ผู้ดูแลไม่เห็นข้อมูลส่วนตัวในบ้าน
    await reload();
  } catch (e) { error.value = e.status === 403 ? 'คุณไม่มีสิทธิ์เข้าถึงบ้านนี้' : e.message; }
});
const tabs = computed(() => [
  { to: '', label: 'ภาพรวม', icon: 'mdi-view-dashboard-outline' },
  { to: 'events', label: 'เหตุการณ์', icon: 'mdi-timeline-clock-outline' },
  { to: 'cameras', label: 'กล้องและอุปกรณ์', icon: 'mdi-cctv' },
  { to: 'energy', label: 'พลังงาน', icon: 'mdi-lightning-bolt-outline' },
  { to: 'members', label: 'สมาชิก', icon: 'mdi-account-group-outline' },
  { to: 'geofence', label: 'Geofence', icon: 'mdi-map-marker-radius-outline' },
  { to: 'notifications', label: 'การแจ้งเตือน', icon: 'mdi-bell-cog-outline' },
  ...(role.value === 'owner' ? [{ to: 'plan', label: 'แพ็กเกจ/บิล', icon: 'mdi-receipt-text-outline' }] : []),
]);
</script>

<template>
  <v-alert v-if="error" type="error" variant="tonal">{{ error }}</v-alert>
  <template v-else-if="house">
    <div class="d-flex align-center flex-wrap ga-3 mb-4">
      <v-btn to="/" icon="mdi-arrow-left" variant="text" density="comfortable" />
      <div class="mr-auto">
        <div class="page-title">บ้าน {{ house.unit_no }}</div>
        <div class="page-sub mb-0">{{ house.project }} · {{ HOUSE_ROLE[role] }}</div>
      </div>
      <v-btn-toggle :model-value="house.security_mode" mandatory density="comfortable" rounded="lg" variant="outlined" divided :disabled="role === 'guest'" @update:model-value="setMode">
        <v-btn v-for="(m, k) in MODE" :key="k" :value="k" :color="m[2]" :title="m[0]"><v-icon :icon="m[1]" /><span class="d-none d-sm-inline ml-2">{{ m[0] }}</span></v-btn>
      </v-btn-toggle>
    </div>
    <v-tabs color="primary" class="mb-5" show-arrows density="comfortable">
      <v-tab v-for="t in tabs" :key="t.to" :to="`/house/${id}${t.to ? `/${t.to}` : ''}`" :prepend-icon="t.icon" exact>{{ t.label }}</v-tab>
    </v-tabs>
    <router-view />
  </template>
  <div v-else class="text-center pa-10"><v-progress-circular indeterminate color="primary" /></div>
</template>
