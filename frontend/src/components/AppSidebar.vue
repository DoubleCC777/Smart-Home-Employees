<script setup>
// แถบข้างแบบกระจก: ย่อเหลือไอคอน/ขยายเต็ม · ค้นหาเมนู (Ctrl+K) · กลุ่มเมนูย่อย · ไฮไลต์เลื่อนตามหน้า
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { avatarFor } from '../lib/avatar.js';

const props = defineProps({
  sections: Array, collapsed: Boolean, mobile: Boolean, open: Boolean, dark: Boolean,
  user: Object, roleLabel: String,
});
const emit = defineEmits(['update:collapsed', 'update:open', 'toggle-theme', 'logout']);
const route = useRoute(); const router = useRouter();

const mini = computed(() => props.collapsed && !props.mobile);
const q = ref('');
const searchEl = ref(null); const body = ref(null);
const groupsOpen = ref({});
const ind = ref({ top: 0, left: 10, width: 0, height: 0, show: false });
const tip = ref(null);

const isActive = (to, exact, also) => !!to && ((also && route.path.startsWith(also)) || (exact || to === '/' ? route.path === to : route.path === to || route.path.startsWith(`${to}/`)));
const childActive = (i) => (i.children || []).some((c) => isActive(c.to, c.exact));

// กรองเมนูตามคำค้น (รวมเมนูย่อย)
const filtered = computed(() => {
  const k = q.value.trim().toLowerCase();
  if (!k) return props.sections;
  return props.sections.map((s) => ({
    ...s,
    items: s.items.map((i) => {
      if (!i.children) return i.title.toLowerCase().includes(k) ? i : null;
      const kids = i.children.filter((c) => c.title.toLowerCase().includes(k));
      return i.title.toLowerCase().includes(k) ? i : kids.length ? { ...i, children: kids, forceOpen: true } : null;
    }).filter(Boolean),
  })).filter((s) => s.items.length);
});
const flat = computed(() => filtered.value.flatMap((s) => s.items.flatMap((i) => (i.children ? i.children : [i]))));
function isOpen(i) {
  if (i.forceOpen) return true;
  const v = groupsOpen.value[i.title];
  return v === undefined ? childActive(i) : v;
}

// เปิดได้ทีละกลุ่ม: เปิดกลุ่มไหน กลุ่มอื่นที่เปิดค้างไว้จะพับเก็บ
const groupTitles = () => (props.sections || []).flatMap((s) => s.items.filter((i) => i.children).map((i) => i.title));
function openOnly(title) { groupsOpen.value = Object.fromEntries(groupTitles().map((t) => [t, t === title])); }
// ไปหน้าในกลุ่มอื่น (เช่น กดแท็บด้านบน) -> เปิดกลุ่มนั้น พับกลุ่มอื่น · ไปหน้าที่ไม่อยู่ในกลุ่มไหน -> พับทุกกลุ่ม
watch(() => route.path, () => {
  const g = (props.sections || []).flatMap((s) => s.items).find((i) => i.children && childActive(i));
  if (!g) openOnly(null); else if (!isOpen(g)) openOnly(g.title);
});
// กลุ่มที่เมนูนี้อยู่ (ไม่มี = เมนูเดี่ยว)
const parentOf = (it) => (props.sections || []).flatMap((s) => s.items).find((g) => g.children?.includes(it));

function go(i) {
  if (i.children) {
    if (mini.value) { emit('update:collapsed', false); openOnly(i.title); return; }
    if (isOpen(i)) groupsOpen.value[i.title] = false; else openOnly(i.title);
    later(); return;
  }
  // กดเมนูเดี่ยว (ไม่อยู่ในกลุ่ม) -> พับกลุ่มที่เปิดค้างไว้ทั้งหมด · กดเมนูย่อย -> คงกลุ่มของมันไว้ กลุ่มอื่นพับ
  openOnly(parentOf(i)?.title ?? null);
  router.push(i.to);
  q.value = '';
  if (props.mobile) emit('update:open', false);
}
function onSearchEnter() { if (flat.value[0]) go(flat.value[0]); }
function focusSearch() {
  if (props.mobile) emit('update:open', true);
  else if (props.collapsed) emit('update:collapsed', false);
  setTimeout(() => searchEl.value?.focus(), props.collapsed ? 360 : 30);
}
defineExpose({ focusSearch });

// อัตราย่อของหน้าเว็บ (ตั้งใน style.css จอคอมย่อเหลือ 0.8) — ตำแหน่งที่วัดจากจอเป็นขนาดหลังย่อแล้ว ต้องหารกลับก่อนนำไปวาง
const uiZoom = () => parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
// ไฮไลต์ที่เลื่อนไปยังเมนูที่เลือก
function measure() {
  const b = body.value; if (!b) return;
  const el = b.querySelector('.sb-item.active');
  if (!el) { ind.value = { ...ind.value, show: false }; return; }
  const br = b.getBoundingClientRect(); const r = el.getBoundingClientRect(); const z = uiZoom();
  ind.value = { top: (r.top - br.top) / z + b.scrollTop, left: (r.left - br.left) / z, width: r.width / z, height: r.height / z, show: true };
}
let t1; let t2;
function later() { nextTick(measure); clearTimeout(t1); clearTimeout(t2); t1 = setTimeout(measure, 220); t2 = setTimeout(measure, 460); }
watch(() => [route.path, props.collapsed, props.open, q.value, props.sections], later, { deep: true });
onMounted(() => { later(); window.addEventListener('resize', later); });
onBeforeUnmount(() => window.removeEventListener('resize', later));

// คำอธิบายเมื่อชี้ไอคอนตอนย่อ
function showTip(e, text) {
  if (!mini.value) return;
  const r = e.currentTarget.getBoundingClientRect(); const z = uiZoom();
  tip.value = { text, x: r.right / z + 14, y: (r.top + r.height / 2) / z };
}
const hideTip = () => { tip.value = null; };
watch(mini, hideTip);
const initial = computed(() => (props.user?.name || '?').replace(/^คุณ/, '').trim()[0] || '?');
</script>

<template>
  <div v-if="mobile && open" class="sb-scrim" @click="emit('update:open', false)" />
  <aside class="sb no-print" :class="{ collapsed: mini, mobile, open }" :style="{ '--sb-w': mini ? '76px' : '268px' }">
    <button v-if="!mobile" class="sb-toggle" :aria-label="mini ? 'ขยายแถบเมนู' : 'ย่อแถบเมนู'" @click="emit('update:collapsed', !collapsed)">
      <v-icon icon="mdi-chevron-left" size="16" />
    </button>
    <div class="sb-head">
      <div class="sb-logo"><v-icon icon="mdi-home-lightning-bolt" size="20" /></div>
      <div class="sb-brand"><b>Smart Home</b><small>3 in 1 · กล้อง · ไฟฟ้า · บ้าน</small></div>
      <v-spacer />
      <v-btn v-if="mobile" icon="mdi-close" variant="text" size="small" @click="emit('update:open', false)" />
    </div>

    <label class="sb-search" @click="mini && focusSearch()" @mouseenter="showTip($event, 'ค้นหาเมนู (Ctrl+K)')" @mouseleave="hideTip">
      <v-icon icon="mdi-magnify" size="18" />
      <input ref="searchEl" v-model="q" type="search" name="menu-search" autocomplete="off" autocorrect="off" spellcheck="false" data-lpignore="true" data-1p-ignore data-bwignore data-form-type="other" placeholder="ค้นหาเมนู" @keydown.enter="onSearchEnter" @keydown.esc="q = ''; searchEl.blur()" />
      <kbd>Ctrl K</kbd>
    </label>

    <nav ref="body" class="sb-body" @scroll="hideTip">
      <div class="sb-ind" :style="{ top: `${ind.top}px`, left: `${ind.left}px`, width: `${ind.width}px`, height: `${ind.height}px`, opacity: ind.show ? 1 : 0 }" />
      <template v-for="s in filtered" :key="s.title">
        <div class="sb-sec">{{ s.title }}</div>
        <template v-for="i in s.items" :key="i.title">
          <a class="sb-item" :class="{ active: i.children ? (mini && childActive(i)) : isActive(i.to, i.exact, i.also) }" :href="i.to || undefined"
             @click.prevent="go(i)" @mouseenter="showTip($event, i.title)" @mouseleave="hideTip">
            <span class="ico-wrap"><v-icon :icon="i.icon" size="20" /><span v-if="i.count && mini" class="pip" /></span>
            <span class="lbl">{{ i.title }}</span>
            <span v-if="i.count" class="cnt" :class="{ hot: i.hot }">{{ i.count > 99 ? '99+' : i.count }}</span>
            <span v-else-if="i.dot" class="dot" />
            <v-icon v-if="i.children" icon="mdi-chevron-down" size="16" class="chev" :class="{ open: isOpen(i) }" />
          </a>
          <v-expand-transition>
            <div v-if="i.children && !mini && isOpen(i)" class="sb-sub">
              <a v-for="c in i.children" :key="c.to" class="sb-item" :class="{ active: isActive(c.to, c.exact) }" :href="c.to" @click.prevent="go(c)">
                <span class="sdot" :style="{ background: c.color }" />
                <span class="lbl">{{ c.title }}</span>
              </a>
            </div>
          </v-expand-transition>
        </template>
      </template>
      <div v-if="!filtered.length" class="sb-empty">ไม่พบเมนู “{{ q }}”</div>
    </nav>

    <div class="sb-foot">
      <div class="sb-row" role="switch" :aria-checked="dark" @click="emit('toggle-theme')" @mouseenter="showTip($event, dark ? 'โหมดกลางวัน' : 'โหมดกลางคืน')" @mouseleave="hideTip">
        <v-icon :icon="dark ? 'mdi-weather-night' : 'mdi-white-balance-sunny'" size="20" style="opacity:.75" />
        <span class="txt" style="flex:1">โหมดกลางคืน</span>
        <span class="sw" :class="{ on: dark }" />
      </div>
      <v-menu location="top start" offset="8">
        <template #activator="{ props: p }">
          <div v-bind="p" class="sb-user">
            <div class="av online"><img v-if="avatarFor(user)" :src="avatarFor(user)" alt="" class="av-img" /><template v-else>{{ initial }}</template></div>
            <div class="txt"><b>{{ user?.name }}</b><small>{{ user?.email }}</small></div>
            <v-icon icon="mdi-unfold-more-horizontal" size="18" class="txt" style="flex:none;opacity:.5" />
          </div>
        </template>
        <v-list density="compact" min-width="230">
          <v-list-item :title="user?.name" :subtitle="roleLabel" />
          <v-divider class="my-1" />
          <v-list-item to="/account" prepend-icon="mdi-account-cog-outline" title="บัญชีของฉัน" rounded="lg" />
          <v-list-item prepend-icon="mdi-logout" title="ออกจากระบบ" rounded="lg" @click="emit('logout')" />
        </v-list>
      </v-menu>
    </div>
  </aside>
  <Teleport to="body"><div v-if="tip" class="sb-tip" :style="{ left: `${tip.x}px`, top: `${tip.y}px`, transform: 'translateY(-50%)' }">{{ tip.text }}</div></Teleport>
</template>
