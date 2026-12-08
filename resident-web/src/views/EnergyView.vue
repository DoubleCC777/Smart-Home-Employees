<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useHouseStore } from '@/stores/house';
import { useAuthStore } from '@/stores/auth';
import { useThemeStore } from '@/stores/theme';
import { http } from '@/services/api';
import { useClock, thaiDate, thaiTime } from '@/composables/useClock';
import { useWeather } from '@/composables/useWeather';
import { EnergyScene, type AnchorKey } from '@/components/energy/energyScene';
import { timeAgo } from '@/utils/format';
import type { SecurityEvent } from '@/types';

/**
 * พลังงานของบ้าน (แนวเดียวกับแดชบอร์ด Solaris): บ้าน 3D แสดงพลังงานไหลจากหลังคา → บ้าน → การไฟฟ้า
 * ตัวเลขทั้งหมดมาจากมิเตอร์/อินเวอร์เตอร์ที่หลังบ้านเก็บไว้ · แบตเตอรี่/รถ EV แสดงเมื่อเชื่อมต่อจริงเท่านั้น
 * ค่าเงินและ CO₂ เป็นค่าประมาณ (บอกไว้บนการ์ด)
 */
interface Hour { hour: number; load: number; solar: number }
interface Summary { load: number; solar: number; self: number; grid: number; export: number; selfUsePct: number; solarSharePct: number }
interface Energy {
  hasData: boolean; demo: boolean; hourNow: number;
  house: { tariff: string; solarKwp: number };
  tariff: { ft: number; vatPct: number; buybackRate: number };
  today: Summary & { date: string };
  day: { date: string; hourly: Hour[]; summary: Summary };
  month: { monthToDate: Summary; projectedUnits: number; projectedLoad: number; normal: { total: number }; withoutSolar: { total: number }; solarSaving: number; exportIncome: number };
  daily: { date: string; load: number; solar: number; self: number; export: number; net: number }[];
}

const house = useHouseStore();
const auth = useAuthStore();
const theme = useThemeStore();
const now = useClock();
const data = ref<Energy | null>(null);
const loading = ref(false);
const error = ref('');
const mode = ref<'now' | 'today'>('now');
const coords = computed(() => (house.dashboard ? { lat: house.dashboard.house.lat, lng: house.dashboard.house.lng } : null));
const weather = useWeather(coords);

async function load() {
  if (!house.currentId) return;
  loading.value = true; error.value = '';
  try { data.value = (await http.get<Energy>('/resident/energy', { params: { house_id: house.currentId } })).data; }
  catch (e) { error.value = (e as Error).message; } finally { loading.value = false; }
}
watch(() => house.currentId, load);
let timer: number | undefined;
onMounted(() => { load(); timer = window.setInterval(load, 5 * 60e3); });
onBeforeUnmount(() => window.clearInterval(timer));

const f1 = (n: number | undefined) => (Number(n) || 0).toLocaleString('th-TH', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const baht = (n: number) => `฿${(Number(n) || 0).toLocaleString('th-TH', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;
const greet = computed(() => { const h = now.value.getHours(); return h < 12 ? 'สวัสดีตอนเช้า' : h < 17 ? 'สวัสดีตอนบ่าย' : 'สวัสดีตอนเย็น'; });
const firstName = computed(() => (auth.user?.name || '').replace(/^(คุณ|นาย|นางสาว|นาง)\s*/, '').split(' ')[0]);

// ชั่วโมงนี้ (kW โดยประมาณ = kWh ของชั่วโมงนั้น)
// ชั่วโมงปัจจุบันยังไม่มีค่า (มิเตอร์ส่งเป็นรายชั่วโมง) → ใช้ชั่วโมงล่าสุดที่มีข้อมูลของวันนี้
const cur = computed<Hour>(() => {
  const d = data.value; if (!d) return { hour: 0, load: 0, solar: 0 };
  for (let h = d.hourNow; h >= 0; h--) { const x = d.day.hourly[h]; if (x && (x.load > 0 || x.solar > 0)) return x; }
  return d.day.hourly[d.hourNow] || { hour: d.hourNow, load: 0, solar: 0 };
});
const flowNow = computed(() => {
  const s = cur.value.solar; const l = cur.value.load;
  return { solarToHome: Math.min(s, l), solarToGrid: Math.max(s - l, 0), gridToHome: Math.max(l - s, 0) };
});
const flowToday = computed(() => {
  const t = data.value?.today;
  return { solarToHome: t?.self || 0, solarToGrid: t?.export || 0, gridToHome: t?.grid || 0 };
});
const flow = computed(() => (mode.value === 'now' ? flowNow.value : flowToday.value));
const unit = computed(() => (mode.value === 'now' ? 'kW' : 'kWh'));
const story = computed(() => {
  const d = data.value; if (!d?.hasData) return '';
  if (mode.value === 'now') {
    if (cur.value.solar <= 0.02) return 'ตอนนี้ไม่มีแดด บ้านใช้ไฟจากการไฟฟ้า';
    if (cur.value.solar >= cur.value.load) return 'โซลาร์ผลิตพอใช้ทั้งบ้านตอนนี้ ส่วนที่เหลือขายคืนการไฟฟ้า';
    return `ตอนนี้โซลาร์ช่วยได้ ${Math.round((cur.value.solar / Math.max(cur.value.load, 0.01)) * 100)}% ของไฟที่บ้านใช้`;
  }
  return `วันนี้ไฟในบ้าน ${d.today.solarSharePct}% มาจากโซลาร์`;
});

// เป้าโซลาร์วันนี้ (ประมาณ): กำลังติดตั้ง × 4.2 ชม.แดดเฉลี่ยของไทย
const solarTarget = computed(() => (data.value?.house.solarKwp || 0) * 4.2);
const solarPct = computed(() => (solarTarget.value ? Math.min(100, Math.round(((data.value?.today.solar || 0) / solarTarget.value) * 100)) : 0));
const peakHour = computed(() => {
  const h = data.value?.day.hourly || []; let best = h[0];
  for (const x of h) if (x.solar > (best?.solar || 0)) best = x;
  return best && best.solar > 0 ? best : null;
});

// ค่าไฟเฉลี่ยต่อหน่วย = บิลประมาณการทั้งเดือนถ้าไม่มีโซลาร์ ÷ หน่วยที่คาดว่าจะใช้ → เงินที่ประหยัดวันนี้ (ประมาณ)
const unitRate = computed(() => {
  const m = data.value?.month; if (!m || !m.projectedLoad) return 0;
  return m.withoutSolar.total / m.projectedLoad;
});
const savedToday = computed(() => {
  const t = data.value?.today; if (!t) return 0;
  return t.self * unitRate.value + t.export * (data.value!.tariff.buybackRate || 0);
});
const savedMonth = computed(() => (data.value ? data.value.month.solarSaving + data.value.month.exportIncome : 0));
const co2 = computed(() => (data.value?.today.solar || 0) * 0.4999); // กก. CO₂ ต่อ kWh ไฟฟ้าไทย (อบก.)

// ---------- กราฟ ผลิต vs ใช้ (SVG)
const CW = 640; const CH = 200;
const chart = computed(() => {
  const h = data.value?.day.hourly || [];
  const max = Math.max(0.5, ...h.map((x) => Math.max(x.load, x.solar))) * 1.15;
  const X = (i: number) => 30 + (i / 23) * (CW - 40);
  const Y = (v: number) => CH - 24 - (v / max) * (CH - 40);
  const line = (k: 'load' | 'solar') => h.map((x, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(x[k]).toFixed(1)}`).join(' ');
  const area = (k: 'load' | 'solar') => `${line(k)} L${X(23)} ${CH - 24} L${X(0)} ${CH - 24} Z`;
  const ticks = [0, max / 2, max].map((v) => ({ y: Y(v), v: v.toFixed(1) }));
  return { solarArea: area('solar'), solarLine: line('solar'), loadLine: line('load'), loadArea: area('load'), X, Y, ticks, max };
});
const sparkline = computed(() => {
  const d = (data.value?.daily || []).slice(-14); if (d.length < 2) return '';
  const vals = d.map((x) => x.self); const mx = Math.max(...vals, 0.1);
  return vals.map((v, i) => `${i ? 'L' : 'M'}${(i / (vals.length - 1)) * 200} ${56 - (v / mx) * 50}`).join(' ');
});

// ---------- กิจกรรมล่าสุด (เหตุการณ์ด้านพลังงาน/อุปกรณ์จริงจากหลังบ้าน)
const activity = computed<SecurityEvent[]>(() => (house.dashboard?.recentEvents || []).slice(0, 6));

// ---------- ภาพ 3D
const host = ref<HTMLDivElement | null>(null);
const pos = ref<Partial<Record<AnchorKey, { x: number; y: number }>>>({});
let scene: EnergyScene | null = null;
let tick = 0;
function mount() {
  scene?.dispose();
  if (!host.value) return;
  scene = new EnergyScene(host.value, (p) => { if (tick++ % 4 === 0) pos.value = p; }, theme.light);
  scene.setFlows({ ...flow.value, battery: false, ev: false });
}
onMounted(mount);
onBeforeUnmount(() => scene?.dispose());
watch(() => theme.light, mount);
watch(flow, (f) => scene?.setFlows({ ...f, battery: false, ev: false }), { deep: true });
</script>

<template>
  <div class="wrap">
    <div v-if="data?.demo" class="demo"><v-icon size="16">mdi-flask-outline</v-icon> ระบบอยู่ในโหมดเดโม — ตัวเลขพลังงานเป็นข้อมูลจำลองจากหลังบ้าน</div>
    <div v-if="error" class="err">{{ error }}</div>

    <div class="grid">
      <!-- ภาพบ้าน + พลังงานไหล -->
      <section class="hero card">
        <div class="hero-text">
          <span class="pill"><v-icon size="14" color="warning">mdi-white-balance-sunny</v-icon> {{ thaiDate(now) }} · {{ thaiTime(now) }}</span>
          <h1>{{ greet }}{{ firstName ? `, ${firstName}` : '' }}</h1>
          <p class="muted">{{ story || (loading ? 'กำลังโหลด…' : 'ยังไม่มีข้อมูลพลังงานของบ้านนี้') }}</p>
          <div class="small muted">ผลิตได้วันนี้</div>
          <div class="big">{{ f1(data?.today.solar) }}<small> kWh</small></div>
          <div class="chips">
            <span class="c ok">ใช้เอง {{ data?.today.selfUsePct ?? 0 }}%</span>
            <span class="c">ขายคืน {{ f1(data?.today.export) }} kWh</span>
          </div>
          <div v-if="weather" class="wx">
            <v-icon color="warning" size="22">{{ weather.icon }}</v-icon>
            <div><b>{{ weather.label }}</b><div class="muted small">ตามพิกัดโครงการ</div></div>
            <div class="t">{{ weather.temp }}°</div>
          </div>
        </div>
        <div class="stage">
          <div class="seg">
            <button :class="{ on: mode === 'now' }" @click="mode = 'now'">ตอนนี้</button>
            <button :class="{ on: mode === 'today' }" @click="mode = 'today'">ทั้งวัน</button>
          </div>
          <div ref="host" class="three" />
          <div v-if="pos.solar" class="lab" :style="{ left: pos.solar.x + 'px', top: pos.solar.y + 'px' }"><i class="y" /><span>โซลาร์</span><b>{{ f1(mode === 'now' ? cur.solar : data?.today.solar) }} {{ unit }}</b></div>
          <div v-if="pos.home" class="lab" :style="{ left: pos.home.x + 'px', top: pos.home.y + 'px' }"><i class="v" /><span>บ้านใช้</span><b>{{ f1(mode === 'now' ? cur.load : data?.today.load) }} {{ unit }}</b></div>
          <div v-if="pos.grid" class="lab" :style="{ left: pos.grid.x + 'px', top: pos.grid.y + 'px' }">
            <i class="t" /><span>{{ flow.solarToGrid > flow.gridToHome ? 'ขายคืนการไฟฟ้า' : 'ซื้อจากการไฟฟ้า' }}</span>
            <b>{{ f1(flow.solarToGrid > flow.gridToHome ? flow.solarToGrid : flow.gridToHome) }} {{ unit }}</b>
          </div>
          <div v-if="pos.battery" class="lab off" :style="{ left: pos.battery.x + 'px', top: pos.battery.y + 'px' }"><i /><span>แบตเตอรี่</span><b>ยังไม่เชื่อมต่อ</b></div>
          <div v-if="pos.ev" class="lab off" :style="{ left: pos.ev.x + 'px', top: pos.ev.y + 'px' }"><i /><span>ชาร์จรถ EV</span><b>ยังไม่เชื่อมต่อ</b></div>
        </div>
      </section>

      <!-- โซลาร์วันนี้ -->
      <section class="solar card">
        <div class="sh"><span class="ic"><v-icon>mdi-solar-power-variant</v-icon></span><div><b>โซลาร์วันนี้</b><div class="small">ติดตั้ง {{ data?.house.solarKwp || 0 }} kWp</div></div>
          <span v-if="peakHour" class="peak">สูงสุด {{ f1(peakHour.solar) }} kW · {{ String(peakHour.hour).padStart(2, '0') }}:00</span></div>
        <div class="sbig">{{ f1(data?.today.solar) }}<small> kWh</small></div>
        <div class="srow">
          <span v-if="solarTarget" class="badge">{{ solarPct }}%</span>
          <span v-if="solarTarget" class="small">ของที่ควรได้วันนี้ (ประมาณ {{ f1(solarTarget) }} kWh)</span>
          <span v-else class="small">ยังไม่ได้ระบุขนาดแผงโซลาร์ของบ้าน</span>
        </div>
        <div class="bars">
          <span v-for="h in (data?.day.hourly || []).slice(6, 19)" :key="h.hour" :style="{ height: Math.max(4, (h.solar / Math.max(peakHour?.solar || 1, 0.1)) * 100) + '%' }" :class="{ now: h.hour === data?.hourNow }" />
        </div>
      </section>

      <!-- แบตเตอรี่ -->
      <section class="batt card">
        <div class="sh2"><span class="ic2"><v-icon>mdi-home-battery-outline</v-icon></span><div><b>แบตเตอรี่บ้าน</b><div class="muted small">สถานะการเก็บไฟ</div></div></div>
        <div class="bw">
          <svg viewBox="0 0 120 120" class="ring"><circle cx="60" cy="60" r="48" class="rbg" /><circle cx="60" cy="60" r="48" class="rfg" stroke-dasharray="0 302" /></svg>
          <div class="rt"><b>—</b><span class="muted small">ไม่มีข้อมูล</span></div>
          <div class="bt">
            <p class="muted small mb-2">ยังไม่ได้เชื่อมต่อแบตเตอรี่ของบ้านนี้</p>
            <p class="small">เมื่อติดตั้งแบตเตอรี่ (เช่น ระบบ Hybrid Inverter) และเชื่อมต่อกับหลังบ้าน จะเห็นเปอร์เซ็นต์ เวลาชาร์จเต็ม และไฟสำรองตอนไฟดับที่นี่</p>
          </div>
        </div>
      </section>

      <!-- ผลิต vs ใช้ -->
      <section class="chart card">
        <div class="ch"><div><b>ผลิต vs ใช้ไฟ</b><div class="muted small">วันนี้ · kWh รายชั่วโมง</div></div>
          <div class="lg"><span><i class="y" />โซลาร์</span><span><i class="v" />บ้านใช้</span></div></div>
        <svg :viewBox="`0 0 ${CW} ${CH}`" class="cv" preserveAspectRatio="none" role="img" aria-label="กราฟผลิตเทียบใช้ไฟรายชั่วโมงวันนี้">
          <defs>
            <linearGradient id="gs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb000" stop-opacity=".45" /><stop offset="1" stop-color="#ffb000" stop-opacity="0" /></linearGradient>
            <linearGradient id="gl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b82f6" stop-opacity=".25" /><stop offset="1" stop-color="#3b82f6" stop-opacity="0" /></linearGradient>
          </defs>
          <line v-for="t in chart.ticks" :key="t.v" x1="30" :x2="CW - 10" :y1="t.y" :y2="t.y" class="gridl" />
          <text v-for="t in chart.ticks" :key="'t' + t.v" x="4" :y="t.y + 4" class="ax">{{ t.v }}</text>
          <path :d="chart.loadArea" fill="url(#gl)" />
          <path :d="chart.solarArea" fill="url(#gs)" />
          <path :d="chart.loadLine" class="ll" />
          <path :d="chart.solarLine" class="sl" />
          <template v-if="data">
            <line :x1="chart.X(data.hourNow)" :x2="chart.X(data.hourNow)" y1="10" :y2="CH - 24" class="nowl" />
            <rect :x="chart.X(data.hourNow) - 20" y="2" width="40" height="16" rx="8" class="nowb" />
            <text :x="chart.X(data.hourNow)" y="14" class="nowt">ตอนนี้</text>
          </template>
          <text v-for="h in [0, 6, 12, 18, 23]" :key="'h' + h" :x="chart.X(h)" :y="CH - 6" class="ax mid">{{ String(h).padStart(2, '0') }}:00</text>
        </svg>
      </section>

      <!-- เงินที่ประหยัด -->
      <section class="save card">
        <div class="sh2"><span class="ic2 g"><v-icon>mdi-cash-sync</v-icon></span><div><b>ประหยัดได้</b><div class="muted small">เทียบกับไม่มีโซลาร์ (ประมาณ)</div></div></div>
        <div class="d-flex align-end justify-space-between mt-2">
          <div><div class="muted small">วันนี้</div><div class="money">{{ baht(savedToday) }}</div></div>
          <div class="text-right"><div class="small"><b>{{ baht(savedMonth) }}</b></div><div class="muted small">ทั้งเดือน (คาดการณ์)</div></div>
        </div>
        <svg v-if="sparkline" viewBox="0 0 200 60" class="spark" preserveAspectRatio="none"><path :d="sparkline" /></svg>
        <div class="d-flex justify-space-between mt-1">
          <div><div class="muted small">ลด CO₂ วันนี้</div><b>{{ f1(co2) }} กก.</b></div>
          <div class="text-right"><div class="muted small">เท่ากับปลูกต้นไม้</div><b>{{ Math.round(co2 * 365 / 21) }} ต้น/ปี</b></div>
        </div>
      </section>

      <!-- กิจกรรม -->
      <section class="act card">
        <div class="ch"><div><b>กิจกรรมล่าสุด <i class="live" /></b><div class="muted small">จากอุปกรณ์และระบบของบ้าน</div></div></div>
        <div v-if="!activity.length" class="muted small py-4">ยังไม่มีกิจกรรม</div>
        <div v-for="e in activity" :key="e._id" class="ar">
          <span class="ai"><v-icon size="18">{{ e.type.startsWith('energy') ? 'mdi-flash' : e.type.includes('geofence') ? 'mdi-map-marker' : e.type === 'mode_changed' ? 'mdi-shield-home' : 'mdi-bell-outline' }}</v-icon></span>
          <div class="grow"><div class="at">{{ e.label || e.type }}</div><div class="muted small">{{ [e.data?.member, e.data?.device, e.camera].filter(Boolean).join(' · ') }}</div></div>
          <span class="muted small">{{ timeAgo(e.at) }}</span>
        </div>
      </section>
    </div>
    <div v-if="data && !data.hasData" class="card mt-3 pa-4 muted">ยังไม่มีข้อมูลจากมิเตอร์/อินเวอร์เตอร์ของบ้านนี้ — เมื่อเชื่อมต่อแล้ว ตัวเลขและกราฟจะขึ้นอัตโนมัติ</div>
  </div>
</template>

<style scoped>
.wrap { max-width: 1500px; margin: 0 auto; }
.card { background: var(--glass); border: 1px solid var(--glass-border); border-radius: 24px; box-shadow: var(--glow); backdrop-filter: blur(18px); padding: 18px; }
.grid { display: grid; gap: 14px; grid-template-columns: minmax(0, 2.1fr) minmax(0, 1fr); grid-template-areas: 'hero solar' 'hero batt' 'chart save' 'chart act'; }
@media (min-width: 1280px) { .grid { grid-template-columns: minmax(0, 1.45fr) minmax(0, 0.75fr) minmax(0, 0.8fr); grid-template-areas: 'hero hero solar' 'hero hero batt' 'chart save act'; } }
@media (max-width: 959px) { .grid { grid-template-columns: 1fr; grid-template-areas: 'hero' 'solar' 'batt' 'chart' 'save' 'act'; } }
.hero { grid-area: hero; display: grid; grid-template-columns: minmax(220px, 0.8fr) minmax(0, 1.6fr); gap: 6px; padding: 18px 18px 18px 22px; overflow: hidden;
  background: radial-gradient(600px 400px at 70% 20%, rgba(255, 214, 120, 0.25), transparent 60%), linear-gradient(160deg, rgba(141, 216, 232, 0.18), rgba(var(--brand2-rgb), 0.16) 60%, rgba(255, 179, 107, 0.18)); }
@media (max-width: 760px) { .hero { grid-template-columns: 1fr; } }
.hero-text { display: flex; flex-direction: column; gap: 6px; z-index: 1; }
.pill { align-self: flex-start; display: inline-flex; gap: 6px; align-items: center; font-size: 12px; padding: 4px 10px; border-radius: 999px; background: rgba(var(--panel-rgb), 0.55); border: 1px solid var(--glass-border); }
h1 { font-size: 28px; line-height: 1.2; margin: 6px 0 0; }
.small { font-size: 12px; }
.big { font-size: 44px; font-weight: 800; line-height: 1; letter-spacing: -1px; }
.big small, .sbig small { font-size: 16px; font-weight: 600; opacity: 0.7; letter-spacing: 0; }
.chips { display: flex; gap: 6px; flex-wrap: wrap; }
.c { font-size: 12px; padding: 4px 10px; border-radius: 999px; background: rgba(var(--panel-rgb), 0.6); border: 1px solid var(--glass-border); }
.c.ok { color: var(--ok-text); }
.wx { margin-top: auto; display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 16px; background: rgba(var(--panel-rgb), 0.6); border: 1px solid var(--glass-border); max-width: 300px; }
.wx .t { margin-left: auto; font-size: 24px; font-weight: 700; }
.stage { position: relative; min-height: 360px; }
.three { position: absolute; inset: 0; }
.seg { position: absolute; top: 0; right: 0; z-index: 2; display: flex; padding: 3px; border-radius: 999px; background: rgba(var(--panel-rgb), 0.7); border: 1px solid var(--glass-border); }
.seg button { border: 0; background: transparent; color: var(--text); font: inherit; font-size: 13px; padding: 5px 12px; border-radius: 999px; cursor: pointer; }
.seg button.on { background: var(--text); color: rgb(var(--panel-rgb)); font-weight: 700; }
.lab { position: absolute; transform: translate(-50%, -100%); z-index: 2; display: grid; grid-template-columns: auto auto; column-gap: 6px; align-items: center; padding: 6px 10px; border-radius: 12px;
  background: rgba(var(--panel-rgb), 0.9); border: 1px solid var(--glass-border); box-shadow: 0 8px 20px -10px rgba(0, 0, 0, 0.4); font-size: 11px; white-space: nowrap; pointer-events: none; }
.lab span { text-transform: uppercase; opacity: 0.7; }
.lab b { grid-column: 2; font-size: 14px; }
.lab i { grid-row: span 2; width: 8px; height: 8px; border-radius: 50%; background: #9aa0b8; }
.lab.off { opacity: 0.7; }
@media (max-width: 600px) { .lab { padding: 4px 8px; font-size: 10px; } .lab b { font-size: 12px; } .stage { min-height: 300px; } }
i.y { background: #ffb000; } i.v { background: #3b82f6; } i.t { background: #22b8a6; }
.solar { grid-area: solar; background: linear-gradient(150deg, #ffd66b, #ffb000 70%, #ff9a3c); color: #2b1d00; border: 0; }
.solar .small { color: rgba(43, 29, 0, 0.75); }
.sh { display: flex; gap: 10px; align-items: center; }
.ic { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; background: #2b1d00; color: #ffd66b; }
.peak { margin-left: auto; font-size: 11px; padding: 4px 8px; border-radius: 999px; background: #2b1d00; color: #ffd66b; }
.sbig { font-size: 48px; font-weight: 800; line-height: 1.05; margin-top: 14px; letter-spacing: -1px; }
.srow { display: flex; align-items: center; gap: 8px; margin-top: 6px; }
.badge { font-size: 12px; font-weight: 700; padding: 2px 8px; border-radius: 8px; background: rgba(255, 255, 255, 0.6); }
.bars { display: flex; align-items: flex-end; gap: 4px; height: 56px; margin-top: 10px; }
.bars span { flex: 1; border-radius: 4px 4px 2px 2px; background: rgba(43, 29, 0, 0.75); }
.bars span.now { background: #fff; }
.batt { grid-area: batt; }
.sh2 { display: flex; gap: 10px; align-items: center; }
.ic2 { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; background: rgba(var(--brand-rgb), 0.2); color: var(--secondary); }
.ic2.g { background: rgba(46, 158, 104, 0.18); color: var(--ok-text); }
.bw { display: grid; grid-template-columns: 120px 1fr; gap: 14px; align-items: center; margin-top: 10px; position: relative; }
.ring { width: 120px; height: 120px; transform: rotate(-90deg); }
.rbg { fill: none; stroke: rgba(var(--text-rgb), 0.1); stroke-width: 12; }
.rfg { fill: none; stroke: #8b5cf6; stroke-width: 12; stroke-linecap: round; }
.rt { position: absolute; left: 0; top: 0; width: 120px; height: 120px; display: grid; place-content: center; text-align: center; }
.rt b { font-size: 26px; }
.chart { grid-area: chart; }
.ch { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
.lg { display: flex; gap: 12px; font-size: 12px; }
.lg span { display: inline-flex; align-items: center; gap: 4px; }
.lg i { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
.cv { width: 100%; height: 210px; margin-top: 8px; }
.gridl { stroke: rgba(var(--text-rgb), 0.08); }
.ax { font-size: 10px; fill: var(--muted); }
.ax.mid { text-anchor: middle; }
.sl { fill: none; stroke: #ffb000; stroke-width: 2.5; }
.ll { fill: none; stroke: #3b82f6; stroke-width: 2; stroke-dasharray: 0; }
.nowl { stroke: var(--text); stroke-dasharray: 3 3; opacity: 0.6; }
.nowb { fill: var(--text); }
.nowt { font-size: 10px; fill: rgb(var(--panel-rgb)); text-anchor: middle; font-weight: 700; }
.save { grid-area: save; }
.money { font-size: 34px; font-weight: 800; letter-spacing: -0.5px; }
.spark { width: 100%; height: 60px; margin: 8px 0; }
.spark path { fill: none; stroke: #2e9e68; stroke-width: 2.5; }
.act { grid-area: act; }
.live { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #2e9e68; margin-left: 4px; box-shadow: 0 0 0 3px rgba(46, 158, 104, 0.25); }
.ar { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-bottom: 1px solid rgba(var(--text-rgb), 0.06); }
.ai { width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; background: rgba(var(--brand-rgb), 0.16); color: var(--secondary); }
.at { font-size: 13px; font-weight: 600; }
.grow { flex: 1; min-width: 0; }
.demo { display: flex; gap: 6px; align-items: center; margin-bottom: 10px; padding: 8px 12px; border-radius: 12px; background: rgba(255, 179, 107, 0.16); color: var(--warn-text); font-size: 13px; }
.err { color: var(--bad-text); margin-bottom: 8px; }
</style>
