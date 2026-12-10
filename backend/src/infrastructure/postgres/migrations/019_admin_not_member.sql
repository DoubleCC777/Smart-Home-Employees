-- บัญชีแอดมินใช้เป็นบัญชีพนักงาน (คีย์ข้อมูล) จึงไม่ผูกกับบ้านใดเลย
-- 1) บ้านที่แอดมินเป็นเจ้าของอยู่คนเดียว: ตั้งลูกบ้านที่อยู่มานานที่สุด (ไม่ใช่แอดมิน) เป็นเจ้าของแทน
WITH adm AS (SELECT id FROM users WHERE platform_role = 'admin'),
lone AS (
  SELECT DISTINCT m.house_id FROM memberships m
  WHERE m.user_id IN (SELECT id FROM adm) AND m.role = 'owner' AND m.status = 'active'
    AND NOT EXISTS (SELECT 1 FROM memberships o WHERE o.house_id = m.house_id AND o.role = 'owner'
                    AND o.status = 'active' AND o.user_id NOT IN (SELECT id FROM adm))
)
UPDATE memberships SET role = 'owner', expires_at = NULL WHERE id IN (
  SELECT DISTINCT ON (x.house_id) x.id FROM memberships x JOIN lone l ON l.house_id = x.house_id
  WHERE x.status = 'active' AND x.role = 'member' AND x.user_id NOT IN (SELECT id FROM adm)
  ORDER BY x.house_id, x.created_at
);
-- 2) นำแอดมินออกจากทุกบ้าน
UPDATE memberships SET status = 'revoked'
WHERE status <> 'revoked' AND user_id IN (SELECT id FROM users WHERE platform_role = 'admin');
