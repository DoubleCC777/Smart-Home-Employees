import { invalid } from '../../../domain/errors.js';

export function registerEventRoutes(app, { services, config }) {
  const { events, media } = services;
  const auth = { preHandler: app.authenticate };

  app.get('/event-types', auth, () => events.types());
  app.post('/houses/:id/events', auth, (req) => events.add(req.user, req.params.id, req.body));
  app.post('/houses/:id/events/simulate', { ...auth, config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, (req) => events.simulate(req.user, req.params.id, req.body));
  app.get('/houses/:id/events', auth, (req) => events.list(req.user, req.params.id, req.query));
  app.get('/houses/:id/events/stats', auth, (req) => events.stats(req.user, req.params.id));
  app.post('/houses/:id/events/ack-all', auth, (req) => events.ackAll(req.user, req.params.id));
  app.get('/houses/:id/events/:eventId', auth, (req) => events.get(req.user, req.params.id, req.params.eventId));
  app.post('/houses/:id/events/:eventId/ack', auth, (req) => events.ack(req.user, req.params.id, req.params.eventId));

  // อัปโหลดรูป/คลิป: ส่งไฟล์เป็น body ดิบ  POST /houses/:id/media?kind=snapshot|clip&eventId=...
  //   Content-Type: image/jpeg | image/png | image/webp | video/mp4 | video/webm
  app.post('/houses/:id/media', { ...auth, bodyLimit: config.mediaMaxMb * 1048576 }, async (req) => {
    if (!req.body || typeof req.body.pipe !== 'function') throw invalid('ส่งไฟล์เป็น body ดิบ พร้อม Content-Type เช่น image/jpeg หรือ video/mp4');
    try {
      return await media.upload(req.user, {
        houseId: req.params.id, kind: req.query.kind, eventId: req.query.eventId,
        filename: req.query.filename, contentType: req.headers['content-type'], stream: req.body,
      });
    } catch (e) {
      req.raw.resume(); // ทิ้ง body ที่ยังไม่ได้อ่าน เพื่อไม่ให้ค้างอยู่บนการเชื่อมต่อเดิม
      throw e;
    }
  });

  // ดูไฟล์: ลิงก์เซ็นหมดอายุเร็ว (?t=) หรือ Bearer token ของสมาชิกบ้าน · รองรับ Range
  app.get('/media/:id', { preHandler: app.optionalAuth }, async (req, reply) => {
    let r;
    try {
      r = await media.open({ id: req.params.id, token: req.query.t, user: req.user, range: req.headers.range });
    } catch (e) {
      if (e.status === 416) return reply.code(416).header('Content-Range', `bytes */${e.size}`).send();
      throw e;
    }
    reply.header('Content-Type', r.contentType).header('Accept-Ranges', 'bytes').header('Cache-Control', 'private, max-age=300');
    if (r.partial) reply.code(206).header('Content-Range', `bytes ${r.start}-${r.end}/${r.size}`).header('Content-Length', r.end - r.start + 1);
    else reply.header('Content-Length', r.size);
    return reply.send(r.stream);
  });
}
