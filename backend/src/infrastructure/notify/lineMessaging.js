import crypto from 'node:crypto';

// LINE Messaging API (LINE Notify ยุติบริการแล้ว จึงใช้ Official Account + Messaging API)
const API = 'https://api.line.me/v2/bot';

export function createLineClient({ fetchImpl = globalThis.fetch, timeoutMs = 8000 } = {}) {
  async function call(token, path, { method = 'GET', body } = {}) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(`${API}${path}`, {
        method, signal: ctrl.signal,
        headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      const text = await res.text();
      let data = {};
      try { data = text ? JSON.parse(text) : {}; } catch { data = { message: text }; }
      if (!res.ok) throw Object.assign(new Error(`LINE ${res.status}: ${data.message || res.statusText}`), { status: res.status });
      return data;
    } finally { clearTimeout(t); }
  }
  return {
    /** ตรวจ token และดูชื่อบัญชี OA */
    botInfo: (token) => call(token, '/info'),
    profile: (token, userId) => call(token, `/profile/${encodeURIComponent(userId)}`),
    push: (token, to, messages) => call(token, '/message/push', { method: 'POST', body: { to, messages } }),
    reply: (token, replyToken, messages) => call(token, '/message/reply', { method: 'POST', body: { replyToken, messages } }),
    /** ตรวจลายเซ็น webhook (HMAC-SHA256 ของ body ดิบ ด้วย Channel secret) */
    verifySignature(secret, rawBody, signature) {
      if (!secret || !signature || typeof rawBody !== 'string') return false;
      const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('base64');
      const a = Buffer.from(expected); const b = Buffer.from(String(signature));
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    },
  };
}
