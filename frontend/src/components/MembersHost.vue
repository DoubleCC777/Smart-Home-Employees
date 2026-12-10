<script setup>
// ห่อหน้า "สมาชิกบ้าน" เดิม (house/Members.vue) เพื่อใช้นอกหน้าบ้าน — ใช้ :key=houseId ให้โหลดใหม่เมื่อเปลี่ยนบ้าน
import { provide, toRef } from 'vue';
import Members from '../pages/house/Members.vue';
const props = defineProps({ houseId: { type: String, required: true }, role: { type: String, default: 'member' } });
const emit = defineEmits(['changed']);
provide('house', { id: props.houseId, role: toRef(props, 'role'), changed: () => emit('changed') });
</script>
<template><Members /></template>
