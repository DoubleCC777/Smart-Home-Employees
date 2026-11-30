<template>
  <v-container fluid class="pa-4">
    <PageHead title="ลูกบ้าน" sub="อนุมัติ เชิญ เปลี่ยนบทบาท และนำสมาชิกออกจากบ้าน" />
    <v-card v-if="!loading && !houses.length" class="pa-8 text-center mt-4" style="opacity:.8">ยังไม่มีบ้านที่เข้าถึงได้</v-card>
    <template v-else-if="current">
      <v-btn-toggle v-if="houses.length > 1" v-model="houseId" mandatory variant="outlined" divided rounded="lg" class="mb-4 flex-wrap" style="height:auto">
        <v-btn v-for="h in houses" :key="h.id" :value="h.id">บ้านเลขที่ {{ h.unit_no }}</v-btn>
      </v-btn-toggle>
      <v-alert v-if="current.role !== 'owner'" type="info" variant="tonal" density="compact" class="mb-4">
        คุณเป็น{{ HOUSE_ROLE[current.role] }} — ดูรายชื่อได้ แต่เฉพาะเจ้าของบ้านเท่านั้นที่เชิญ อนุมัติ หรือเปลี่ยนบทบาทได้
      </v-alert>
      <MembersHost :key="current.id" :house-id="current.id" :role="current.role" />
    </template>
  </v-container>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { get } from '../api.js';
import { HOUSE_ROLE } from '../lib/format.js';
import PageHead from '../components/PageHead.vue';
import MembersHost from '../components/MembersHost.vue';

const houses = ref([]); const houseId = ref(null); const loading = ref(true);
const current = computed(() => houses.value.find((h) => h.id === houseId.value));
onMounted(async () => {
  try { houses.value = (await get('/me/houses')).filter((h) => h.status === 'active'); houseId.value = houses.value[0]?.id ?? null; }
  finally { loading.value = false; }
});
</script>
