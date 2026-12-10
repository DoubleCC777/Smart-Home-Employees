import { Server } from 'socket.io';

/**
 * Socket.IO สำหรับเว็บลูกบ้าน
 * - ยืนยันตัวตนด้วย JWT เดียวกับ API (auth.token ตอนเชื่อมต่อ) — บัญชีถูกระงับ/ออกจากระบบทุกเครื่องแล้วเชื่อมต่อไม่ได้
 * - เข้าห้องบ้านได้เฉพาะสมาชิกที่ใช้งานอยู่ (ตรวจสิทธิ์ทุกครั้งที่ขอ join)
 * - ข้อมูลที่ส่ง: สถานะอุปกรณ์ ผลคำสั่ง เหตุการณ์ใหม่ โหมดบ้าน (ไม่มี URL สตรีม/รหัสกล้อง)
 */
export function attachSocket(app, { tokens, auth, access, bus, config }) {
  const io = new Server(app.server, {
    path: '/socket.io',
    serveClient: false,
    cors: config.corsOrigins?.length ? { origin: config.corsOrigins } : undefined,
  });

  io.use(async (socket, next) => {
    try {
      const payload = tokens.verifyUser(String(socket.handshake.auth?.token || ''));
      socket.data.user = await auth.verifySession(payload);
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    // พนักงาน (แอดมิน/นิติบุคคล) รับการเปลี่ยนแปลงอุปกรณ์ของทุกบ้าน (ข้อมูลแค่ id/สถานะ ไม่มีภาพ/ตำแหน่ง)
    if (['admin', 'developer'].includes(socket.data.user?.role)) socket.join('staff');
    socket.on('house:join', async (houseId, cb) => {
      try {
        await access.requireAccess(socket.data.user, String(houseId || '')); // สมาชิกบ้าน หรือผู้ดูแลบ้านนี้
        for (const r of socket.rooms) if (r.startsWith('house:')) socket.leave(r);
        socket.join(`house:${houseId}`);
        cb?.({ ok: true });
      } catch {
        cb?.({ ok: false, error: 'forbidden' });
      }
    });
    socket.on('house:leave', () => { for (const r of socket.rooms) if (r.startsWith('house:')) socket.leave(r); });
  });

  bus.attach(io);
  app.addHook('onClose', async () => { io.close(); });
  return io;
}
