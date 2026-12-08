import fs from 'node:fs';
import path from 'node:path';
import { attachSocket } from '../realtime/socket.js';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { unauthorized } from '../../domain/errors.js';
import { registerRoutes } from './routes/index.js';

// รหัสข้อผิดพลาดของ PostgreSQL ที่ควรเป็น 4xx ไม่ใช่ 500
const PG_STATUS = { '22P02': [400, 'invalid id'], '23503': [400, 'reference not found'], '23505': [409, 'already exists'], '23514': [400, 'invalid value'] };

export async function buildApp({ services, tokens, meta, config, realtime, access }) {
  const { auth } = services;
  const app = Fastify({
    logger: { level: 'warn' },
  });

  // production: อนุญาตเฉพาะโดเมนของระบบ (PUBLIC_URL / CORS_ORIGINS) · โหมดพัฒนาอนุญาตทั้งหมด
  const allowed = [config.publicUrl, ...config.corsOrigins].filter(Boolean);
  await app.register(cors, { origin: config.isProd && allowed.length ? allowed : true });

  // ส่วนหัวความปลอดภัยพื้นฐาน
  app.addHook('onSend', async (req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
    if (config.isProd) reply.header('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
    if (req.url.startsWith('/api/')) reply.header('Cache-Control', 'no-store'); // ข้อมูลส่วนตัวห้ามแคช
  });
  await app.register(rateLimit, { global: false, errorResponseBuilder: (_req, ctx) => ({ statusCode: 429, message: `ส่งคำขอถี่เกินไป กรุณารอ ${String(ctx.after).replace('minute', 'นาที').replace('second', 'วินาที').replace(/s\b/, '')} แล้วลองใหม่` }) });

  // JSON ที่ body ว่าง (เช่นปุ่มอนุมัติ/ลบ) ถือเป็น {}
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    req.rawBody = body; // ใช้ตรวจลายเซ็น LINE webhook
    try { done(null, body ? JSON.parse(body) : {}); } catch (e) { e.statusCode = 400; done(e); }
  });
  // รูป/วิดีโอ: ส่งสตรีมดิบเข้าไปเก็บใน GridFS โดยไม่โหลดทั้งไฟล์ลงหน่วยความจำ
  app.addContentTypeParser(/^(image|video)\//, (req, payload, done) => done(null, payload));

  app.decorateRequest('user', null);
  const readUser = async (req) => {
    const h = req.headers.authorization;
    if (!h?.startsWith('Bearer ')) throw unauthorized();
    let payload;
    try { payload = tokens.verifyUser(h.slice(7)); } catch { throw unauthorized(); }
    req.user = await auth.verifySession(payload); // บัญชีที่ถูกระงับใช้ต่อไม่ได้ทันที
  };
  app.decorate('authenticate', async (req) => readUser(req));
  app.decorate('optionalAuth', async (req) => { try { await readUser(req); } catch { /* ใช้ลิงก์ที่เซ็นแทน */ } });

  app.setErrorHandler((err, req, reply) => {
    let status = err.status || err.statusCode || 500;
    let message = err.message;
    const pgMap = PG_STATUS[err.code];
    if (pgMap) [status, message] = pgMap;
    if (status >= 500) {
      console.error(`[error] ${req.method} ${req.url}\n`, err);
      message = config.isProd ? 'Internal Server Error' : `Internal Server Error: ${err.message}`;
    }
    reply.code(status).send({ error: message });
  });

  // เอกสาร API (Swagger/OpenAPI) ที่ /docs · JSON ดิบที่ /docs/json — สร้างจากเส้นทางจริงอัตโนมัติ
  if (config.docs) {
    await app.register(swagger, {
      openapi: {
        info: { title: 'Smart Home 3 in 1 API', version: '0.1.0', description: 'กด Authorize แล้วใส่ token ที่ได้จาก POST /api/auth/login' },
        components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
      },
    });
    // จัดกลุ่มตามเส้นทาง และติดป้ายล็อกให้เส้นทางที่ต้อง login (ต้องลงทะเบียนก่อน registerRoutes)
    app.addHook('onRoute', (route) => {
      if (!route.url.startsWith('/api/')) return;
      const pre = [route.preHandler, route.onRequest].flat().filter(Boolean);
      route.schema = {
        tags: [route.url.split('/')[2] || 'api'],
        ...(pre.includes(app.authenticate) ? { security: [{ bearerAuth: [] }] } : {}),
        ...route.schema,
      };
    });
    await app.register(swaggerUi, { routePrefix: '/docs', uiConfig: { docExpansion: 'list', persistAuthorization: true } });
  }

  // API ทั้งหมดอยู่ใต้ /api เท่านั้น — ไม่ชนกับเส้นทางหน้าเว็บ เช่น /admin/users (รีเฟรชหน้าแล้วยังได้หน้าเว็บ)
  app.get('/api/health', async () => ({ ok: true, time: new Date().toISOString() }));
  await app.register(async (api) => registerRoutes(api, { services, meta, config }), { prefix: '/api' });

  // เว็บลูกบ้าน (resident-web/dist) ที่ /resident/
  const hasResident = fs.existsSync(config.residentDist);
  if (hasResident) {
    await app.register(fastifyStatic, { root: config.residentDist, prefix: '/resident/', decorateReply: false });
    app.get('/resident', (req, reply) => reply.redirect('/resident/'));
  }
  // เสิร์ฟหน้าเว็บที่ build แล้ว (frontend/dist) จากเซิร์ฟเวอร์เดียวกัน
  const hasWeb = fs.existsSync(config.webDist);
  if (hasWeb) await app.register(fastifyStatic, { root: config.webDist });
  if (hasWeb || hasResident) {
    // อ่าน index.html ทุกครั้ง (ไฟล์เล็ก) — build เว็บลูกบ้านใหม่แล้วไม่ต้องรีสตาร์ตเซิร์ฟเวอร์
    const residentIndex = () => { try { return fs.readFileSync(path.join(config.residentDist, 'index.html'), 'utf8'); } catch { return null; } };
    app.setNotFoundHandler((req, reply) => {
      const url = req.raw.url;
      if (url.startsWith('/api/') || req.method !== 'GET') return reply.code(404).send({ error: 'not found' });
      const html = url.startsWith('/resident/') && !url.startsWith('/resident/assets/') ? residentIndex() : null;
      if (html) return reply.type('text/html').send(html); // หน้าเว็บลูกบ้านแบบ SPA
      if (url.startsWith('/resident/')) return reply.code(404).send({ error: 'not found' });
      if (hasWeb) return reply.sendFile('index.html');
      return reply.code(404).send({ error: 'not found' });
    });
  }
  // เรียลไทม์สำหรับเว็บลูกบ้าน (Socket.IO ที่ /socket.io)
  if (realtime && access) attachSocket(app, { tokens, auth, access, bus: realtime, config });

  return app;
}
