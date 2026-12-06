export interface NavItem { to: string; name: string; label: string; icon: string }

export const NAV: NavItem[] = [
  { to: '/', name: 'home', label: 'หน้าหลัก', icon: 'mdi-home-variant-outline' },
  { to: '/rooms', name: 'rooms', label: 'ห้อง', icon: 'mdi-floor-plan' },
  { to: '/devices', name: 'devices', label: 'อุปกรณ์', icon: 'mdi-lightbulb-group-outline' },
  { to: '/connect', name: 'connect', label: 'เชื่อมอุปกรณ์', icon: 'mdi-connection' },
  { to: '/energy', name: 'energy', label: 'พลังงาน', icon: 'mdi-solar-power-variant' },
  { to: '/security', name: 'security', label: 'ความปลอดภัย', icon: 'mdi-cctv' },
  { to: '/automation', name: 'automation', label: 'อัตโนมัติ', icon: 'mdi-robot-happy-outline' },
  { to: '/layout', name: 'layout', label: 'จัดบ้าน', icon: 'mdi-home-edit-outline' },
  { to: '/map', name: 'map', label: 'แผนที่', icon: 'mdi-map-marker-radius-outline' },
  { to: '/members', name: 'members', label: 'สมาชิก', icon: 'mdi-account-group-outline' },
  { to: '/billing', name: 'billing', label: 'บิล/แพ็กเกจ', icon: 'mdi-receipt-text-outline' },
  { to: '/notifications', name: 'notifications', label: 'แจ้งเตือน', icon: 'mdi-bell-outline' },
  { to: '/profile', name: 'profile', label: 'โปรไฟล์', icon: 'mdi-account-circle-outline' },
  { to: '/settings', name: 'settings', label: 'ตั้งค่า', icon: 'mdi-cog-outline' },
];
export const MOBILE_MAIN = ['home', 'devices', 'energy', 'security'];
