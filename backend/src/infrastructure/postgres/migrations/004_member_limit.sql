-- จำกัดจำนวนสมาชิกในบ้านตามแพ็กเกจ (นับเจ้าของบ้าน ลูกบ้าน และผู้เข้าชั่วคราวที่ยังใช้งานได้)
ALTER TABLE packages ADD COLUMN IF NOT EXISTS member_limit INT NOT NULL DEFAULT 4;
UPDATE packages SET member_limit = 4  WHERE name = 'Basic';
UPDATE packages SET member_limit = 8  WHERE name = 'Standard';
UPDATE packages SET member_limit = 15 WHERE name = 'Premium';
