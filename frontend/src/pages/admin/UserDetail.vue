<script setup>
import { ref, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { get, put, post, auth } from '../../api.js';
import { ROLE, HOUSE_ROLE, dateTime } from '../../lib/format.js';
import { toast } from '../../lib/toast.js';
import PageHead from '../../components/PageHead.vue';
import Confirm from '../../components/Confirm.vue';

const id = useRoute().params.id;
const u = ref(null); const f = ref({}); const temp = ref(null); const confirm = ref('');
const self = id === auth.user?.id;
async function load() { u.value = await get(`/admin/users/${id}`); f.value = { name: u.value.name, phone: u.value.phone, platform_role: u.value.platform_role }; }
async function save() { try { await put(`/admin/users/${id}`, self ? { name: f.value.name, phone: f.value.phone } : f.value); toast.ok('บันทึกแล้ว'); await load(); } catch (e) { toast.err(e); } }
async function setStatus(s) { try { await post(`/admin/users/${id}/status`, { status: s }); toast.ok(s === 'active' ? 'เปิดใช้งานบัญชีแล้ว' : 'ระงับบัญชีแล้ว'); confirm.value = ''; await load(); } catch (e) { toast.err(e); } }
async function reset() { try { temp.value = (await post(`/admin/users/${id}/reset-password`)).tempPassword; confirm.value = ''; } catch (e) { toast.err(e); } }
onMounted(load);
</script>
<template>
  <template v-if="u">
    <PageHead :title="u.name" :sub="u.email" back="/admin/users">
      <v-chip :color="u.status === 'active' ? 'success' : 'error'" variant="tonal">{{ u.status === 'active' ? 'ใช้งาน' : 'ถูกระงับ' }}</v-chip>
    </PageHead>
    <v-row>
      <v-col cols="12" md="6">
        <v-card class="pa-5 mb-4">
          <div class="section-title"><v-icon icon="mdi-account-edit" color="primary" />ข้อมูลบัญชี</div>
          <div class="d-flex flex-column ga-3">
            <v-text-field v-model="f.name" label="ชื่อ" /><v-text-field v-model="f.phone" label="เบอร์โทร" />
            <v-select v-model="f.platform_role" :items="Object.entries(ROLE).map(([k, v]) => ({ title: v, value: k }))" label="บทบาทในระบบ" :disabled="self" :hint="self ? 'เปลี่ยนบทบาทของตัวเองไม่ได้' : ''" persistent-hint />
          </div>
          <v-btn class="mt-4" color="primary" variant="tonal" @click="save">บันทึก</v-btn>
          <div class="kv mt-5"><div>สมัครเมื่อ</div><div>{{ dateTime(u.created_at) }}</div><div>เข้าใช้ล่าสุด</div><div>{{ dateTime(u.last_login_at) }}</div>
            <div>LINE</div><div>{{ u.channels.line.linked ? `เชื่อมแล้ว ${u.channels.line.displayName || ''}` : 'ยังไม่เชื่อม' }}</div><div>Push</div><div>{{ u.channels.push.devices.length }} อุปกรณ์</div></div>
        </v-card>
        <v-card v-if="!self" class="pa-5">
          <div class="section-title"><v-icon icon="mdi-shield-account" color="error" />ความปลอดภัย</div>
          <div class="d-flex flex-wrap ga-2">
            <v-btn variant="tonal" prepend-icon="mdi-lock-reset" @click="confirm = 'reset'">รีเซ็ตรหัสผ่าน</v-btn>
            <v-btn v-if="u.status === 'active'" variant="tonal" color="error" prepend-icon="mdi-account-cancel" @click="confirm = 'suspend'">ระงับบัญชี</v-btn>
            <v-btn v-else variant="tonal" color="success" prepend-icon="mdi-account-check" @click="setStatus('active')">เปิดใช้งาน</v-btn>
          </div>
          <v-alert v-if="temp" type="warning" variant="tonal" class="mt-4">รหัสผ่านชั่วคราว: <b style="letter-spacing:1px">{{ temp }}</b><div class="text-caption">แจ้งผู้ใช้ทางช่องทางที่ปลอดภัย ผู้ใช้ต้องเปลี่ยนหลังเข้าสู่ระบบ</div></v-alert>
        </v-card>
      </v-col>
      <v-col cols="12" md="6">
        <v-card class="pa-4">
          <div class="section-title px-1"><v-icon icon="mdi-home-group" color="secondary" />บ้านที่เป็นสมาชิก ({{ u.houses.length }})</div>
          <v-table density="comfortable"><thead><tr><th>บ้าน</th><th>โครงการ</th><th>บทบาท</th><th>สถานะ</th></tr></thead>
            <tbody><tr v-for="h in u.houses" :key="h.id" class="clickable" @click="$router.push(`/manage/houses/${h.id}`)"><td>{{ h.unit_no }}</td><td>{{ h.project }}</td><td>{{ HOUSE_ROLE[h.role] }}</td><td>{{ h.status }}</td></tr>
              <tr v-if="!u.houses.length"><td colspan="4" class="text-center" style="opacity:.6">ยังไม่ได้เป็นสมาชิกบ้านใด</td></tr></tbody></v-table>
        </v-card>
      </v-col>
    </v-row>
    <Confirm :model-value="confirm === 'suspend'" title="ระงับบัญชี" :text="`${u.name} จะออกจากระบบทันทีและเข้าใช้ไม่ได้จนกว่าจะเปิดใช้งาน`" confirm-text="ระงับ" @update:model-value="confirm = ''" @confirm="setStatus('suspended')" />
    <Confirm :model-value="confirm === 'reset'" title="รีเซ็ตรหัสผ่าน" text="สร้างรหัสผ่านชั่วคราวใหม่ รหัสเดิมจะใช้ไม่ได้" confirm-text="รีเซ็ต" color="warning" @update:model-value="confirm = ''" @confirm="reset" />
  </template>
</template>
