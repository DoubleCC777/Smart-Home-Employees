-- เลือกได้ว่าอุปกรณ์ที่สั่งเปิด-ปิดได้ จะมีปุ่มในกรอบ "ควบคุมอุปกรณ์" หรือไม่ (ค่าเริ่มต้น = มี)
ALTER TABLE devices ADD COLUMN IF NOT EXISTS show_control BOOLEAN NOT NULL DEFAULT true;
