<script setup>
import { ref, onMounted } from 'vue';
import { get, post, auth } from '../api.js';
import { HOUSE_ROLE, MODE } from '../lib/format.js';
import { toast } from '../lib/toast.js';
import PageHead from '../components/PageHead.vue';
import Empty from '../components/Empty.vue';

const houses = ref([]); const loading = ref(true);
const token = ref(''); const joining = ref(false);
async function load() { loading.value = true; try { houses.value = await get('/me/houses'); } finally { loading.value = false; } }
async function join() {
  joining.value = true;
  try {
    const t = token.value.includes('t=') ? new URL(token.value.replace('smarthome://', 'https://x/')).searchParams.get('t') : token.value.trim();
    const r = await post('/invitations/redeem', { token: t });
    toast.ok(r.status === 'active' ? 'เข้าบ้านสำเร็จ' : 'ส่งคำขอแล้ว รอเจ้าของบ้านอนุมัติ');
    token.value = ''; await load();
  } catch (e) { toast.err(e); } finally { joining.value = false; }
}
onMounted(load);
</script>

<template>
  <PageHead :title="`สวัสดี ${auth.user?.name || ''}`" sub="บ้านที่คุณเข้าถึงได้ — เลือกบ้านเพื่อดูกล้อง พลังงาน และสมาชิก" />
  <v-row>
    <v-col v-for="h in houses" :key="h.id" cols="12" sm="6" lg="4">
      <v-card class="pa-5 house-card h-100" :to="h.status === 'active' ? `/house/${h.id}` : undefined">
        <div class="d-flex align-start">
          <div class="brand-ico mr-3"><v-icon icon="mdi-home" /></div>
          <div class="mr-auto" style="min-width:0">
            <div class="text-h6 font-weight-bold">บ้าน {{ h.unit_no }}</div>
            <div class="text-body-2 text-truncate" style="opacity:.7">{{ h.project || 'ไม่ระบุโครงการ' }}</div>
          </div>
          <v-chip size="small" :color="h.status === 'active' ? 'success' : 'warning'" variant="tonal">{{ h.status === 'active' ? HOUSE_ROLE[h.role] : 'รออนุมัติ' }}</v-chip>
        </div>
        <div v-if="h.status === 'active'" class="d-flex ga-4 mt-5 text-body-2">
          <div><v-icon :icon="MODE[h.security_mode]?.[1]" :color="MODE[h.security_mode]?.[2]" size="18" /> {{ MODE[h.security_mode]?.[0] }}</div>
          <div><v-icon icon="mdi-cctv" size="18" /> {{ h.cameras }} กล้อง</div>
          <div><v-icon icon="mdi-account-group" size="18" /> {{ h.members }} คน</div>
          <div v-if="Number(h.solar_kwp)"><v-icon icon="mdi-solar-panel" size="18" /> {{ h.solar_kwp }} kWp</div>
        </div>
        <div v-else class="text-caption mt-4" style="opacity:.7">เจ้าของบ้านจะได้รับคำขอและอนุมัติให้คุณ</div>
      </v-card>
    </v-col>
    <v-col v-if="!loading && !houses.length" cols="12">
      <v-card><Empty icon="mdi-qrcode-scan" title="ยังไม่มีบ้าน" text="สแกน QR ที่ได้รับจากนิติบุคคลหรือเจ้าของบ้าน เพื่อเข้าบ้านของคุณ" /></v-card>
    </v-col>
    <v-col cols="12" md="6">
      <v-card class="pa-5">
        <div class="section-title"><v-icon icon="mdi-qrcode-scan" color="primary" />เข้าบ้านด้วยรหัส QR</div>
        <div class="text-body-2 mb-3" style="opacity:.7">บนมือถือสแกน QR ด้วยกล้อง · บนเว็บวางลิงก์หรือรหัสจาก QR</div>
        <div class="d-flex ga-2">
          <v-text-field v-model="token" label="ลิงก์หรือรหัสจาก QR" prepend-inner-icon="mdi-key" @keyup.enter="join" />
          <v-btn color="primary" variant="elevated" height="48" :loading="joining" :disabled="!token" @click="join">เข้าร่วม</v-btn>
        </div>
      </v-card>
    </v-col>
  </v-row>
</template>
