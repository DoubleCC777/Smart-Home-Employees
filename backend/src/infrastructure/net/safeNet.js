import dns from 'node:dns/promises';
import net from 'node:net';

/**
 * กันการยิงเข้าเครือข่ายภายใน (SSRF): ที่อยู่ที่ผู้ใช้ใส่ (Home Assistant, MQTT, Webhook) ต้องเป็นเครื่องบนอินเทอร์เน็ตเท่านั้น
 * ใช้เครือข่ายภายในได้เมื่อตั้ง INTEGRATIONS_ALLOW_PRIVATE=1 (เช่น ติดตั้งระบบไว้ในบ้านเอง)
 */
const PRIVATE_V4 = [['10.0.0.0', 8], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['100.64.0.0', 10], ['0.0.0.0', 8], ['224.0.0.0', 4], ['240.0.0.0', 4]];
const v4num = (ip) => ip.split('.').reduce((a, b) => (a << 8) + Number(b), 0) >>> 0;
function isPrivate(ip) {
  if (net.isIPv4(ip)) return PRIVATE_V4.some(([base, bits]) => (v4num(ip) >>> (32 - bits)) === (v4num(base) >>> (32 - bits)));
  const x = ip.toLowerCase();
  if (x.startsWith('::ffff:')) return isPrivate(x.slice(7));
  return x === '::1' || x === '::' || x.startsWith('fc') || x.startsWith('fd') || x.startsWith('fe80') || x.startsWith('ff');
}

export function createSafeNet({ allowPrivate = false } = {}) {
  async function checkHost(host) {
    const h = String(host || '').replace(/^\[|\]$/g, '');
    if (!h) throw Object.assign(new Error('ไม่มีชื่อเครื่อง'), { status: 400 });
    if (allowPrivate) return;
    if (/^(localhost|.*\.local|.*\.internal|metadata\..*)$/i.test(h)) throw Object.assign(new Error('ใช้ที่อยู่ภายในเครือข่ายไม่ได้ — ใช้ที่อยู่ที่เข้าจากอินเทอร์เน็ตได้ (เช่น Nabu Casa / Cloudflare Tunnel)'), { status: 400 });
    const addrs = net.isIP(h) ? [{ address: h }] : await dns.lookup(h, { all: true }).catch(() => { throw Object.assign(new Error(`หาเครื่อง ${h} ไม่เจอ`), { status: 400 }); });
    if (addrs.some((a) => isPrivate(a.address))) throw Object.assign(new Error('ใช้ที่อยู่ภายในเครือข่ายไม่ได้ — ใช้ที่อยู่ที่เข้าจากอินเทอร์เน็ตได้ (เช่น Nabu Casa / Cloudflare Tunnel)'), { status: 400 });
  }
  return {
    checkHost,
    /** fetch ที่ตรวจที่อยู่ก่อน · ไม่ตามการ redirect · หมดเวลา 8 วินาที */
    async fetch(url, opts = {}) {
      let u;
      try { u = new URL(url); } catch { throw Object.assign(new Error('URL ไม่ถูกต้อง'), { status: 400 }); }
      if (!['http:', 'https:'].includes(u.protocol)) throw Object.assign(new Error('ใช้ได้เฉพาะ http/https'), { status: 400 });
      await checkHost(u.hostname);
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), opts.timeout || 8000);
      try {
        return await fetch(u, { ...opts, redirect: 'manual', signal: ctl.signal });
      } catch (e) {
        throw Object.assign(new Error(e.name === 'AbortError' ? 'เชื่อมต่อนานเกินไป (หมดเวลา)' : `เชื่อมต่อไม่ได้: ${e.cause?.code || e.message}`), { status: 502 });
      } finally { clearTimeout(t); }
    },
  };
}
