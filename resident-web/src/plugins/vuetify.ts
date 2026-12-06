import 'vuetify/styles';
import '@mdi/font/css/materialdesignicons.css';
import { createVuetify } from 'vuetify';

// สีหลักสีส้ม · ธีมกระจกฝ้าโทนอุ่น (ตามตัวอย่างที่ผู้ใช้ส่งมา 6 ธ.ค. 2569) · ไม่มีโทนม่วง
export default createVuetify({
  theme: {
    defaultTheme: 'resident',
    themes: {
      resident: {
        dark: true,
        colors: {
          background: '#24170F',
          surface: '#38241B',
          'surface-variant': '#4A3125',
          primary: '#FF6B35',
          secondary: '#FFA45C',
          accent: '#8DD8E8',
          warning: '#FFB36B',
          error: '#FF7A8A',
          success: '#7FE0B0',
          info: '#8DD8E8',
          'on-background': '#FFF8F3',
          'on-surface': '#FFF8F3',
        },
      },
      // ธีมสว่าง (สลับได้ที่หัวหน้าจอ/ตั้งค่า) — โทนขาวนวล ม่วงเดิม อ่านง่ายกลางแดด
      residentLight: {
        dark: false,
        colors: {
          background: '#F4E6DA',
          surface: '#FFFAF6',
          'surface-variant': '#F3E4D8',
          primary: '#FF6B35',
          secondary: '#E0531F',
          accent: '#1F8FA8',
          warning: '#D9822B',
          error: '#D64558',
          success: '#2E9E68',
          info: '#1F8FA8',
          'on-background': '#2B1A12',
          'on-surface': '#2B1A12',
        },
      },
    },
  },
  defaults: {
    VBtn: { rounded: 'pill', class: 'text-none', style: 'letter-spacing:0' },
    VCard: { rounded: 'xl' },
    VSelect: { variant: 'solo-filled', flat: true, rounded: 'lg' },
    VTextarea: { variant: 'solo-filled', flat: true, rounded: 'lg' },
    VTextField: { variant: 'solo-filled', flat: true, rounded: 'lg' },
  },
});
