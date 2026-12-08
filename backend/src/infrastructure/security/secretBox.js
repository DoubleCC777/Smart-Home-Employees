import crypto from 'node:crypto';

/** เข้ารหัสค่าลับของตัวเชื่อม (AES-256-GCM) — กุญแจจาก INTEGRATION_KEY หรือ JWT_SECRET */
export function createSecretBox(config) {
  const key = crypto.createHash('sha256').update(`${config.integrationKey || config.jwtSecret}:integrations`).digest();
  return {
    seal(obj) {
      const iv = crypto.randomBytes(12);
      const c = crypto.createCipheriv('aes-256-gcm', key, iv);
      const data = Buffer.concat([c.update(JSON.stringify(obj ?? {}), 'utf8'), c.final()]);
      return [iv, c.getAuthTag(), data].map((b) => b.toString('base64url')).join('.');
    },
    open(s) {
      if (!s) return {};
      try {
        const [iv, tag, data] = String(s).split('.').map((x) => Buffer.from(x, 'base64url'));
        const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
        d.setAuthTag(tag);
        return JSON.parse(Buffer.concat([d.update(data), d.final()]).toString('utf8'));
      } catch { return {}; }
    },
  };
}
