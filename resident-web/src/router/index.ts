import { createRouter, createWebHistory } from 'vue-router';
import { useAuthStore } from '@/stores/auth';

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/login', name: 'login', component: () => import('@/views/LoginView.vue'), meta: { public: true } },
    { path: '/consent', name: 'consent', component: () => import('@/views/ConsentView.vue'), meta: { bare: true, title: 'ข้อตกลงและความเป็นส่วนตัว' } },
    { path: '/', name: 'home', component: () => import('@/views/HomeView.vue'), meta: { title: 'หน้าหลัก' } },
    { path: '/rooms', name: 'rooms', component: () => import('@/views/RoomsView.vue'), meta: { title: 'ห้อง' } },
    { path: '/devices', name: 'devices', component: () => import('@/views/DevicesView.vue'), meta: { title: 'อุปกรณ์' } },
    { path: '/security', name: 'security', component: () => import('@/views/SecurityView.vue'), meta: { title: 'ความปลอดภัย' } },
    { path: '/automation', name: 'automation', component: () => import('@/views/AutomationView.vue'), meta: { title: 'ระบบอัตโนมัติ' } },
    { path: '/notifications', name: 'notifications', component: () => import('@/views/NotificationsView.vue'), meta: { title: 'แจ้งเตือน' } },
    { path: '/profile', name: 'profile', component: () => import('@/views/ProfileView.vue'), meta: { title: 'โปรไฟล์' } },
    { path: '/settings', name: 'settings', component: () => import('@/views/SettingsView.vue'), meta: { title: 'ตั้งค่า' } },
    { path: '/members', name: 'members', component: () => import('@/views/MembersView.vue'), meta: { title: 'สมาชิกในบ้าน' } },
    { path: '/energy', name: 'energy', component: () => import('@/views/EnergyView.vue'), meta: { title: 'พลังงาน' } },
    { path: '/layout', name: 'layout', component: () => import('@/views/LayoutView.vue'), meta: { title: 'จัดบ้านของฉัน' } },
    { path: '/connect', name: 'connect', component: () => import('@/views/ConnectView.vue'), meta: { title: 'เชื่อมต่ออุปกรณ์' } },
    { path: '/billing', name: 'billing', component: () => import('@/views/BillingView.vue'), meta: { title: 'บิลและแพ็กเกจ' } },
    { path: '/map', name: 'map', component: () => import('@/views/MapView.vue'), meta: { title: 'แผนที่และพื้นที่บ้าน' } },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
});

router.beforeEach(async (to) => {
  const auth = useAuthStore();
  if (!to.meta.public && !auth.loggedIn) return { name: 'login', query: to.fullPath !== '/' ? { next: to.fullPath } : undefined };
  if (to.name === 'login' && auth.loggedIn && !auth.locked) return { name: 'home' };
  // PDPA: เงื่อนไขเปลี่ยนเวอร์ชัน → ต้องยอมรับใหม่ก่อนใช้งานต่อ
  if (!to.meta.public && auth.loggedIn) {
    if (!auth.consent) { try { await auth.loadConsent(); } catch { /* เครือข่ายมีปัญหา: ให้หน้าอื่นแจ้งเอง */ } }
    if (auth.consentRequired && to.name !== 'consent') return { name: 'consent', query: to.fullPath !== '/' ? { next: to.fullPath } : undefined };
    if (!auth.consentRequired && to.name === 'consent') return { name: 'home' };
  }
  return true;
});

router.afterEach((to) => {
  document.title = `${to.meta.title ? `${to.meta.title} · ` : ''}Smart Home`;
});

export default router;
