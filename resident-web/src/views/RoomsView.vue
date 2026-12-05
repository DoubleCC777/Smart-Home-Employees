<script setup lang="ts">
import { useRouter } from 'vue-router';
import { useHouseStore } from '@/stores/house';
import { roomIcon, watts } from '@/utils/format';

const house = useHouseStore();
const router = useRouter();
function open(id: string) { house.selectRoom(id); router.push('/'); }
</script>

<template>
  <div>
    <h1 class="h">ห้องในบ้าน</h1>
    <div v-if="!house.dashboard" class="text-center py-10"><v-progress-circular indeterminate color="secondary" /></div>
    <div class="grid">
      <button v-for="r in house.rooms" :key="r.id" class="card glass" @click="open(r.id)">
        <div class="top">
          <span class="ic"><v-icon size="26">{{ roomIcon[r.kind] }}</v-icon></span>
          <span class="floor">ชั้น {{ r.floor }}</span>
        </div>
        <div class="name">{{ r.name }}</div>
        <div class="muted meta">{{ r.devices }} อุปกรณ์ · เปิด {{ r.active }}</div>
        <div class="row">
          <span><v-icon size="16" color="accent">mdi-thermometer</v-icon> {{ r.temperature !== null ? `${r.temperature}°C` : '—' }}</span>
          <span><v-icon size="16" color="warning">mdi-lightning-bolt-outline</v-icon> {{ watts(r.watts) }}</span>
          <span v-if="r.offline" class="text-error"><v-icon size="16">mdi-wifi-off</v-icon> {{ r.offline }}</span>
        </div>
      </button>
    </div>
  </div>
</template>

<style scoped>
.h { font-size: 24px; margin: 0 0 14px; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 14px; }
.card { text-align: left; padding: 16px; color: var(--text); font: inherit; cursor: pointer; display: flex; flex-direction: column; gap: 4px; transition: transform 0.2s; }
.card:hover { transform: translateY(-3px); }
.top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
.ic { width: 48px; height: 48px; border-radius: 15px; display: grid; place-items: center; background: linear-gradient(135deg, var(--brand-2), var(--brand)); color: #17152e; }
.floor { font-size: 12px; padding: 2px 10px; border-radius: 999px; background: rgba(var(--brand-rgb), 0.3); }
.name { font-size: 18px; font-weight: 700; }
.meta { font-size: 13px; }
.row { display: flex; gap: 12px; margin-top: 8px; font-size: 14px; }
</style>
