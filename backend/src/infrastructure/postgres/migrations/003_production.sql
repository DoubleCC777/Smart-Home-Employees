-- ขยายระบบสู่ระดับใช้งานจริง: ข้อมูลโครงการ/บ้าน/ผู้ใช้/อุปกรณ์ละเอียดขึ้น, ใบแจ้งหนี้, ตั้งค่าระบบ,
-- เทมเพลตแจ้งเตือน, Geofence, การตั้งค่าแจ้งเตือนรายบ้าน, Web Push, ผูกบัญชี LINE

-- ---------- ผู้ใช้ ----------
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_status_check;
ALTER TABLE users ADD CONSTRAINT users_status_check CHECK (status IN ('active','suspended'));

-- ---------- โครงการ ----------
ALTER TABLE projects ADD COLUMN IF NOT EXISTS code TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS company TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS province TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS planned_units INT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'selling';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION;
ALTER TABLE projects DROP CONSTRAINT IF EXISTS projects_status_check;
ALTER TABLE projects ADD CONSTRAINT projects_status_check CHECK (status IN ('planning','selling','handover','completed'));
CREATE UNIQUE INDEX IF NOT EXISTS projects_code_uq ON projects(code) WHERE code IS NOT NULL;

-- ผู้ดูแลโครงการ (นิติบุคคล/ผู้พัฒนา) ที่แอดมินมอบหมาย นอกเหนือจากผู้สร้างโครงการ
CREATE TABLE IF NOT EXISTS project_staff (
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);

-- ---------- บ้าน ----------
ALTER TABLE houses ADD COLUMN IF NOT EXISTS house_no TEXT;
ALTER TABLE houses ADD COLUMN IF NOT EXISTS zone TEXT;
ALTER TABLE houses ADD COLUMN IF NOT EXISTS house_type TEXT NOT NULL DEFAULT 'detached';
ALTER TABLE houses ADD COLUMN IF NOT EXISTS area_sqm NUMERIC(8,2);
ALTER TABLE houses ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'vacant';
ALTER TABLE houses ADD COLUMN IF NOT EXISTS meter_no TEXT;
ALTER TABLE houses ADD COLUMN IF NOT EXISTS tariff TEXT NOT NULL DEFAULT 'normal';
ALTER TABLE houses ADD COLUMN IF NOT EXISTS solar_kwp NUMERIC(6,2) NOT NULL DEFAULT 0;
ALTER TABLE houses ADD COLUMN IF NOT EXISTS security_mode TEXT NOT NULL DEFAULT 'home';
ALTER TABLE houses ADD COLUMN IF NOT EXISTS note TEXT;
ALTER TABLE houses DROP CONSTRAINT IF EXISTS houses_status_check;
ALTER TABLE houses ADD CONSTRAINT houses_status_check CHECK (status IN ('vacant','reserved','transferred','occupied'));
ALTER TABLE houses DROP CONSTRAINT IF EXISTS houses_type_check;
ALTER TABLE houses ADD CONSTRAINT houses_type_check CHECK (house_type IN ('detached','twin','townhome','commercial','condo'));
ALTER TABLE houses DROP CONSTRAINT IF EXISTS houses_tariff_check;
ALTER TABLE houses ADD CONSTRAINT houses_tariff_check CHECK (tariff IN ('normal','tou'));
ALTER TABLE houses DROP CONSTRAINT IF EXISTS houses_mode_check;
ALTER TABLE houses ADD CONSTRAINT houses_mode_check CHECK (security_mode IN ('home','away','off'));
CREATE UNIQUE INDEX IF NOT EXISTS houses_unit_uq ON houses(project_id, unit_no);

-- ---------- อุปกรณ์ ----------
ALTER TABLE devices DROP CONSTRAINT IF EXISTS devices_kind_check;
ALTER TABLE devices ADD CONSTRAINT devices_kind_check CHECK (kind IN ('camera','doorbell','inverter','meter','hub','sensor'));
ALTER TABLE devices ADD COLUMN IF NOT EXISTS model TEXT;
ALTER TABLE devices ADD COLUMN IF NOT EXISTS serial TEXT;
ALTER TABLE devices ADD COLUMN IF NOT EXISTS firmware TEXT;
ALTER TABLE devices ADD COLUMN IF NOT EXISTS location TEXT;
ALTER TABLE devices ADD COLUMN IF NOT EXISTS ip TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS devices_serial_uq ON devices(serial) WHERE serial IS NOT NULL;
CREATE INDEX IF NOT EXISTS devices_house_idx ON devices(house_id);

-- ---------- แพ็กเกจ ----------
ALTER TABLE packages ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE packages ADD COLUMN IF NOT EXISTS features JSONB NOT NULL DEFAULT '[]';
ALTER TABLE packages ADD COLUMN IF NOT EXISTS sort INT NOT NULL DEFAULT 0;

-- ---------- ใบแจ้งหนี้ค่าบริการรายเดือน ----------
CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  no TEXT UNIQUE NOT NULL,
  house_id UUID NOT NULL REFERENCES houses(id) ON DELETE CASCADE,
  package_name TEXT NOT NULL,
  period TEXT NOT NULL,                     -- YYYY-MM
  amount NUMERIC(10,2) NOT NULL,            -- ก่อน VAT
  vat NUMERIC(10,2) NOT NULL DEFAULT 0,
  total NUMERIC(10,2) NOT NULL,
  status TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('issued','paid','overdue','void')),
  due_date DATE NOT NULL,
  paid_at TIMESTAMPTZ,
  pay_method TEXT,
  pay_ref TEXT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (house_id, period)
);
CREATE INDEX IF NOT EXISTS invoices_period_idx ON invoices(period);
CREATE INDEX IF NOT EXISTS invoices_status_idx ON invoices(status);

-- ---------- ตั้งค่าระบบ (LINE, VAPID, ข้อมูลบริษัท, อัตราค่าไฟ) ----------
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- เทมเพลตข้อความแจ้งเตือน (ตามชนิดเหตุการณ์) ----------
CREATE TABLE IF NOT EXISTS notification_templates (
  event_type TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info','warning','critical')),
  enabled BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- การตั้งค่าแจ้งเตือนของผู้ใช้ รายบ้าน ----------
CREATE TABLE IF NOT EXISTS notification_prefs (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  house_id UUID NOT NULL REFERENCES houses(id) ON DELETE CASCADE,
  event_types JSONB NOT NULL DEFAULT '[]',   -- ชนิดที่ปิดไว้ (ว่าง = รับทั้งหมด)
  channels JSONB NOT NULL DEFAULT '{"inapp":true,"push":true,"line":true}',
  quiet_from TIME,
  quiet_to TIME,
  away_only BOOLEAN NOT NULL DEFAULT false, -- แจ้งคน/รถ/สัตว์ เฉพาะตอนโหมดไม่อยู่บ้าน
  PRIMARY KEY (user_id, house_id)
);

-- ---------- ผูกบัญชี LINE ----------
ALTER TABLE notification_channels ADD COLUMN IF NOT EXISTS line_link_code TEXT;
ALTER TABLE notification_channels ADD COLUMN IF NOT EXISTS line_link_expires TIMESTAMPTZ;
ALTER TABLE notification_channels ADD COLUMN IF NOT EXISTS line_linked_at TIMESTAMPTZ;
ALTER TABLE notification_channels ADD COLUMN IF NOT EXISTS line_display_name TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS nc_line_code_uq ON notification_channels(line_link_code) WHERE line_link_code IS NOT NULL;

-- ---------- Web Push ----------
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT UNIQUE NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_ok_at TIMESTAMPTZ
);

-- ---------- Geofence และสถานะอยู่/ไม่อยู่บ้าน ----------
CREATE TABLE IF NOT EXISTS geofences (
  house_id UUID PRIMARY KEY REFERENCES houses(id) ON DELETE CASCADE,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  radius_m INT NOT NULL DEFAULT 150,
  auto_arm BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS presence (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  house_id UUID NOT NULL REFERENCES houses(id) ON DELETE CASCADE,
  state TEXT NOT NULL CHECK (state IN ('home','away')),
  distance_m INT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, house_id)
);

CREATE INDEX IF NOT EXISTS memberships_house_idx ON memberships(house_id);
CREATE INDEX IF NOT EXISTS audit_at_idx ON audit_logs(at);
