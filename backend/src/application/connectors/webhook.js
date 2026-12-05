// ตัวเชื่อม Webhook / HTTP — สำหรับระบบหรืออุปกรณ์ใดก็ได้ที่ยิง/รับ HTTP ได้ (Node-RED, n8n, ESP32, บริการคลาวด์ของยี่ห้ออื่น)
//   สั่งงาน : เราส่ง POST ไป "URL รับคำสั่ง" {device, patch, command_id} + X-Signature (HMAC-SHA256 ของ body ด้วยรหัสลับ)
//            ตอบ {ok:true, state:{...}} = ยืนยันทันที · ตอบ 2xx เฉยๆ = รอรายงานสถานะกลับ
//   รายงาน  : ระบบของคุณ POST มาที่ /api/integrations/<id>/report {device, state, online?, command_id?, ok?} + X-Signature
import crypto from 'node:crypto';

export const sign = (secret, body) => crypto.createHmac('sha256', String(secret)).update(body).digest('hex');

export default {
  kind: 'webhook',
  label: 'Webhook / HTTP',
  icon: 'mdi-webhook',
  desc: 'เชื่อมระบบใดก็ได้ที่รับ-ส่ง HTTP (Node-RED, n8n, ESP32, คลาวด์ของยี่ห้ออื่น) — ใช้รหัสลับเซ็นทุกข้อความ',
  help: 'หลังสร้าง ระบบจะแสดงรหัสลับและ URL สำหรับรายงานสถานะ (แสดงครั้งเดียว) · URL รับคำสั่งเว้นว่างได้ถ้าใช้แค่อ่านค่าเซนเซอร์',
  fields: [
    { key: 'command_url', label: 'URL รับคำสั่ง (ไม่บังคับ)', type: 'url', placeholder: 'https://nodered.example.com/smarthome/command' },
  ],
  generatedSecret: 'webhook_secret',
  discover: false,
  manual: true,

  async test(ctx) {
    if (!ctx.config.command_url) return { ok: true, message: 'พร้อมรับรายงานสถานะ (ยังไม่ได้ตั้ง URL รับคำสั่ง)' };
    const body = JSON.stringify({ ping: true, at: new Date().toISOString() });
    const r = await ctx.net.fetch(ctx.config.command_url, { method: 'POST', body, headers: { 'Content-Type': 'application/json', 'X-Signature': sign(ctx.config.webhook_secret, body) } });
    if (r.status >= 300) throw Object.assign(new Error(`ปลายทางตอบกลับ ${r.status}`), { status: 502 });
    return { ok: true, message: 'ปลายทางตอบกลับแล้ว' };
  },
  async send(ctx, device, patch, commandId) {
    if (!ctx.config.command_url) throw Object.assign(new Error('ตัวเชื่อมนี้ยังไม่ได้ตั้ง URL รับคำสั่ง'), { status: 400 });
    const body = JSON.stringify({ device: device.external_id, patch, command_id: commandId });
    const r = await ctx.net.fetch(ctx.config.command_url, { method: 'POST', body, headers: { 'Content-Type': 'application/json', 'X-Signature': sign(ctx.config.webhook_secret, body) } });
    if (r.status >= 300) return { failed: true, message: `ปลายทางตอบกลับ ${r.status}` };
    const j = await r.json().catch(() => null);
    if (j?.ok === false) return { failed: true, message: String(j.message || 'ปลายทางแจ้งว่าไม่สำเร็จ').slice(0, 200) };
    if (j?.state && typeof j.state === 'object') { ctx.report(device.external_id, j.state, true); if (ctx.satisfied(patch, j.state)) return { confirmed: true, state: j.state }; }
    return { pending: true };
  },
};
