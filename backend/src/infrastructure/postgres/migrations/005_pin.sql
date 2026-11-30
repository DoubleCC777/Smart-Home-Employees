-- PIN 6 หลักสำหรับเข้าสู่ระบบครั้งต่อไป (ครั้งแรกใช้อีเมล+รหัสผ่าน) · ใส่ผิดเกินกำหนดจะล็อก PIN จนกว่าจะเข้าด้วยรหัสผ่าน
ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_hash TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_fails INT NOT NULL DEFAULT 0;
