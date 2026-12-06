<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import QRCode from 'qrcode';

// ลิงก์เชิญเข้าใช้งาน + QR — เปิดแล้วเบอร์จะถูกกรอกไว้ให้ (ยังต้องยืนยันตัวตนกับนิติบุคคลและตั้ง PIN เหมือนเดิม)
// ลิงก์ไม่มีข้อมูลลับ: ใครได้ไปก็เข้าบ้านไม่ได้ถ้าไม่ใช่เจ้าของเบอร์นั้น
const props = defineProps<{ name: string; phone: string; houseLabel?: string }>();
const qr = ref('');
const copied = ref(false);
const link = () => `${location.origin}${import.meta.env.BASE_URL}login?phone=${props.phone.replace(/\D/g, '')}&invite=1`;
const text = () => `สวัสดีคุณ${props.name} — เชิญเข้าใช้ Smart Home${props.houseLabel ? ` บ้าน ${props.houseLabel}` : ''}\nเปิดลิงก์นี้แล้วเข้าสู่ระบบด้วยเบอร์ของคุณ: ${link()}`;
async function render() { qr.value = await QRCode.toDataURL(link(), { margin: 1, width: 220, color: { dark: '#2b1a12', light: '#ffffff' } }); }
async function copy() { try { await navigator.clipboard.writeText(link()); copied.value = true; setTimeout(() => (copied.value = false), 1800); } catch { /* ไม่อนุญาต */ } }
async function share() {
  if (navigator.share) { try { await navigator.share({ title: 'เชิญเข้าใช้ Smart Home', text: text() }); return; } catch { /* ยกเลิก */ } }
  window.open(`https://line.me/R/msg/text/?${encodeURIComponent(text())}`, '_blank', 'noopener');
}
watch(() => props.phone, render);
onMounted(render);
</script>

<template>
  <div class="invite">
    <img v-if="qr" :src="qr" alt="QR ลิงก์เชิญเข้าใช้งาน" class="qr" width="180" height="180" />
    <div class="muted text-body-2 mb-2">ให้ {{ name }} สแกน QR หรือส่งลิงก์ไปทาง LINE — เปิดแล้วเบอร์จะกรอกไว้ให้</div>
    <div class="d-flex justify-center flex-wrap ga-2">
      <v-btn color="success" variant="flat" prepend-icon="mdi-share-variant" @click="share">ส่งทาง LINE / แชร์</v-btn>
      <v-btn variant="tonal" :prepend-icon="copied ? 'mdi-check' : 'mdi-link-variant'" @click="copy">{{ copied ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์' }}</v-btn>
    </div>
  </div>
</template>

<style scoped>
.invite { display: flex; flex-direction: column; align-items: center; text-align: center; }
.qr { border-radius: 18px; background: #fff; padding: 8px; margin-bottom: 10px; box-shadow: 0 14px 30px -16px rgba(0, 0, 0, 0.5); }
</style>
