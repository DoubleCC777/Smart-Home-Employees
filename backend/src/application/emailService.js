import { invalid } from '../domain/errors.js';

/** ห่อการส่งอีเมล: อ่านค่าจากตั้งค่าระบบ ไม่ล้มทั้งงานถ้าส่งไม่สำเร็จ (คืน {ok,error}) */
export function createEmailService({ mailer, settings, access, audit }) {
  async function send(msg) {
    const cfg = await settings.get('email');
    if (!mailer.configured(cfg)) return { ok: false, error: 'ยังไม่ได้ตั้งค่าอีเมล (SMTP)' };
    try { await mailer.send(cfg, msg); return { ok: true }; }
    catch (e) { return { ok: false, error: String(e.message).slice(0, 200) }; }
  }
  return {
    send,
    async isReady() { return mailer.configured(await settings.get('email')); },
    async test(user, to) {
      access.requireAdmin(user);
      const dest = String(to || '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dest)) throw invalid('อีเมลปลายทางไม่ถูกต้อง');
      const r = await send({ to: dest, subject: 'ทดสอบอีเมลจาก Smart Home', text: 'ถ้าได้รับข้อความนี้ แปลว่าการตั้งค่าอีเมลใช้งานได้', html: '<p>ถ้าได้รับข้อความนี้ แปลว่าการตั้งค่าอีเมลใช้งานได้ ✅</p>' });
      await audit.log(user.id, 'email.test', dest);
      return r;
    },
  };
}
