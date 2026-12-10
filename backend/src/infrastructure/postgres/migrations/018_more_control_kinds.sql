-- อุปกรณ์ที่สั่งเปิด-ปิดได้เพิ่ม: แอร์ พัดลม ม่านไฟฟ้า ปั๊มน้ำ เครื่องทำน้ำอุ่น ประตูรั้วไฟฟ้า
ALTER TABLE devices DROP CONSTRAINT IF EXISTS devices_kind_check;
ALTER TABLE devices ADD CONSTRAINT devices_kind_check CHECK (kind IN (
  'camera','doorbell','inverter','meter','hub','sensor','light','switch','lock','siren',
  'ac','fan','curtain','pump','heater','gate'));
