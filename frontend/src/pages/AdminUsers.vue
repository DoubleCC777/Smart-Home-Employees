<script setup>
import { ref, onMounted } from 'vue';
import { api, session } from '../api.js';

const users = ref([]);
const roles = [{ title: 'ผู้ใช้', value: 'user' }, { title: 'นิติบุคคล / ผู้พัฒนา', value: 'developer' }, { title: 'แอดมิน', value: 'admin' }];
const load = async () => { users.value = await api('/admin/users'); };
async function setRole(u, role) { await api(`/admin/users/${u.id}/role`, 'POST', { role }); await load(); }
onMounted(load);
</script>

<template>
  <div class="page-title">ผู้ใช้</div>
  <div class="page-sub">กำหนดบทบาทบนแพลตฟอร์ม (บทบาทในบ้านแต่ละหลังกำหนดผ่านการเชิญด้วย QR)</div>
  <v-table>
    <thead><tr><th>ชื่อ</th><th>อีเมล</th><th style="width:260px">บทบาท</th><th>สมัครเมื่อ</th></tr></thead>
    <tbody>
      <tr v-for="u in users" :key="u.id">
        <td>{{ u.name }}</td><td>{{ u.email }}</td>
        <td><v-select :model-value="u.platform_role" :items="roles" density="compact" hide-details
                      :disabled="u.id === session.user.id" @update:model-value="(v) => setRole(u, v)" class="my-1" /></td>
        <td>{{ new Date(u.created_at).toLocaleDateString('th-TH') }}</td>
      </tr>
    </tbody>
  </v-table>
</template>
