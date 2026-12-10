-- ปุ่มควบคุมล็อกเปิดเสมอ: อุปกรณ์ที่เคยถูกซ่อนให้กลับมามีปุ่มในกรอบควบคุม
UPDATE devices SET show_control = true WHERE show_control = false;
