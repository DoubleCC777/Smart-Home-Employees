import { reactive } from 'vue';
// แจ้งผลการทำรายการ (มุมล่างของจอ) ใช้ได้ทุกหน้า: toast.ok('บันทึกแล้ว') / toast.err(e)
export const toast = reactive({
  show: false, text: '', color: 'success',
  ok(text) { Object.assign(this, { show: true, text, color: 'success' }); },
  err(e) { Object.assign(this, { show: true, text: e?.message || String(e), color: 'error' }); },
});
