import 'vuetify/styles';
import '@mdi/font/css/materialdesignicons.css';
import { createVuetify } from 'vuetify';

// สีตามสเปก: พื้นม่วงเข้ม/กรมท่า + แสงลาเวนเดอร์
export default createVuetify({
  theme: {
    defaultTheme: 'resident',
    themes: {
      resident: {
        dark: true,
        colors: {
          background: '#17152E',
          surface: '#221F3D',
          'surface-variant': '#2C2850',
          primary: '#7565B5',
          secondary: '#A99BE8',
          accent: '#8DD8E8',
          warning: '#FFB36B',
          error: '#FF7A8A',
          success: '#7FE0B0',
          info: '#8DD8E8',
          'on-background': '#FFFFFF',
          'on-surface': '#FFFFFF',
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
