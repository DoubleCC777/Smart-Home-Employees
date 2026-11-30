import { forbidden, invalid, notFound, unauthorized } from '../domain/errors.js';

const ALLOWED = {
  snapshot: /^image\/(jpeg|png|webp)$/i,
  clip: /^video\/(mp4|webm|quicktime)$/i,
};

export function createMediaService({ media, events, billing, access, tokens, config, audit }) {
  const baseType = (ct) => String(ct || '').split(';')[0].trim().toLowerCase();

  return {
    /** ใช้ภายในระบบ (ภาพจำลอง/ข้อมูลเดโม) — ไม่ตรวจสิทธิ์ */
    async saveRaw({ houseId, kind, contentType, filename, stream, eventId = null }) {
      return media.save({ stream, filename, contentType, maxBytes: config.mediaMaxMb * 1048576, metadata: { houseId, kind, eventId, uploadedBy: 'system' } });
    },

    /** อัปโหลดรูปหน้า (snapshot) หรือคลิปวิดีโอ (clip) ของเหตุการณ์ ลง MongoDB GridFS */
    async upload(user, { houseId, kind, eventId, contentType, filename, stream }) {
      await access.requireMember(user, houseId);
      if (!ALLOWED[kind]) throw invalid('kind ต้องเป็น snapshot หรือ clip');
      const ct = baseType(contentType);
      if (!ALLOWED[kind].test(ct)) throw invalid(kind === 'snapshot' ? 'รองรับ JPEG/PNG/WebP' : 'รองรับ MP4/WebM');
      if (eventId) {
        const ev = await events.findById(eventId);
        if (!ev || ev.houseId !== houseId) throw notFound('event not found');
      }
      const saved = await media.save({
        stream, filename, contentType: ct, maxBytes: config.mediaMaxMb * 1048576,
        metadata: { houseId, kind, eventId: eventId || null, uploadedBy: user.id },
      });
      if (eventId) await events.attachMedia(eventId, kind, saved.id);
      await audit.log(user.id, `media.${kind}`, saved.id);
      return { id: saved.id, kind, size: saved.size, contentType: ct };
    },

    /** อ่านไฟล์: ใช้ลิงก์ที่เซ็นไว้ (?t=) หรือเป็นสมาชิกบ้านที่ล็อกอินอยู่ รองรับ Range สำหรับเลื่อนดูวิดีโอ */
    async open({ id, token, user, range }) {
      const meta = await media.stat(id);
      if (!meta) throw notFound();
      if (token) {
        let ok = false;
        try { ok = tokens.verifyMedia(token) === meta.id; } catch { /* หมดอายุ */ }
        if (!ok) throw forbidden('ลิงก์หมดอายุ');
      } else if (user) {
        await access.requireMember(user, meta.metadata.houseId);
      } else throw unauthorized();

      let start; let end; let partial = false;
      const m = /^bytes=(\d*)-(\d*)$/.exec(range || '');
      if (m && (m[1] || m[2])) {
        if (m[1] === '') { start = Math.max(meta.size - Number(m[2]), 0); end = meta.size - 1; } // bytes=-N
        else { start = Number(m[1]); end = m[2] ? Math.min(Number(m[2]), meta.size - 1) : meta.size - 1; }
        if (start > end || start >= meta.size) throw Object.assign(new Error('range not satisfiable'), { status: 416, size: meta.size });
        partial = true;
      }
      const stream = media.read(id, partial ? { start, end } : {});
      return { stream, contentType: meta.contentType || 'application/octet-stream', size: meta.size, start, end, partial };
    },

    /** ลบไฟล์ที่เก่าเกินอายุที่แพ็กเกจของบ้านกำหนด (เรียกเป็นรอบจาก main.js) */
    async purgeExpired(now = Date.now()) {
      const old = await media.listOlderThan(new Date(now - 864e5));
      const daysByHouse = new Map();
      let removed = 0;
      for (const f of old) {
        const h = f.metadata.houseId;
        if (!daysByHouse.has(h)) daysByHouse.set(h, (await billing.activePlan(h))?.video_days ?? config.mediaDefaultDays);
        if (f.uploadedAt.getTime() < now - daysByHouse.get(h) * 864e5) { await media.remove(f.id); removed++; }
      }
      return removed;
    },
  };
}
