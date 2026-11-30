// สลับธีมสว่าง/มืด และจำค่าไว้ (พื้นฐานคือธีมสว่างสีขาว)
const KEY = 'sh-theme';
export function initialTheme() {
  try { return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light'; } catch { return 'light'; }
}
export function applyTheme(vtheme, name) {
  // ทำให้การเปลี่ยนสีลื่นทั้งหน้า แล้วถอด class ออกเพื่อไม่ให้ hover ช้า
  document.documentElement.classList.add('theme-anim');
  vtheme.global.name.value = name;
  document.documentElement.dataset.theme = name;
  try { localStorage.setItem(KEY, name); } catch { /* ignore */ }
  setTimeout(() => document.documentElement.classList.remove('theme-anim'), 450);
}
