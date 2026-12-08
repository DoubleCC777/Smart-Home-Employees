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
  };
}
