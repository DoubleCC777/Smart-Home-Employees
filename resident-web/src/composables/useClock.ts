import { onBeforeUnmount, ref } from 'vue';

export function useClock() {
  const now = ref(new Date());
  const t = window.setInterval(() => { now.value = new Date(); }, 30_000);
  onBeforeUnmount(() => window.clearInterval(t));
  return now;
}
export const thaiDate = (d: Date) => d.toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short' });
export const thaiTime = (d: Date) => d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
