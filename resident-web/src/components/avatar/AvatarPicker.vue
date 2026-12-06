<script setup lang="ts">
import { AVATAR_PRESETS } from '@/components/dollhouse/avatar';
import { useAvatarStore } from '@/stores/avatar';
import AvatarPreview from './AvatarPreview.vue';

// เลือกตัวละครประจำตัว — แสดงในบ้าน 3D หน้าแรก (คลิกห้องให้เดินไป · พิมพ์สั่งให้เปิด/ปิดไฟ)
const av = useAvatarStore();
const SHIRTS = ['#ff7a45', '#f4f1ea', '#2f9e8f', '#4a6cf7', '#e2b93b', '#d64558', '#1f1f24'];
const SKINS = ['#f6d2b8', '#f2c7a5', '#e8b48f', '#d9a47c', '#c98e66', '#8d5b3e'];
const HAIRS = ['#1c1410', '#3a2418', '#7a4a2a', '#c9a26b', '#d9d6d0', '#ff6b35'];
</script>

<template>
  <div>
    <div class="d-flex align-center justify-space-between mb-2">
      <div class="st mb-0">ตัวละครของฉัน (Avatar)</div>
      <v-switch :model-value="av.on" color="primary" inset hide-details density="compact" aria-label="แสดงตัวละครในบ้าน" @update:model-value="av.setOn(!!$event)" />
    </div>
    <div class="muted text-body-2 mb-3">แสดงในบ้าน 3D หน้าแรก — แตะห้องให้เดินไป หรือพิมพ์สั่ง เช่น "เปิดไฟห้องนอน"</div>
    <div class="row">
      <div class="big"><AvatarPreview :s="av.style" :size="96" /></div>
      <div class="presets">
        <button v-for="p in AVATAR_PRESETS" :key="p.key" class="pre" :class="{ on: av.presetKey === p.key }" :aria-label="p.label" :title="p.label" @click="av.setStyle(p.style)">
          <AvatarPreview :s="p.style" :size="40" />
        </button>
      </div>
    </div>
    <div class="lbl">เสื้อ</div>
    <div class="sw"><button v-for="c in SHIRTS" :key="c" :style="{ background: c }" :class="{ on: av.style.shirt === c }" :aria-label="`สีเสื้อ ${c}`" @click="av.setStyle({ shirt: c })" /></div>
    <div class="lbl">ผิว</div>
    <div class="sw"><button v-for="c in SKINS" :key="c" :style="{ background: c }" :class="{ on: av.style.skin === c }" :aria-label="`สีผิว ${c}`" @click="av.setStyle({ skin: c })" /></div>
    <div class="lbl">ผม</div>
    <div class="sw">
      <button v-for="c in HAIRS" :key="c" :style="{ background: c }" :class="{ on: av.style.hair === c }" :aria-label="`สีผม ${c}`" @click="av.setStyle({ hair: c })" />
      <select :value="av.style.hairStyle" class="hs" aria-label="ทรงผม" @change="av.setStyle({ hairStyle: ($event.target as HTMLSelectElement).value as never })">
        <option value="short">ผมสั้น</option><option value="long">ผมยาว</option><option value="bun">มวยผม</option><option value="cap">หมวกแก๊ป</option><option value="bald">ไม่มีผม</option>
      </select>
    </div>
  </div>
</template>

<style scoped>
.st { font-weight: 700; color: var(--secondary); }
.row { display: flex; gap: 14px; align-items: center; }
.big { width: 110px; height: 130px; flex: none; display: grid; place-items: center; border-radius: 22px; background: rgba(var(--text-rgb), 0.06); border: 1px solid var(--glass-border); }
.presets { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; flex: 1; }
.pre { height: 62px; border-radius: 16px; border: 1px solid var(--glass-border); background: rgba(var(--text-rgb), 0.04); display: grid; place-items: center; cursor: pointer; }
.pre.on { border-color: rgba(var(--brand2-rgb), .9); box-shadow: 0 0 0 3px rgba(var(--brand-rgb), .25); }
.lbl { font-size: 13px; color: var(--muted); margin: 12px 0 6px; }
.sw { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.sw button { width: 30px; height: 30px; border-radius: 50%; border: 2px solid rgba(255, 255, 255, .35); cursor: pointer; }
.sw button.on { outline: 3px solid rgba(var(--brand2-rgb), .9); outline-offset: 2px; }
.hs { margin-left: 6px; background: var(--field); color: var(--text); border: 1px solid var(--field-border); border-radius: 12px; padding: 6px 10px; font: inherit; font-size: 13px; }
</style>
