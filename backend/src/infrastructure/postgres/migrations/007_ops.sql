-- ควบคุมอุปกรณ์ · แจ้งใบแจ้งหนี้อัตโนมัติ · PDPA (ความยินยอม + คำขอข้อมูลส่วนบุคคล)

-- ---------- ควบคุมอุปกรณ์ ----------
ALTER TABLE devices DROP CONSTRAINT IF EXISTS devices_kind_check;
ALTER TABLE devices ADD CONSTRAINT devices_kind_check
  CHECK (kind IN ('camera','doorbell','inverter','meter','hub','sensor','light','switch','lock','siren'));
ALTER TABLE devices ADD COLUMN IF NOT EXISTS state JSONB NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS device_commands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  house_id UUID NOT NULL REFERENCES houses(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done','failed')),
  requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
  result TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  done_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS device_commands_pending_idx ON device_commands(house_id, status);
CREATE INDEX IF NOT EXISTS device_commands_device_idx ON device_commands(device_id, created_at DESC);

-- ---------- ใบแจ้งหนี้: บันทึกการแจ้งลูกค้า ----------
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS reminded_at TIMESTAMPTZ;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS overdue_notice_at TIMESTAMPTZ;

-- ---------- PDPA ----------
CREATE TABLE IF NOT EXISTS consents (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,                 -- privacy | location
  version TEXT NOT NULL,
  accepted BOOLEAN NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind)
);

CREATE TABLE IF NOT EXISTS data_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  user_email TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('delete','export')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done','rejected')),
  reason TEXT,
  result_note TEXT,
  handled_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  handled_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS data_requests_status_idx ON data_requests(status, created_at DESC);
