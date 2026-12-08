// รูปโปรไฟล์ (avatar) ตามบทบาท · ยังไม่มีระบบอัปโหลดรูปรายคน
// แอดมินใช้รูปใน frontend/public/avatars/admin.jpg (เปลี่ยนรูปได้โดยแทนที่ไฟล์นั้น) · บทบาทอื่นแสดงตัวอักษรแรกของชื่อเหมือนเดิม
const ROLE_AVATAR = { admin: '/avatars/admin.jpg' };
export const avatarFor = (user) => ROLE_AVATAR[user?.platform_role] || null;
