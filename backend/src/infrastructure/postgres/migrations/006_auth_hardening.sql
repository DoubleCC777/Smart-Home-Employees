-- ความปลอดภัยการยืนยันตัวตน: ล็อกบัญชีเมื่อใส่รหัสผ่านผิดซ้ำ + ยกเลิกเซสชันเก่าเมื่อเปลี่ยน/รีเซ็ตรหัสผ่าน
ALTER TABLE users ADD COLUMN IF NOT EXISTS login_fails INT NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS sessions_valid_after TIMESTAMPTZ;
