-- ใบแจ้งหนี้หลายแบบ: ค่าแพ็กเกจรายเดือน (เดือนละ 1 ใบต่อบ้านเหมือนเดิม) + ค่าบริการอื่น (ติดตั้ง/อุปกรณ์/ซ่อม ฯลฯ ออกกี่ใบก็ได้)
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'package';
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_house_id_period_key;
CREATE UNIQUE INDEX IF NOT EXISTS invoices_package_once ON invoices(house_id, period) WHERE kind = 'package';
