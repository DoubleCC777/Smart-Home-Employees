import { ref, watch } from 'vue';
import { get } from '../api.js';
import { toast } from './toast.js';

// ตารางแบบแบ่งหน้าที่หลังบ้าน (ใช้กับ v-data-table-server) + ตัวกรองที่หน่วงเวลาค้นหา
export function useServerTable(path, filters, { size = 20 } = {}) {
  const items = ref([]); const total = ref(0); const loading = ref(false);
  const options = ref({ page: 1, itemsPerPage: size });
  async function load(o) {
    if (o) options.value = { ...options.value, ...o };
    loading.value = true;
    try {
      const r = await get(typeof path === 'function' ? path() : path, { ...filters.value, page: options.value.page, size: options.value.itemsPerPage });
      items.value = r.items; total.value = r.total;
    } catch (e) { toast.err(e); } finally { loading.value = false; }
  }
  let t;
  watch(filters, () => { clearTimeout(t); t = setTimeout(() => { options.value.page = 1; load(); }, 300); }, { deep: true });
  return { items, total, loading, options, load };
}
