import { defineStore } from 'pinia';
import { isNative, nativeCall } from '@/utils/native';

/** ธีมสว่าง/มืด — จำไว้ในเครื่อง · ค่าเริ่มต้นตามสเปก (มืด) */
export type ThemeMode = 'dark' | 'light';
const KEY = 'rh_theme';
const initial = (): ThemeMode => {
  try { const v = localStorage.getItem(KEY); if (v === 'light' || v === 'dark') return v; } catch { /* ใช้ค่าเริ่มต้น */ }
  return 'dark';
};

export const useThemeStore = defineStore('theme', {
  state: () => ({ mode: initial() }),
  getters: { light: (s) => s.mode === 'light' },
  actions: {
    /** เรียกจาก main.ts / ปุ่มสลับ — ตั้ง data-theme ให้ CSS และชื่อธีมของ Vuetify */
    apply(vuetifyTheme?: { global: { name: { value: string } } }) {
      document.documentElement.dataset.theme = this.mode;
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', this.mode === 'light' ? '#f4e6da' : '#24170f');
      if (vuetifyTheme) vuetifyTheme.global.name.value = this.mode === 'light' ? 'residentLight' : 'resident';
      // แอปมือถือ: ให้แถบสถานะ/แถบนำทางของมือถือเปลี่ยนสีตามธีม
      if (isNative()) nativeCall('theme', { light: this.mode === 'light' }, 10_000).catch(() => { /* แอปรุ่นเก่า */ });
    },
    toggle(vuetifyTheme?: { global: { name: { value: string } } }) {
      this.mode = this.mode === 'light' ? 'dark' : 'light';
      try { localStorage.setItem(KEY, this.mode); } catch { /* ไม่เป็นไร */ }
      this.apply(vuetifyTheme);
    },
  },
});
