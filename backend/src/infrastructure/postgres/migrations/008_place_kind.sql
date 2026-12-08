-- ประเภทสถานที่ของ "โครงการ" — ใช้โครงเดิม (โครงการ -> ยูนิต -> อุปกรณ์) กับลูกค้าธุรกิจด้วย
--   village = หมู่บ้าน (เดิมทั้งหมด) · office = บริษัท/สำนักงาน · factory = โรงงาน · hotel = โรงแรม · condo = คอนโด
ALTER TABLE projects ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'village';
ALTER TABLE projects DROP CONSTRAINT IF EXISTS projects_kind_check;
ALTER TABLE projects ADD CONSTRAINT projects_kind_check CHECK (kind IN ('village','office','factory','hotel','condo'));
CREATE INDEX IF NOT EXISTS projects_kind_idx ON projects(kind);

-- ข้อมูลองค์กร (ลูกค้าธุรกิจใช้ออกใบกำกับภาษี / ติดต่อ)
ALTER TABLE projects ADD COLUMN IF NOT EXISTS tax_id TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS contact_name TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS contact_email TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS open_hours TEXT;

-- ประเภทยูนิตเพิ่ม: พื้นที่ในบริษัท/โรงงาน และห้องในโรงแรม
ALTER TABLE houses DROP CONSTRAINT IF EXISTS houses_type_check;
ALTER TABLE houses ADD CONSTRAINT houses_type_check CHECK (house_type IN (
  'detached','twin','townhome','commercial','condo',
  'office_floor','zone','production_line','warehouse','hotel_room','common_area'));
