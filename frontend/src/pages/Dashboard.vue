<script setup>
import { ref, onMounted } from 'vue';
import { api, session } from '../api.js';

const houses = ref([]);
const token = ref('');
const msg = ref({ type: 'info', text: '' });
const loading = ref(true);

const load = async () => { houses.value = await api('/me/houses'); loading.value = false; };
async function join() {
  msg.value.text = '';
  try {
    const r = await api('/invitations/redeem', 'POST', { token: token.value.trim().replace(/.*t=/, '') });
    msg.value = r.status === 'active' ? { type: 'success', text: 'เข้าบ้านสำเร็จ' } : { type: 'info', text: 'ส่งคำขอแล้ว รอเจ้าของบ้านอนุมัติ' };
    token.value = '';
    await load();
  } catch (e) { msg.value = { type: 'error', text: e.message === 'invalid or expired' ? 'รหัสไม่ถูกต้องหรือหมดอายุ' : e.message }; }
}
const roleTh = { owner: 'เจ้าของบ้าน', member: 'ลูกบ้าน', guest: 'ผู้เข้าชั่วคราว' };
onMounted(load);
</script>

<template>
  <div class="page-title">สวัสดี {{ session.user?.name }}</div>
  <div class="page-sub">บ้านที่คุณเข้าถึงได้</div>

  <v-row>
    <v-col v-for="h in houses" :key="h.id" cols="12" sm="6" lg="4">
      <v-card class="house-card pa-5" :to="h.status === 'active' ? `/house/${h.id}` : undefined">
        <div class="d-flex align-center ga-4">
          <div class="stat ico" style="margin:0;width:56px;height:56px"><v-icon icon="mdi-home-variant" size="30" /></div>
          <div>
            <div class="text-h6 font-weight-bold">บ้านเลขที่ {{ h.unit_no }}</div>
            <div class="d-flex ga-2 mt-1">
              <v-chip size="small" color="secondary" variant="tonal">{{ roleTh[h.role] }}</v-chip>
              <v-chip size="small" :color="h.status === 'active' ? 'success' : 'warning'" variant="tonal">{{ h.status === 'active' ? 'ใช้งาน' : 'รออนุมัติ' }}</v-chip>
            </div>
          </div>
        </div>
      </v-card>
    </v-col>
    <v-col v-if="!houses.length && !loading" cols="12">
      <v-card class="pa-8 text-center">
        <v-icon icon="mdi-qrcode-scan" size="56" color="primary" class="mb-3" />
        <div class="text-h6">ยังไม่มีบ้าน</div>
        <div style="opacity:.7">สแกน QR ที่ได้รับจากนิติบุคคลหรือเจ้าของบ้าน เพื่อเข้าบ้านของคุณ</div>
      </v-card>
    </v-col>
  </v-row>

  <v-card class="pa-5 mt-6" max-width="620">
    <div class="d-flex align-center ga-3 mb-2"><v-icon icon="mdi-qrcode-scan" color="primary" /><div class="text-h6 font-weight-bold">เข้าบ้านด้วยรหัส QR</div></div>
    <p class="text-caption mb-4" style="opacity:.7">ในแอปมือถือจะสแกนด้วยกล้อง บนเว็บให้วางลิงก์หรือรหัสจาก QR</p>
    <v-text-field v-model="token" label="รหัสหรือลิงก์จาก QR" prepend-inner-icon="mdi-key" @keyup.enter="join" />
    <v-btn color="primary" :disabled="!token" @click="join">เข้าร่วม</v-btn>
    <v-alert v-if="msg.text" :type="msg.type" variant="tonal" density="compact" class="mt-3">{{ msg.text }}</v-alert>
  </v-card>
</template>
