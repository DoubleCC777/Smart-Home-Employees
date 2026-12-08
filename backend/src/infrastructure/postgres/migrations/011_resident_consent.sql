-- ความยินยอมตาม พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล (PDPA)
-- เก็บเป็นประวัติแบบเพิ่มอย่างเดียว (ไม่แก้/ไม่ลบแถวเดิม) เพื่อใช้เป็นหลักฐาน: ใคร ยินยอมเรื่องอะไร ฉบับไหน เมื่อไร จากที่ไหน
-- สถานะปัจจุบัน = แถวล่าสุดของแต่ละ purpose
CREATE TABLE IF NOT EXISTS user_consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('terms','privacy','location','marketing')),
  version TEXT NOT NULL,
  granted BOOLEAN NOT NULL,
  source TEXT NOT NULL DEFAULT 'resident-web',
  ip TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_consents_user_idx ON user_consents (user_id, purpose, created_at DESC);
