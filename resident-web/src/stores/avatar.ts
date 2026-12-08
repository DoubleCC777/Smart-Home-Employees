import { defineStore } from 'pinia';
import { AVATAR_PRESETS, DEFAULT_STYLE, type AvatarStyle } from '@/components/dollhouse/avatar';

// ตัวละครประจำตัว (เลือกในหน้าโปรไฟล์) — จำไว้ในเครื่องนี้
const KEY = 'rh_avatar';
const load = (): { on: boolean; style: AvatarStyle } => {
  try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); if (v?.style?.skin) return { on: v.on !== false, style: v.style }; } catch { /* ค่าเริ่มต้น */ }
  return { on: true, style: DEFAULT_STYLE };
};

export const useAvatarStore = defineStore('avatar', {
  state: () => load(),
  getters: { presetKey: (s) => AVATAR_PRESETS.find((p) => JSON.stringify(p.style) === JSON.stringify(s.style))?.key || '' },
  actions: {
    save() { try { localStorage.setItem(KEY, JSON.stringify({ on: this.on, style: this.style })); } catch { /* ไม่เป็นไร */ } },
    setStyle(s: Partial<AvatarStyle>) { this.style = { ...this.style, ...s }; this.save(); },
    setOn(v: boolean) { this.on = v; this.save(); },
  },
});
