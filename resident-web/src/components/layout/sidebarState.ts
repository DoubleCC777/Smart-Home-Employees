import { ref, watch } from 'vue';

// สถานะเมนูซ้าย (ขยาย/ย่อ) ใช้ร่วมกันระหว่างเมนูกับโครงหน้า — จอกว้างดันเนื้อหาไปทางขวา จอกลางเปิดทับพร้อมฉากมืด
export const sidebarOpen = ref(typeof localStorage !== 'undefined' && localStorage.getItem('rh_sidebar') === '1');
watch(sidebarOpen, (v) => { try { localStorage.setItem('rh_sidebar', v ? '1' : '0'); } catch { /* ไม่เป็นไร */ } });
