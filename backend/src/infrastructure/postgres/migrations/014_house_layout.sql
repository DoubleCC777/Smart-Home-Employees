-- จัดบ้านของฉัน: ขนาดตัวบ้าน + เฟอร์นิเจอร์ (ห้องใช้ตาราง rooms เดิม · อุปกรณ์ใช้ smart_devices เดิม)
CREATE TABLE IF NOT EXISTS house_layouts (
  house_id UUID PRIMARY KEY REFERENCES houses(id) ON DELETE CASCADE,
  width REAL NOT NULL,
  depth REAL NOT NULL,
  floors INT NOT NULL DEFAULT 1 CHECK (floors BETWEEN 1 AND 4),
  furnished BOOLEAN NOT NULL DEFAULT true,       -- true = ใช้เฟอร์นิเจอร์ที่จัดเอง (false = ให้ระบบวางให้อัตโนมัติ)
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS house_furniture (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  house_id UUID NOT NULL REFERENCES houses(id) ON DELETE CASCADE,
  floor INT NOT NULL DEFAULT 1,
  kind TEXT NOT NULL,
  x REAL NOT NULL,          -- จุดกึ่งกลาง (เมตร)
  z REAL NOT NULL,
  rot INT NOT NULL DEFAULT 0 CHECK (rot IN (0, 90, 180, 270)),
  color TEXT,
  sort INT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS house_furniture_house_idx ON house_furniture (house_id, floor);
