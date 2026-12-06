<script setup lang="ts">
import type { AvatarStyle } from '@/components/dollhouse/avatar';
// ภาพตัวอย่างตัวละครแบบ 2D (สีเดียวกับตัวละคร 3D ในบ้าน)
defineProps<{ s: AvatarStyle; size?: number }>();
</script>

<template>
  <svg :width="size || 72" :height="(size || 72) * 1.25" viewBox="0 0 80 100" aria-hidden="true">
    <ellipse cx="40" cy="96" rx="18" ry="3.5" fill="rgba(0,0,0,.25)" />
    <rect x="29" y="64" width="9" height="30" rx="4.5" :fill="s.pants" />
    <rect x="42" y="64" width="9" height="30" rx="4.5" :fill="s.pants" />
    <rect x="22" y="38" width="7" height="27" rx="3.5" :fill="s.shirt" transform="rotate(8 25 38)" />
    <rect x="51" y="38" width="7" height="27" rx="3.5" :fill="s.shirt" transform="rotate(-8 55 38)" />
    <rect x="26" y="36" width="28" height="34" rx="13" :fill="s.shirt" />
    <path v-if="s.hairStyle === 'long'" d="M25 20 Q40 6 55 20 L57 44 Q40 50 23 44 Z" :fill="s.hair" />
    <circle cx="40" cy="22" r="13" :fill="s.skin" />
    <circle cx="35.5" cy="23" r="1.6" fill="#1c1410" /><circle cx="44.5" cy="23" r="1.6" fill="#1c1410" />
    <path d="M36 28 Q40 31 44 28" stroke="#7a4a35" stroke-width="1.4" fill="none" stroke-linecap="round" />
    <path v-if="s.hairStyle === 'short' || s.hairStyle === 'long' || s.hairStyle === 'bun'" d="M27 20 Q28 7 40 7 Q53 7 53 20 Q47 13 40 14 Q33 13 27 20 Z" :fill="s.hair" />
    <circle v-if="s.hairStyle === 'bun'" cx="40" cy="6" r="5.5" :fill="s.hair" />
    <template v-if="s.hairStyle === 'cap'">
      <path d="M27 19 Q27 7 40 7 Q53 7 53 19 Z" :fill="s.hair" />
      <path d="M40 17 L62 17 Q60 21 40 21 Z" :fill="s.hair" />
    </template>
  </svg>
</template>
