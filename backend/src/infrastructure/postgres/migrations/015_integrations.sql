-- ตัวเชื่อมอุปกรณ์สมาร์ทโฮม (Home Assistant / MQTT / Webhook / ฮับในบ้าน) — เพิ่มได้เรื่อยๆ ต่อบ้าน
CREATE TABLE IF NOT EXISTS integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  house_id UUID NOT NULL REFERENCES houses(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,   -- ค่าที่ไม่ลับ (URL, หัวข้อ MQTT)
  secret TEXT,                                 -- ค่าลับ (โทเคน รหัสผ่าน) เข้ารหัส AES-256-GCM — ไม่ส่งกลับหน้าเว็บ
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','ok','error','disabled')),
  last_error TEXT,
  last_sync_at TIMESTAMPTZ,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS integrations_house_idx ON integrations (house_id);

-- ชนิดอุปกรณ์ตรวจในโค้ด (domain/deviceControl.js) แทน CHECK — เพิ่มชนิดใหม่ได้โดยไม่ต้องแก้ฐานข้อมูล
ALTER TABLE smart_devices DROP CONSTRAINT IF EXISTS smart_devices_kind_check;
ALTER TABLE smart_devices ADD COLUMN IF NOT EXISTS integration_id UUID REFERENCES integrations(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS smart_devices_integration_ext_idx ON smart_devices (integration_id, external_id) WHERE integration_id IS NOT NULL;
