-- ส่วนลูกบ้าน (Resident Web): ล็อกอินด้วยเบอร์โทร + OTP + PIN, ผังห้อง และอุปกรณ์สมาร์ทโฮมในบ้าน

-- PIN 6 หลักของลูกบ้าน (เก็บเฉพาะแฮช — คอลัมน์เดียวกับ PIN ของแอปมือถือ ใช้ PIN เดียวกันได้ทั้งสองที่) + ล็อกชั่วคราวเมื่อกรอกผิดหลายครั้ง
ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_hash TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_fails INT NOT NULL DEFAULT 0;  -- ใช้ร่วมกับ PIN ของแอปมือถือ (005_pin)
ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_set_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_failed INT NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_locked_until TIMESTAMPTZ;

-- รหัส OTP ทาง SMS (เก็บเฉพาะแฮช อายุสั้น จำกัดจำนวนครั้งที่ลอง)
CREATE TABLE IF NOT EXISTS resident_otps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'login',
  attempts INT NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  ip TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS resident_otps_phone_idx ON resident_otps (phone, created_at DESC);

-- ห้องในบ้าน: ตำแหน่งเป็นเมตรบนผังของชั้นนั้น (ใช้วาดบ้าน 3D)
CREATE TABLE IF NOT EXISTS rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  house_id UUID NOT NULL REFERENCES houses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'other' CHECK (kind IN ('living','dining','kitchen','bedroom','bathroom','hall','work','garage','other')),
  floor INT NOT NULL DEFAULT 1,
  x REAL NOT NULL DEFAULT 0,
  z REAL NOT NULL DEFAULT 0,
  w REAL NOT NULL DEFAULT 4,
  d REAL NOT NULL DEFAULT 4,
  sort INT NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'template' CHECK (source IN ('template','manual')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rooms_house_idx ON rooms (house_id, floor, sort);

-- อุปกรณ์สมาร์ทโฮมในบ้าน (ไฟ แอร์ ม่าน ปลั๊ก เซนเซอร์ และจุดวางกล้อง)
-- integration = ช่องทางเชื่อมจริง: simulated (ข้อมูลทดลอง) | tuya | homeassistant | matter | camera
CREATE TABLE IF NOT EXISTS smart_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  house_id UUID NOT NULL REFERENCES houses(id) ON DELETE CASCADE,
  room_id UUID REFERENCES rooms(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('light','ac','plug','curtain','camera','motion','temperature')),
  name TEXT NOT NULL,
  pos_x REAL NOT NULL DEFAULT 0,
  pos_y REAL NOT NULL DEFAULT 1,
  pos_z REAL NOT NULL DEFAULT 0,
  state JSONB NOT NULL DEFAULT '{}'::jsonb,
  online BOOLEAN NOT NULL DEFAULT true,
  reported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  integration TEXT NOT NULL DEFAULT 'simulated',
  external_id TEXT,
  camera_device_id UUID REFERENCES devices(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS smart_devices_house_idx ON smart_devices (house_id, room_id);
