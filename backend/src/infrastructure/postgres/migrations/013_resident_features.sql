-- เว็บลูกบ้าน ส่วนที่ 2–4: สั่งงานอุปกรณ์ (มีผลยืนยันจากหลังบ้าน) · ฉากอัตโนมัติ · ลงทะเบียนเองสำหรับเบอร์ใหม่

-- คำสั่งไปยังอุปกรณ์ในบ้าน 3D: pending → confirmed (อุปกรณ์/ฮับยืนยัน) | failed | unconfirmed (ไม่มีการตอบภายในเวลา)
CREATE TABLE IF NOT EXISTS smart_commands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  house_id UUID NOT NULL REFERENCES houses(id) ON DELETE CASCADE,
  device_id UUID NOT NULL REFERENCES smart_devices(id) ON DELETE CASCADE,
  patch JSONB NOT NULL,
  source TEXT NOT NULL DEFAULT 'app',          -- app | scene:<key> | schedule:<key>
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','failed','unconfirmed')),
  message TEXT,
  requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS smart_commands_house_idx ON smart_commands (house_id, created_at DESC);
CREATE INDEX IF NOT EXISTS smart_commands_pending_idx ON smart_commands (status, created_at) WHERE status = 'pending';

-- ฉากสำเร็จรูปของแต่ละบ้าน (กลับบ้าน ออกจากบ้าน เข้านอน ตื่นนอน ไปเที่ยว) — แก้รายการอุปกรณ์และตั้งเวลาได้
CREATE TABLE IF NOT EXISTS resident_scenes (
  house_id UUID NOT NULL REFERENCES houses(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  actions JSONB NOT NULL DEFAULT '[]'::jsonb,   -- [{device_id, patch}]
  mode TEXT CHECK (mode IN ('home','away','off')),
  schedule_time TEXT,                            -- 'HH:MM' เวลาไทย
  schedule_days INT[] NOT NULL DEFAULT '{}',     -- 0=อาทิตย์ … 6=เสาร์ (ว่าง = ทุกวัน)
  schedule_on BOOLEAN NOT NULL DEFAULT false,
  last_run_at TIMESTAMPTZ,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (house_id, key)
);

-- ลงทะเบียนเอง: คนที่ยังไม่มีเบอร์ในระบบ ส่งชื่อ + บ้านเลขที่ ให้นิติบุคคลอนุมัติ (ใช้ตารางคำขอเปิดใช้งานเดิม)
ALTER TABLE resident_activations ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE resident_activations DROP CONSTRAINT IF EXISTS resident_activations_purpose_check;
ALTER TABLE resident_activations ADD CONSTRAINT resident_activations_purpose_check CHECK (purpose IN ('activate','reset','register'));
ALTER TABLE resident_activations ADD COLUMN IF NOT EXISTS reg_name TEXT;
ALTER TABLE resident_activations ADD COLUMN IF NOT EXISTS reg_project_id UUID REFERENCES projects(id) ON DELETE SET NULL;
ALTER TABLE resident_activations ADD COLUMN IF NOT EXISTS reg_unit_no TEXT;
ALTER TABLE resident_activations ADD COLUMN IF NOT EXISTS reg_house_id UUID REFERENCES houses(id) ON DELETE SET NULL;
ALTER TABLE resident_activations ADD COLUMN IF NOT EXISTS reg_relation TEXT;   -- เจ้าของ / สมาชิกครอบครัว / ผู้เช่า (ลูกบ้านเลือก นิติบุคคลกำหนดสิทธิ์จริงตอนอนุมัติ)
