-- รันเพิ่มกับฐานข้อมูลที่สร้างไว้แล้ว:
-- docker compose exec -T postgres psql -U smart smarthome < backend/sql/002_backoffice.sql

CREATE TABLE IF NOT EXISTS packages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE NOT NULL,
  price_month NUMERIC(10,2) NOT NULL DEFAULT 0,
  camera_limit INT NOT NULL DEFAULT 2,
  video_days INT NOT NULL DEFAULT 7,
  active BOOLEAN NOT NULL DEFAULT true
);

INSERT INTO packages(name, price_month, camera_limit, video_days) VALUES
  ('Basic', 199, 2, 7),
  ('Standard', 299, 4, 14),
  ('Premium', 499, 8, 30)
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  house_id UUID UNIQUE NOT NULL REFERENCES houses(id),
  package_id UUID NOT NULL REFERENCES packages(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('trial','active','expired','cancelled')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  house_id UUID NOT NULL REFERENCES houses(id),
  kind TEXT NOT NULL CHECK (kind IN ('camera','inverter','hub','sensor')),
  name TEXT NOT NULL,
  stream_url TEXT,
  status TEXT NOT NULL DEFAULT 'offline' CHECK (status IN ('online','offline')),
  last_seen TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS detection_rules (
  house_id UUID PRIMARY KEY REFERENCES houses(id),
  enabled BOOLEAN NOT NULL DEFAULT true,
  dwell_seconds INT NOT NULL DEFAULT 180,
  cooldown_minutes INT NOT NULL DEFAULT 15,
  active_from TIME NOT NULL DEFAULT '00:00',
  active_to TIME NOT NULL DEFAULT '23:59'
);

CREATE TABLE IF NOT EXISTS notification_channels (
  user_id UUID PRIMARY KEY REFERENCES users(id),
  push_enabled BOOLEAN NOT NULL DEFAULT true,
  line_enabled BOOLEAN NOT NULL DEFAULT false,
  line_user_id TEXT
);
