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
  help: 'หลังสร้าง ระบบจะแสดงโทเคนของฮับ (แสดงครั้งเดียว) ให้ใส่ในโปรแกรมฮับ',
  fields: [],
  generatedSecret: 'hub_token',
  discover: false,
  manual: true,
  async test() { return { ok: true, message: 'รอฮับในบ้านมาดึงคำสั่ง' }; },
  async send() { return { pending: true }; }, // คำสั่งรอในคิวจนกว่าฮับจะมารับและยืนยัน
};
