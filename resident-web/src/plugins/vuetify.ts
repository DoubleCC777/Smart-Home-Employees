import 'vuetify/styles';
import '@mdi/font/css/materialdesignicons.css';
import { createVuetify } from 'vuetify';

// สีหลักสีส้ม บนพื้นดำนวล (ไม่มีโทนม่วง — ตามที่ผู้ใช้ขอ 6 ธ.ค. 2569) / ธีมสว่างพื้นขาวนวล
export default createVuetify({
  theme: {
    defaultTheme: 'resident',
    themes: {
      resident: {
        dark: true,
        colors: {
          background: '#0E0E10',
          surface: '#18181B',
          'surface-variant': '#26262A',
          primary: '#FF6B35',
          secondary: '#FFA45C',
          accent: '#8DD8E8',
          warning: '#FFB36B',
          error: '#FF7A8A',
          success: '#7FE0B0',
          info: '#8DD8E8',
          'on-background': '#FFFFFF',
          'on-surface': '#FFFFFF',
        },
      },
      // ธีมสว่าง (สลับได้ที่หัวหน้าจอ/ตั้งค่า) — โทนขาวนวล ม่วงเดิม อ่านง่ายกลางแดด
      residentLight: {
        dark: false,
        colors: {
          background: '#FBF6F2',
          surface: '#FFFFFF',
          'surface-variant': '#F6ECE4',
          primary: '#FF6B35',
          secondary: '#E0531F',
          accent: '#1F8FA8',
          warning: '#D9822B',
          error: '#D64558',
          success: '#2E9E68',
          info: '#1F8FA8',
          'on-background': '#1C1C1F',
          'on-surface': '#1C1C1F',
        },
      },
    },
  },
  defaults: {
    VBtn: { rounded: 'xl', class: 'text-none', style: 'letter-spacing:0' },
    VCard: { rounded: 'xl' },
    VTextField: { variant: 'solo-filled', flat: true, rounded: 'lg' },
  },
});
