// ฮับในบ้าน (ดึงคำสั่ง) — สำหรับอุปกรณ์ในบ้านที่ไม่อยากเปิดพอร์ตออกอินเทอร์เน็ต
// โปรแกรมเล็กๆ ในบ้าน (Raspberry Pi, ESP32, Node-RED) ใช้โทเคนของฮับ:
//   GET  /api/integrations/<id>/hub/pending  → คำสั่งที่รออยู่ [{id, device, patch}]
//   POST /api/integrations/<id>/hub/ack      {command_id, ok, state?, message?}
//   POST /api/integrations/<id>/report       {device, state, online?}   (ใช้โทเคนเดียวกันแทน X-Signature ได้)
export default {
  kind: 'hub',
  label: 'ฮับในบ้าน',
  icon: 'mdi-router-wireless',
  desc: 'โปรแกรมเล็กๆ ในบ้าน (Raspberry Pi / ESP32 / Node-RED) มาดึงคำสั่งเอง — ไม่ต้องเปิดพอร์ตบ้านออกอินเทอร์เน็ต',
  help: 'กล่องฮับของโครงการ: กรอกรหัสจับคู่ที่ขึ้นบนหน้าจอกล่อง (ดูในหน้า "เชื่อมต่ออุปกรณ์") · หรือสร้างเองเพื่อใช้กับโปรแกรมของคุณ — ระบบจะแสดงโทเคนครั้งเดียว',
  fields: [],
  generatedSecret: 'hub_token',
  discover: true,
  manual: true,
  /** อุปกรณ์ที่ฮับค้นเจอใน WiFi บ้านและส่งรายการมา (POST /hub/discovered) */
  async discover(ctx) { return ctx.found || []; },
  async test() { return { ok: true, message: 'รอฮับในบ้านมาดึงคำสั่ง' }; },
  async send() { return { pending: true }; }, // คำสั่งรอในคิวจนกว่าฮับจะมารับและยืนยัน
};
