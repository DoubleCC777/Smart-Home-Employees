import { ref, watch, type Ref } from 'vue';

// สภาพอากาศจาก Open-Meteo (ฟรี ไม่ต้องใช้คีย์) ตามพิกัดโครงการ — ถ้าดึงไม่ได้จะซ่อนเฉยๆ
export interface Weather { temp: number; code: number; label: string; icon: string; day: boolean }

const CODES: [number[], string, string, string][] = [
  [[0], 'ท้องฟ้าแจ่มใส', 'mdi-weather-sunny', 'mdi-weather-night'],
  [[1, 2], 'มีเมฆบางส่วน', 'mdi-weather-partly-cloudy', 'mdi-weather-night-partly-cloudy'],
  [[3], 'เมฆมาก', 'mdi-weather-cloudy', 'mdi-weather-cloudy'],
  [[45, 48], 'หมอก', 'mdi-weather-fog', 'mdi-weather-fog'],
  [[51, 53, 55, 56, 57, 61, 63, 80, 81], 'ฝนตก', 'mdi-weather-rainy', 'mdi-weather-rainy'],
  [[65, 66, 67, 82], 'ฝนตกหนัก', 'mdi-weather-pouring', 'mdi-weather-pouring'],
  [[95, 96, 99], 'พายุฝนฟ้าคะนอง', 'mdi-weather-lightning-rainy', 'mdi-weather-lightning-rainy'],
];

const cache = new Map<string, { at: number; w: Weather }>();

export function useWeather(coords: Ref<{ lat: number | null; lng: number | null } | null>) {
  const weather = ref<Weather | null>(null);
  watch(coords, async (c) => {
    if (!c?.lat || !c?.lng) { weather.value = null; return; }
    const key = `${c.lat.toFixed(2)},${c.lng.toFixed(2)}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < 15 * 60e3) { weather.value = hit.w; return; }
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lng}&current=temperature_2m,weather_code,is_day&timezone=auto`;
      const r = await fetch(url);
      if (!r.ok) throw new Error(String(r.status));
      const j = await r.json();
      const code = Number(j.current?.weather_code ?? 0);
      const day = j.current?.is_day === 1;
      const row = CODES.find(([codes]) => codes.includes(code)) || CODES[1];
      const w = { temp: Math.round(j.current?.temperature_2m), code, label: row[1], icon: day ? row[2] : row[3], day };
      cache.set(key, { at: Date.now(), w });
      weather.value = w;
    } catch {
      weather.value = null;
    }
  }, { immediate: true });
  return weather;
}
