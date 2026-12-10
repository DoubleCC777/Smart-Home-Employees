<script setup>
import { computed, ref, watch, nextTick, onMounted, onBeforeUnmount } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useDisplay, useTheme } from 'vuetify';
import { auth, session, get, post } from './api.js';
import { avatarFor } from './lib/avatar.js';
import { ROLE, HOUSE_ROLE, ago, eventStyle } from './lib/format.js';
import { toast } from './lib/toast.js';
import { applyTheme } from './lib/theme.js';
import { canInstall, installed, isIOS, promptInstall } from './lib/install.js';
import AppSidebar from './components/AppSidebar.vue';

const router = useRouter();
const route = useRoute();
const { mdAndUp, lgAndUp } = useDisplay();
const vtheme = useTheme();
const dark = computed(() => vtheme.global.current.value.dark);
const toggleTheme = () => applyTheme(vtheme, dark.value ? 'light' : 'dark');

const role = computed(() => auth.user?.platform_role);
// ป้ายบทบาทที่มุมขวาบน/เมนูผู้ใช้: แอดมิน · นิติบุคคล · ผู้ใช้ทั่วไปแสดงสิทธิ์ในบ้าน (เจ้าของบ้าน > ลูกบ้าน > ผู้เข้าชั่วคราว)
const houseRole = ref(null);
// เจ้าของบ้าน (ทุกบทบาทระบบ) เห็นเมนู "ใบแจ้งหนี้" ในหมวดส่วนตัว + ตัวเลขบิลรอชำระ
const ownsHouse = ref(false); const billsDue = ref(0);
async function loadHouseRole() {
  houseRole.value = null; ownsHouse.value = false; billsDue.value = 0;
  if (!auth.token) return;
  try {
    const hs = (await get('/me/houses')).filter((h) => h.status === 'active');
    // บัญชีแอดมิน (ให้พนักงานใช้) ไม่มีค่าใช้จ่าย -> ไม่มีเมนู/แท็บ ใบแจ้งหนี้
    ownsHouse.value = role.value !== 'admin' && hs.some((h) => h.role === 'owner');
    if (ownsHouse.value) billsDue.value = (await get('/me/invoices')).filter((i) => ['issued', 'overdue'].includes(i.status)).length;
    if (role.value !== 'user') return;
    houseRole.value = ['owner', 'member', 'guest'].find((r) => hs.some((h) => h.role === r)) || null;
  } catch { /* ใช้ป้ายเดิม */ }
}
watch(() => auth.token, loadHouseRole, { immediate: true });
const roleLabel = computed(() => (role.value === 'developer' ? 'นิติบุคคล' : role.value === 'user' && houseRole.value ? HOUSE_ROLE[houseRole.value] : ROLE[role.value]));
const loggedIn = computed(() => !!auth.token);
const bare = computed(() => route.meta.bare);
const mobile = computed(() => !mdAndUp.value);

// สถานะแถบข้าง (จำว่าย่อหรือขยาย)
const collapsed = ref(localStorage.getItem('sh-sb') === 'mini');
watch(collapsed, (v) => localStorage.setItem('sh-sb', v ? 'mini' : 'full'));
const drawerOpen = ref(false);
const sidebar = ref(null);
const padLeft = computed(() => (mobile.value ? 0 : (collapsed.value ? 76 : 268) + 24));

// ตัวเลขบนเมนูแอดมิน (ค้างชำระ / ออฟไลน์ / คำขอรออนุมัติ)
const counts = ref({});
async function loadCounts() {
  if (!['admin', 'developer'].includes(role.value)) return;
  // คำขอเปิดใช้งานเว็บลูกบ้านที่รออนุมัติ (แอดมิน + นิติบุคคล)
  try { const a = await get('/manage/resident-activations/pending'); counts.value = { ...counts.value, activations: a.pending || 0 }; } catch { /* เงียบ */ }
  if (role.value !== 'admin') return;
  try { const s = await get('/admin/stats'); counts.value = { ...counts.value, overdue: s.invoices?.overdue?.n || 0, offline: s.devicesOffline || 0, pending: s.pendingRequests || 0 }; } catch { /* เงียบ */ }
}

const sections = computed(() => {
  const me = { title: 'ส่วนตัว', items: [
    // แอดมินไม่มีเมนู บ้านของฉัน (ผู้ใช้ทั่วไป/นิติบุคคลยังมี)
    ...(role.value === 'admin' ? [] : [{ title: 'บ้านของฉัน', icon: 'mdi-home-variant-outline', to: '/', exact: true, also: '/house/' }]),
    ...(role.value === 'admin' ? [] : [{ title: 'ลูกบ้าน', icon: 'mdi-account-multiple-outline', to: '/household' }]),
    { title: 'กล่องแจ้งเตือน', icon: 'mdi-bell-outline', to: '/inbox', count: unread.value, hot: true },
    ...(ownsHouse.value ? [{ title: 'ใบแจ้งหนี้', icon: 'mdi-receipt-text-outline', to: '/bills', count: billsDue.value, hot: true }] : []),
    { title: 'บัญชีและช่องทางแจ้งเตือน', icon: 'mdi-account-cog-outline', to: '/account' },
  ] };
  if (role.value === 'admin') {
    return [
      { title: 'ภาพรวม', items: [{ title: 'แดชบอร์ด', icon: 'mdi-view-grid-outline', to: '/admin', exact: true }] },
      { title: 'ขั้นที่ 1 · ตั้งค่า', items: [{ title: 'ตั้งค่าระบบ', icon: 'mdi-cog-outline', children: [
        { title: 'ข้อมูลบริษัท / ค่าไฟ', to: '/admin/settings', color: '#22c55e' },
        { title: 'แพ็กเกจและราคา', to: '/admin/packages', color: '#f59e0b' },
        { title: 'LINE / Push / ข้อความ', to: '/admin/notifications', color: '#8b5cf6' },
      ] }] },
      { title: 'ขั้นที่ 2–3 · ติดตั้ง', items: [
        // รวม "โครงการ" กับ "บ้านทั้งหมด" ไว้ในเมนูพับเดียวกัน
        { title: 'โครงการและบ้าน', icon: 'mdi-home-city-outline', children: [
          { title: 'โครงการ', to: '/manage/projects', color: '#3b82f6' },
          { title: 'บ้านทั้งหมด', to: '/manage/houses', color: '#ff7a45' },
        ] },
        // ลูกค้าธุรกิจ: รวม "บริษัทและโรงงาน" กับ "โรงแรมและคอนโด" ไว้ในเมนูพับเดียวกัน
        { title: 'ธุรกิจและอาคาร', icon: 'mdi-domain', children: [
          { title: 'บริษัทและโรงงาน', to: '/manage/companies', color: '#14b8a6' },
          { title: 'โรงแรมและคอนโด', to: '/manage/hotels', color: '#ec4899' },
        ] },
        { title: 'อุปกรณ์ทั้งระบบ', icon: 'mdi-cctv', to: '/manage/devices', count: counts.value.offline },
      ] },
      { title: 'ขั้นที่ 4–5 · ลูกค้า', items: [
        { title: 'คำขอเปิดใช้งานลูกบ้าน', icon: 'mdi-account-check-outline', to: '/manage/activations', count: counts.value.activations, hot: true },
        { title: 'ผู้ใช้และสิทธิ์', icon: 'mdi-account-multiple-outline', to: '/admin/users', dot: counts.value.pending > 0 },
        { title: 'ใบแจ้งหนี้และรับชำระ', icon: 'mdi-receipt-text-outline', to: '/admin/billing', count: counts.value.overdue, hot: true },
      ] },
      { title: 'ตรวจสอบ', items: [{ title: 'Audit log', icon: 'mdi-clipboard-text-clock-outline', to: '/admin/audit' }, { title: 'คำขอข้อมูลส่วนบุคคล', icon: 'mdi-shield-account-outline', to: '/admin/privacy' }] },
      me,
    ];
  }
  if (role.value === 'developer') {
    return [{ title: 'นิติบุคคล / ผู้พัฒนา', items: [
      { title: 'โครงการ', icon: 'mdi-office-building-outline', to: '/manage/projects' },
      { title: 'บ้านทั้งหมด', icon: 'mdi-home-group', to: '/manage/houses' },
      { title: 'อุปกรณ์', icon: 'mdi-cctv', to: '/manage/devices' },
      { title: 'คำขอเปิดใช้งานลูกบ้าน', icon: 'mdi-account-check-outline', to: '/manage/activations', count: counts.value.activations, hot: true },
    ] }, me];
  }
  return [me];
});

// แท็บด่วนด้านบน (แบบเม็ดยา)
const tabs = computed(() => {
  if (role.value === 'admin') return [['ภาพรวม', '/admin'], ['โครงการ', '/manage/projects'], ['บ้าน', '/manage/houses'],
    // ธุรกิจ = บริษัทและโรงงาน · อาคาร = โรงแรมและคอนโด (ไฮไลต์ทั้งหน้ารายการ หน้ากรองประเภท และหน้ารายละเอียดข้างใน)
    ['ธุรกิจ', '/manage/companies'], ['อาคาร', '/manage/hotels'],
    ['อุปกรณ์', '/manage/devices'], ['ผู้ใช้', '/admin/users'], ['การเงิน', '/admin/billing']];
  if (role.value === 'developer') return [['โครงการ', '/manage/projects'], ['บ้าน', '/manage/houses'], ['อุปกรณ์', '/manage/devices'], ['คำขอเปิดใช้งาน', '/manage/activations'], ['บ้านของฉัน', '/']];
  return [['บ้านของฉัน', '/'], ['แจ้งเตือน', '/inbox'], ...(ownsHouse.value ? [['ใบแจ้งหนี้', '/bills']] : []), ['บัญชี', '/account']];
});
// แท็บที่มี ?kind= (บริษัท/โรงงาน/โรงแรม/คอนโด): ต้องตรงทั้งหน้าและประเภท
const tabActive = (to) => {
  const [path, qs] = to.split('?');
  if (!qs) return tabActivePath(path);
  return tabActivePath(path) && route.query.kind === new URLSearchParams(qs).get('kind');
};
const tabActivePath = (to) => (to === '/' ? route.path === '/' || route.path.startsWith('/house/') : to === '/admin' ? route.path === to : route.path === to || route.path.startsWith(`${to}/`));
const pillbar = ref(null);
const pind = ref({ left: 0, width: 0, show: false });
function measurePill() {
  const el = pillbar.value?.querySelector('.pi.active');
  pind.value = el ? { left: el.offsetLeft, width: el.offsetWidth, show: true } : { ...pind.value, show: false };
}

// กระดิ่งแจ้งเตือน: ดึงจำนวนที่ยังไม่อ่านทุก 20 วินาที
const unread = ref(0);
const latest = ref([]);
let timer; let timer2;
async function poll() {
  if (!auth.token) return;
  try { unread.value = (await get('/me/inbox/unread')).unread; } catch { /* เงียบ */ }
}
async function openBell() { try { latest.value = (await get('/me/inbox', { limit: 6 })).items; } catch { latest.value = []; } }
async function readAll() { unread.value = (await post('/me/inbox/read')).unread; latest.value = latest.value.map((n) => ({ ...n, readAt: new Date() })); }

function onKey(e) {
  // (ช่องค้นหาเมนูถูกเอาออกแล้ว — ไม่มีปุ่มลัด Ctrl+K)
}
onMounted(() => {
  poll(); loadCounts(); timer = setInterval(poll, 20000); timer2 = setInterval(loadCounts, 30000);
  window.addEventListener('keydown', onKey); window.addEventListener('resize', measurePill);
  nextTick(measurePill); setTimeout(measurePill, 400);
});
onBeforeUnmount(() => { clearInterval(timer); clearInterval(timer2); window.removeEventListener('keydown', onKey); window.removeEventListener('resize', measurePill); });
watch(() => route.fullPath, () => { poll(); loadCounts(); drawerOpen.value = false; nextTick(measurePill); });
watch([lgAndUp, role, loggedIn], () => { loadCounts(); nextTick(measurePill); setTimeout(measurePill, 300); });
const logout = () => { session.clear(); router.push('/login'); };

// ----- โหมดแอปบนมือถือ -----
const bottomNav = computed(() => mobile.value && loggedIn.value && !bare.value && role.value !== 'admin' && role.value !== 'developer');
const NAV = [['/', 'บ้าน', 'mdi-home-variant-outline'], ['/inbox', 'แจ้งเตือน', 'mdi-bell-outline'], ['/household', 'ลูกบ้าน', 'mdi-account-group-outline'], ['/account', 'บัญชี', 'mdi-account-circle-outline']];
const navValue = computed(() => (route.path.startsWith('/house/') ? '/' : NAV.find(([to]) => to !== '/' && route.path.startsWith(to))?.[0] ?? (route.path === '/' ? '/' : null)));
const online = ref(navigator.onLine);
const setOnline = () => { online.value = navigator.onLine; };
onMounted(() => { window.addEventListener('online', setOnline); window.addEventListener('offline', setOnline); });
onBeforeUnmount(() => { window.removeEventListener('online', setOnline); window.removeEventListener('offline', setOnline); });
const installDismissed = ref(localStorage.getItem('sh-install-dismissed') === '1');
const showInstall = computed(() => mobile.value && loggedIn.value && !bare.value && !installed.value && !installDismissed.value && (canInstall.value || isIOS()));
const dismissInstall = () => { installDismissed.value = true; localStorage.setItem('sh-install-dismissed', '1'); };

// PDPA: ต้องรับทราบนโยบายความเป็นส่วนตัวก่อนใช้งาน
const consent = ref(null); const ack = ref(false); const allowLoc = ref(false); const consentBusy = ref(false);
async function loadConsent() {
  if (!auth.token || bare.value) return;
  try { const c = await get('/me/consents'); consent.value = c; allowLoc.value = c.location; } catch { /* ไม่บล็อกการใช้งานถ้าโหลดไม่ได้ */ }
}
async function acceptConsent() {
  consentBusy.value = true;
  try { consent.value = await post('/me/consents', { privacy: true, location: allowLoc.value }); ack.value = false; } catch (e) { toast.err(e); } finally { consentBusy.value = false; }
}
watch([() => auth.token, bare], loadConsent, { immediate: true });
const initial = computed(() => (auth.user?.name || '?').replace(/^คุณ/, '').trim()[0] || '?');
</script>

<template>
  <v-app>
    <div class="bg-scene no-print" />
    <AppSidebar v-if="loggedIn && !bare" ref="sidebar" v-model:collapsed="collapsed" v-model:open="drawerOpen" :sections="sections" :mobile="mobile"
      :dark="dark" :user="auth.user" :role-label="roleLabel" @toggle-theme="toggleTheme" @logout="logout" />

    <v-main>
      <div class="content" :class="{ 'has-bottomnav': bottomNav }" :style="{ paddingLeft: bare ? 0 : `${padLeft}px` }">
        <div v-if="!online" class="offline-bar no-print" role="status"><v-icon icon="mdi-wifi-off" size="16" /> ออฟไลน์อยู่ — ข้อมูลอาจไม่เป็นปัจจุบัน</div>
        <v-container fluid :class="bare ? 'pa-0' : 'px-4 px-md-8 pb-10 pt-0'" style="max-width:1640px">
          <header v-if="loggedIn && !bare" class="tb no-print">
            <v-btn v-if="mobile" icon="mdi-menu" variant="text" aria-label="เมนู" @click="drawerOpen = true" />
            <div v-if="mobile" class="sb-logo tb-logo" style="width:34px;height:34px"><v-icon icon="mdi-home-lightning-bolt" size="18" /></div>
            <nav v-if="lgAndUp" ref="pillbar" class="pillbar">
              <span class="pill-ind" :style="{ left: `${pind.left}px`, width: `${pind.width}px`, opacity: pind.show ? 1 : 0 }" />
              <router-link v-for="[t, to] in tabs" :key="to" :to="to" class="pi" :class="{ active: tabActive(to) }">{{ t }}</router-link>
            </nav>
            <v-spacer />
            <div class="icongroup">
              <v-menu location="bottom end" offset="10" :close-on-content-click="false" @update:model-value="(v) => v && openBell()">
                <template #activator="{ props }">
                  <v-btn v-bind="props" icon variant="text" size="small" aria-label="การแจ้งเตือน">
                    <v-badge :model-value="unread > 0" :content="unread > 99 ? '99+' : unread" color="primary" offset-x="-2" offset-y="-2"><v-icon icon="mdi-bell-outline" size="20" /></v-badge>
                  </v-btn>
                </template>
                <v-card width="380" class="pa-3">
                  <div class="d-flex align-center px-2 py-1">
                    <div class="font-weight-bold mr-auto">การแจ้งเตือน</div>
                    <v-btn size="small" variant="text" :disabled="!unread" @click="readAll">อ่านทั้งหมด</v-btn>
                  </div>
                  <v-list density="compact">
                    <v-list-item v-for="n in latest" :key="n._id" :to="n.houseId ? `/house/${n.houseId}/events` : '/inbox'" rounded="lg">
                      <template #prepend><v-icon :icon="eventStyle(n.type).icon" :color="eventStyle(n.type).color" /></template>
                      <v-list-item-title :class="{ 'font-weight-bold': !n.readAt }" class="text-body-2">{{ n.title }}</v-list-item-title>
                      <v-list-item-subtitle class="text-caption">{{ ago(n.at) }}</v-list-item-subtitle>
                    </v-list-item>
                    <div v-if="!latest.length" class="text-center text-caption pa-4 muted">ไม่มีการแจ้งเตือน</div>
                  </v-list>
                  <v-btn block variant="flat" class="btn-ink mt-1" to="/inbox">ดูทั้งหมด</v-btn>
                </v-card>
              </v-menu>
              <v-btn icon variant="text" size="small" :aria-label="dark ? 'โหมดกลางวัน' : 'โหมดกลางคืน'" @click="toggleTheme">
                <v-icon :icon="dark ? 'mdi-white-balance-sunny' : 'mdi-moon-waning-crescent'" size="20" />
              </v-btn>            </div>
            <v-menu location="bottom end" offset="10">
              <template #activator="{ props }">
                <div v-bind="props" class="userpill">
                  <div class="av online" style="width:34px;height:34px"><img v-if="avatarFor(auth.user)" :src="avatarFor(auth.user)" alt="" class="av-img" /><template v-else>{{ initial }}</template></div>
                  <div v-if="mdAndUp" class="txt"><b>{{ auth.user?.name }}</b><small>{{ roleLabel }}</small></div>
                  <v-icon v-if="mdAndUp" icon="mdi-chevron-down" size="18" class="muted" />
                </div>
              </template>
              <v-list density="compact" min-width="230">
                <v-list-item :title="auth.user?.name" :subtitle="auth.user?.email" />
                <v-divider class="my-1" />
                <v-list-item to="/account" prepend-icon="mdi-account-cog-outline" title="บัญชีของฉัน" rounded="lg" />
                <v-list-item prepend-icon="mdi-logout" title="ออกจากระบบ" rounded="lg" @click="logout" />
              </v-list>
            </v-menu>
          </header>

          <v-card v-if="showInstall" class="pa-3 mb-3 d-flex align-center ga-3 no-print" variant="tonal" color="primary">
            <v-icon icon="mdi-cellphone-arrow-down" size="28" />
            <div class="mr-auto text-body-2" style="line-height:1.4"><b>ติดตั้งแอปไว้บนหน้าจอหลัก</b><br /><span v-if="canInstall">เปิดเร็วขึ้น เต็มจอ และรับแจ้งเตือนได้ดีขึ้น</span><span v-else>ใน Safari แตะปุ่มแชร์ <v-icon icon="mdi-export-variant" size="14" /> แล้วเลือก "เพิ่มลงในหน้าจอโฮม"</span></div>
            <v-btn v-if="canInstall" size="small" color="primary" variant="flat" @click="promptInstall">ติดตั้ง</v-btn>
            <v-btn icon="mdi-close" size="x-small" variant="text" aria-label="ปิด" @click="dismissInstall" />
          </v-card>
          <v-alert v-if="loggedIn && !bare && auth.user?.must_change_password && route.path !== '/account'" type="warning" variant="tonal" class="mb-4" density="compact" rounded="xl">
            บัญชีนี้ใช้รหัสผ่านชั่วคราว กรุณา <router-link to="/account">เปลี่ยนรหัสผ่าน</router-link>
          </v-alert>
          <router-view v-slot="{ Component }">
            <transition name="page" mode="out-in">
              <component :is="Component" :key="route.params.id || route.path.split('/').slice(0, 3).join('/')" />
            </transition>
          </router-view>
        </v-container>
      </div>
    </v-main>
    <v-dialog :model-value="!!(loggedIn && !bare && consent?.needsPrivacy)" persistent max-width="520">
      <v-card class="pa-6">
        <div class="text-h6 font-weight-bold mb-2"><v-icon icon="mdi-shield-account-outline" color="primary" class="mr-1" />ความเป็นส่วนตัวของคุณ</div>
        <p class="text-body-2 mb-3" style="line-height:1.7">ระบบนี้เก็บข้อมูลบัญชี ภาพและเหตุการณ์จากกล้องที่บ้าน และข้อมูลการใช้พลังงาน เพื่อให้บริการบ้านอัจฉริยะ ผู้ดูแลระบบไม่เห็นภาพ วิดีโอ หรือตำแหน่งของคุณ คุณขอสำเนาหรือขอลบข้อมูลได้ตลอดเวลา</p>
        <v-checkbox v-model="ack" hide-details density="compact"><template #label><span class="text-body-2">ข้าพเจ้ารับทราบ<a href="/privacy" target="_blank" class="mx-1" @click.stop>นโยบายความเป็นส่วนตัว</a>*</span></template></v-checkbox>
        <v-checkbox v-model="allowLoc" hide-details density="compact" label="ยินยอมให้ใช้ตำแหน่งจากมือถือ เพื่อเปิด-ปิดโหมดรักษาความปลอดภัยอัตโนมัติ (ไม่บังคับ เปลี่ยนใจได้ภายหลัง)" />
        <div class="d-flex justify-end ga-2 mt-4"><v-btn variant="text" @click="logout">ออกจากระบบ</v-btn><v-btn color="primary" variant="elevated" :disabled="!ack" :loading="consentBusy" @click="acceptConsent">ยอมรับและใช้งานต่อ</v-btn></div>
      </v-card>
    </v-dialog>
    <v-bottom-navigation v-if="bottomNav" :model-value="navValue" color="primary" grow class="app-bottomnav no-print" :height="60">
      <v-btn v-for="[to, label, icon] in NAV" :key="to" :value="to" :to="to">
        <v-badge v-if="to === '/inbox' && unread > 0" :content="unread > 99 ? '99+' : unread" color="primary" offset-x="-2" offset-y="-2"><v-icon :icon="icon" /></v-badge>
        <v-icon v-else :icon="icon" />
        <span>{{ label }}</span>
      </v-btn>
    </v-bottom-navigation>
    <v-snackbar v-model="toast.show" :color="toast.color" timeout="3500" location="bottom right" rounded="xl">{{ toast.text }}</v-snackbar>
  </v-app>
</template>
