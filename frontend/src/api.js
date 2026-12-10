import { reactive } from 'vue';

const base = '/api';
const DOWN = 'เชื่อมต่อหลังบ้านไม่ได้ — ตรวจว่ารัน npm start อยู่ และดูข้อความใน Terminal';

// สถานะผู้ใช้แบบ reactive ให้ทุกหน้าใช้ร่วมกัน
export const auth = reactive({
  token: localStorage.getItem('token'),
  user: JSON.parse(localStorage.getItem('user') || 'null'),
});
export const session = {
  get token() { return auth.token; },
  get user() { return auth.user; },
  set(t, u) { auth.token = t; auth.user = u; localStorage.setItem('token', t); localStorage.setItem('user', JSON.stringify(u)); },
  setUser(u) { auth.user = { ...auth.user, ...u }; localStorage.setItem('user', JSON.stringify(auth.user)); },
  clear() { auth.token = null; auth.user = null; localStorage.removeItem('token'); localStorage.removeItem('user'); },
};

async function parse(res) {
  const text = await res.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { /* ไม่ใช่ JSON */ }
  if (res.status === 401 && session.token) { session.clear(); location.href = '/login'; }
  if (!res.ok) {
    if (!data.error && res.status >= 500) throw new Error(DOWN);
    throw Object.assign(new Error(data.error || data.message || res.statusText), { status: res.status });
  }
  return data;
}

async function send(path, method, body, headers = {}) {
  try {
    const res = await fetch(base + path, { method, headers: { ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}), ...headers }, body });
    return await parse(res);
  } catch (e) {
    if (e instanceof TypeError) throw new Error(DOWN);
    throw e;
  }
}

export const api = (path, method = 'GET', body) =>
  send(path, method, body ? JSON.stringify(body) : undefined, body ? { 'Content-Type': 'application/json' } : {});
export const get = (path, query) => api(query ? `${path}?${qs(query)}` : path);
export const post = (path, body) => api(path, 'POST', body || {});
export const put = (path, body) => api(path, 'PUT', body || {});
export const del = (path, body) => api(path, 'DELETE', body); // body: เช่น { reason } ตอนลบบ้าน
/** ลบโดยแนบ PIN ยืนยัน (เฮดเดอร์ X-Confirm-Pin) — ใช้กับรายการสำคัญ เช่น ลบไฟล์สำรอง */
export const delWithPin = (path, pin) => send(path, 'DELETE', undefined, { 'X-Confirm-Pin': pin });
/** POST โดยแนบ PIN ยืนยัน — เช่น บันทึกแพ็กเกจ */
export const postWithPin = (path, body, pin) => send(path, 'POST', JSON.stringify(body || {}), { 'Content-Type': 'application/json', 'X-Confirm-Pin': pin });
/** PUT โดยแนบ PIN ยืนยัน — เช่น บันทึกข้อมูลส่วนตัว */
export const putWithPin = (path, body, pin) => send(path, 'PUT', JSON.stringify(body || {}), { 'Content-Type': 'application/json', 'X-Confirm-Pin': pin });

export function qs(o) {
  return new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)])).toString();
}

// อัปโหลดรูป/วิดีโอเป็น body ดิบ (เก็บลง MongoDB GridFS ที่หลังบ้าน)
export const uploadFile = (path, file) => send(path, 'POST', file, { 'Content-Type': file.type });

export const isAdmin = () => auth.user?.platform_role === 'admin';
export const isManager = () => ['admin', 'developer'].includes(auth.user?.platform_role);

/** เรียก API ส่งออก CSV แล้วดาวน์โหลดไฟล์ */
export const exportCsv = async (path, query, filename) => {
  const qsStr = query ? `?${qs(query)}` : '';
  const res = await fetch(base + path + qsStr, {
    headers: session.token ? { Authorization: `Bearer ${session.token}` } : {},
  });
  if (!res.ok) {
    const text = await res.text();
    let data = {};
    try { data = JSON.parse(text); } catch { /* ไม่ใช่ JSON */ }
    throw Object.assign(new Error(data.error || data.message || res.statusText), { status: res.status });
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || 'export.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};
