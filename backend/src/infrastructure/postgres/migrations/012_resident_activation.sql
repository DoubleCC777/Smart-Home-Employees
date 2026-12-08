-- เปิดใช้งานบัญชีลูกบ้าน / ตั้ง PIN ใหม่ แบบให้หลังบ้าน (นิติบุคคล/แอดมิน) อนุมัติ — ใช้แทน OTP ทาง SMS
CREATE TABLE IF NOT EXISTS resident_activations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  phone TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'activate' CHECK (purpose IN ('activate','reset')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled','completed','expired')),
  secret_hash TEXT NOT NULL,          -- รหัสลับของเครื่องที่ส่งคำขอ (เก็บเฉพาะแฮช) ใช้ตั้ง PIN หลังอนุมัติ
  verify_code TEXT NOT NULL,          -- รหัส 4 หลักที่ขึ้นบนจอลูกบ้าน — หลังบ้านต้องถามจากลูกบ้านแล้วกรอกตอนอนุมัติ
  code_attempts INT NOT NULL DEFAULT 0,
  consents JSONB,                     -- ความยินยอม PDPA ที่เลือกไว้ บันทึกจริงเมื่อเปิดใช้งานสำเร็จ
  ip TEXT,
  user_agent TEXT,
  reviewed_by UUID REFERENCES users(id),
  reviewed_at TIMESTAMPTZ,
  reason TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS resident_activations_status_idx ON resident_activations (status, created_at DESC);
CREATE INDEX IF NOT EXISTS resident_activations_user_idx ON resident_activations (user_id, created_at DESC);
