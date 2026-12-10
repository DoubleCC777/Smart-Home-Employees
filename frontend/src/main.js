import { createApp } from 'vue';
import { createRouter, createWebHistory } from 'vue-router';
import { createVuetify } from 'vuetify';
import * as components from 'vuetify/components';
import * as directives from 'vuetify/directives';
import { th } from 'vuetify/locale';
import 'vuetify/styles';
import '@mdi/font/css/materialdesignicons.css';
import './style.css';
import App from './App.vue';
import { session } from './api.js';
import { initialTheme } from './lib/theme.js';
import { vFitRows } from './lib/fitRows.js';

// ช่องวันที่ (input type=date) ทุกหน้า: คลิกตรงไหนในช่องก็เปิดปฏิทิน ไม่ต้องเล็งที่ไอคอนเล็กๆ
document.addEventListener('click', (e) => {
  // คลิกโดนกรอบ/ป้ายชื่อของ v-text-field ก็นับ — หา input วันที่ในกรอบเดียวกัน
  const el = e.target instanceof HTMLInputElement ? e.target : e.target.closest?.('.v-field')?.querySelector('input[type=date]');
  if (el instanceof HTMLInputElement && el.type === 'date' && !el.disabled && !el.readOnly) {
    try { el.showPicker?.(); } catch { /* บางเบราว์เซอร์ไม่รองรับ — ใช้ไอคอนเดิมได้ */ }
  }
});

// ขนาดการแสดงผลให้เหมือนกันทุกจอคอม/โน้ตบุ๊ก (13 / 14 / 15.6 / 16 นิ้ว ...):
// ย่อ-ขยายทั้งหน้าให้ความกว้างของเนื้อหาเท่ากับ 1600 จุดเสมอ = ภาพเดียวกับโน้ตบุ๊ก 14 นิ้วที่ย่อเหลือ 80%
// จอเล็กย่อลง จอใหญ่ขยายขึ้น (ไม่เกิน 125%) · มือถือ/แท็บเล็ตจอสัมผัส และจอแคบกว่า 1024 แสดงขนาดปกติ
const DESIGN_WIDTH = 1600;
function fitScreen() {
  const w = window.innerWidth;
  const desktop = w >= 1024 && window.matchMedia('(pointer: fine)').matches;
  const z = desktop ? Math.min(1.25, Math.max(0.6, w / DESIGN_WIDTH)) : 1;
  const root = document.documentElement.style;
  root.zoom = String(z);
  root.setProperty('--ui-zoom', String(z));
}
fitScreen();
window.addEventListener('resize', fitScreen);

const H = () => import('./pages/house/HouseLayout.vue');
const routes = [
  { path: '/login', component: () => import('./pages/Login.vue'), meta: { public: true, bare: true } },
  { path: '/join', component: () => import('./pages/Join.vue') },
  { path: '/privacy', component: () => import('./pages/Privacy.vue'), meta: { public: true, bare: true } },
  { path: '/', component: () => import('./pages/Home.vue') },
  { path: '/inbox', component: () => import('./pages/Inbox.vue') },
  { path: '/bills', component: () => import('./pages/MyInvoices.vue') }, // ใบแจ้งหนี้ของเจ้าของบ้าน
  { path: '/account', component: () => import('./pages/Account.vue') },
  {
    path: '/house/:id', component: H, children: [
      { path: '', component: () => import('./pages/house/Overview.vue') },
      { path: 'events', component: () => import('./pages/house/Events.vue') },
      { path: 'cameras', component: () => import('./pages/house/Cameras.vue') },
      { path: 'energy', component: () => import('./pages/house/Energy.vue') },
      { path: 'members', component: () => import('./pages/house/Members.vue') },
      { path: 'geofence', component: () => import('./pages/house/Geofence.vue') },
      { path: 'notifications', component: () => import('./pages/house/NotifyPrefs.vue') },
      { path: 'plan', component: () => import('./pages/house/Plan.vue') },
    ],
  },
  { path: '/people', redirect: '/household' },
  { path: '/household', component: () => import('./pages/Household.vue') },
  { path: '/invoice/:id', component: () => import('./pages/InvoicePrint.vue'), meta: { bare: true } },
  { path: '/manage/projects', component: () => import('./pages/admin/Projects.vue'), meta: { manager: true, group: 'homes' } },
  { path: '/manage/projects/:id', component: () => import('./pages/admin/ProjectDetail.vue'), meta: { manager: true } },
  { path: '/manage/houses', component: () => import('./pages/admin/Houses.vue'), meta: { manager: true } },
  { path: '/manage/houses/:id', component: () => import('./pages/admin/HouseDetail.vue'), meta: { manager: true } },
  { path: '/manage/devices', component: () => import('./pages/admin/Devices.vue'), meta: { manager: true } },
  // ลูกค้าธุรกิจ: ใช้หน้ารายการเดียวกับโครงการ กรองตามประเภทสถานที่ (lib/places.js) · กดเข้าไปเป็นหน้ารายละเอียดโครงการเดิม
  { path: '/manage/companies', component: () => import('./pages/admin/Projects.vue'), meta: { manager: true, group: 'business' } },
  { path: '/manage/hotels', component: () => import('./pages/admin/Projects.vue'), meta: { manager: true, group: 'stay' } },
  // หน้ารายละเอียดอยู่ใต้เมนูของตัวเอง (ไม่ไปไฮไลต์เมนู "โครงการ")
  { path: '/manage/companies/:id', component: () => import('./pages/admin/ProjectDetail.vue'), meta: { manager: true } },
  { path: '/manage/hotels/:id', component: () => import('./pages/admin/ProjectDetail.vue'), meta: { manager: true } },
  { path: '/manage/activations', component: () => import('./pages/admin/ResidentActivations.vue'), meta: { manager: true } },
  { path: '/admin', component: () => import('./pages/admin/Overview.vue'), meta: { admin: true } },
  { path: '/admin/users', component: () => import('./pages/admin/Users.vue'), meta: { admin: true } },
  { path: '/admin/users/:id', component: () => import('./pages/admin/UserDetail.vue'), meta: { admin: true } },
  { path: '/admin/billing', component: () => import('./pages/admin/Billing.vue'), meta: { admin: true } },
  { path: '/admin/packages', component: () => import('./pages/admin/Packages.vue'), meta: { admin: true } },
  { path: '/admin/notifications', component: () => import('./pages/admin/Notifications.vue'), meta: { admin: true } },
  { path: '/admin/settings', component: () => import('./pages/admin/Settings.vue'), meta: { admin: true } },
  { path: '/admin/privacy', component: () => import('./pages/admin/PrivacyRequests.vue'), meta: { admin: true } },
  { path: '/admin/tuya', component: () => import('./pages/admin/TuyaAccounts.vue'), meta: { admin: true } },
  { path: '/admin/audit', component: () => import('./pages/admin/Audit.vue'), meta: { admin: true } },
  { path: '/:pathMatch(.*)*', redirect: '/' },
];
const router = createRouter({ history: createWebHistory(), routes, scrollBehavior: () => ({ top: 0, behavior: 'instant' }) });
router.beforeEach((to) => {
  const role = session.user?.platform_role;
  if (!session.token && !to.meta.public) return { path: '/login', query: to.fullPath !== '/' ? { next: to.fullPath } : {} };
  if (to.meta.admin && role !== 'admin') return '/';
  if (to.meta.manager && !['admin', 'developer'].includes(role)) return '/';
  // บัญชีแอดมิน (พนักงาน) ไม่ผูกกับบ้าน: หน้า บ้านของฉัน / ลูกบ้าน / ใบแจ้งหนี้ส่วนตัว -> ไปแดชบอร์ด
  if (role === 'admin' && (to.path === '/' || ['/household', '/bills'].includes(to.path))) return '/admin';
  return true;
});

const vuetify = createVuetify({
  components, directives,
  locale: { locale: 'th', messages: { th } },
  theme: {
    // พื้นฐานสีขาว (light) และโหมดกลางคืน (dark) — จำค่าที่เลือกไว้ในเครื่อง
    defaultTheme: initialTheme(),
    themes: {
      light: {
        dark: false,
        colors: { background: '#f2f2f4', surface: '#ffffff', 'surface-variant': '#f4f4f6', 'on-surface-variant': '#3f3f46', primary: '#ff4d2e', 'on-primary': '#ffffff', secondary: '#ff8a3d', 'on-secondary': '#ffffff', success: '#16a34a', warning: '#f59e0b', error: '#ef4444', info: '#3b82f6' },
      },
      dark: {
        dark: true,
        colors: { background: '#0c0c0f', surface: '#17171b', 'surface-variant': '#222228', 'on-surface-variant': '#d4d4d8', primary: '#ff5a3c', 'on-primary': '#ffffff', secondary: '#ff9a52', 'on-secondary': '#1a0f08', success: '#34d399', warning: '#fbbf24', error: '#f87171', info: '#60a5fa' },
      },
    },
  },
  defaults: {
    VBtn: { rounded: 'xl', class: 'text-none', style: 'letter-spacing:0' },
    VCard: { rounded: 'xl', elevation: 0 },
    VChip: { rounded: 'pill' },
    VTextField: { variant: 'outlined', density: 'comfortable', hideDetails: 'auto' },
    VSelect: { variant: 'outlined', density: 'comfortable', hideDetails: 'auto' },
    VTextarea: { variant: 'outlined', density: 'comfortable', hideDetails: 'auto' },
    VAutocomplete: { variant: 'outlined', density: 'comfortable', hideDetails: 'auto' },
    VDataTableServer: { hover: true, density: 'comfortable' },
    VDataTable: { hover: true, density: 'comfortable' },
    // เปิดหน้าต่างแล้วไม่ล็อกการเลื่อนหน้า: การล็อกของ Vuetify คำนวณผิดเมื่อหน้าถูกย่อขยาย (zoom) ทำให้ทั้งหน้ากระตุก/ขยับ
    // (ทุกหน้าพอดีจออยู่แล้ว ไม่ต้องล็อก)
    VDialog: { scrollStrategy: 'none' },
  },
});
import { registerServiceWorker } from './lib/install.js';
registerServiceWorker();
createApp(App).use(router).use(vuetify).directive('fit-rows', vFitRows).mount('#app');
