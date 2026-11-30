import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';

export function createTokenService(config) {
  return {
    signUser: (user) => jwt.sign({ id: user.id, role: user.platform_role }, config.jwtSecret, { expiresIn: config.sessionHours + 'h' }),
    verifyUser: (token) => { const p = jwt.verify(token, config.jwtSecret); if (!p.id) throw new Error('bad token'); return { id: p.id, role: p.role, iat: p.iat }; },
    // ลิงก์รูป/วิดีโอแบบหมดอายุเร็ว ใช้ได้กับไฟล์นั้นไฟล์เดียว
    signMedia: (mediaId) => jwt.sign({ mid: String(mediaId), use: 'media' }, config.jwtSecret, { expiresIn: config.signedUrlSeconds }),
    verifyMedia: (token) => { const p = jwt.verify(token, config.jwtSecret); if (p.use !== 'media') throw new Error('bad token'); return String(p.mid); },
    // โทเคนสุ่มสำหรับ QR เชิญ: เก็บเฉพาะแฮช
    newInviteToken: () => crypto.randomBytes(32).toString('base64url'),
    hashInviteToken: (t) => crypto.createHash('sha256').update(t).digest('hex'),
  };
}
