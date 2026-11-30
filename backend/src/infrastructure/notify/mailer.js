import nodemailer from 'nodemailer';

/** ส่งอีเมลผ่าน SMTP ตามค่าที่แอดมินตั้งในหน้าตั้งค่า (cfg = settings 'email') */
export function createMailer() {
  return {
    configured: (cfg) => !!(cfg?.enabled && cfg.host && cfg.from),
    async send(cfg, { to, subject, text, html }) {
      const transport = nodemailer.createTransport({
        host: cfg.host, port: Number(cfg.port) || 587, secure: !!cfg.secure,
        auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined,
        connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
      });
      try { await transport.sendMail({ from: cfg.from, to, subject, text, html }); } finally { transport.close(); }
    },
  };
}
