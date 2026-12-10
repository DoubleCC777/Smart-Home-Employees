// ช่องทางส่งข้อมูลแบบเรียลไทม์ไปยังทุกเครื่องของสมาชิกบ้าน (ห้อง "house:<id>")
// สร้างก่อน แล้วค่อยต่อกับ Socket.IO ตอนเปิดเซิร์ฟเวอร์ — ก่อนต่อ/ไม่มีคนฟังจะไม่ทำอะไร
export function createRealtimeBus() {
  let io = null;
  return {
    attach(server) { io = server; },
    get attached() { return !!io; },
    /** ส่งไปทุกเครื่องที่เปิดบ้านนี้อยู่ */
    toHouse(houseId, event, payload) {
      if (io && houseId) io.to(`house:${houseId}`).emit(event, payload);
    },
    /** ส่งไปทุกเครื่องของพนักงาน (แอดมิน/นิติบุคคล) — ใช้อัปเดตหน้ารวมอุปกรณ์/บ้านทันที */
    toStaff(event, payload) {
      if (io) io.to('staff').emit(event, payload);
    },
    /** สถานะอุปกรณ์ในบ้านเปลี่ยน (เปิด/ปิด ออนไลน์/ออฟไลน์ เพิ่ม/ลบ) → ทุกหน้าที่เปิดอยู่โหลดใหม่เอง */
    houseDevice(houseId, payload) {
      if (!io || !houseId) return;
      const p = { house_id: houseId, ...payload };
      io.to(`house:${houseId}`).emit('house-device', p);
      io.to('staff').emit('house-device', p);
    },
  };
}
