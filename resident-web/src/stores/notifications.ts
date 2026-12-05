import { defineStore } from 'pinia';
import { houseService } from '@/services/house.service';
import type { NotificationItem } from '@/types';

export const useNotificationsStore = defineStore('notifications', {
  state: () => ({ items: [] as NotificationItem[], unread: 0, loading: false }),
  actions: {
    async load(houseId: string) {
      this.loading = true;
      try {
        const r = await houseService.notifications(houseId, { limit: 30 });
        this.items = r.items;
        this.unread = r.unread;
      } finally {
        this.loading = false;
      }
    },
  },
});
