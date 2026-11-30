import { forbidden, notFound } from '../domain/errors.js';
import { PLATFORM, isManager } from '../domain/roles.js';

/**
 * นโยบายสิทธิ์ (ใช้ซ้ำทุกกรณีใช้งาน) — กฎสำคัญ:
 *  - นิติบุคคล/ผู้พัฒนา เห็นเฉพาะโครงการที่ตัวเองสร้างหรือได้รับมอบหมาย
 *  - แอดมินและนิติบุคคล ไม่เห็นเนื้อหาส่วนตัวของบ้าน (เหตุการณ์ รูป วิดีโอ ตำแหน่ง กล่องแจ้งเตือน)
 */
export function createAccessService({ memberships, projects }) {
  const managesHouse = async (user, houseId) => {
    if (user.role === PLATFORM.ADMIN) return true;
    if (user.role === PLATFORM.DEVELOPER) return projects.managesHouse(user.id, houseId);
    return false;
  };
  return {
    managesHouse,
    managerScope: (user) => (user.role === PLATFORM.ADMIN ? null : user.id),
    requireManagerRole(user) { if (!isManager(user.role)) throw forbidden(); },
    requireAdmin(user) { if (user.role !== PLATFORM.ADMIN) throw forbidden(); },
    async requireProjectAccess(user, projectId) {
      if (!isManager(user.role)) throw forbidden();
      const p = await projects.findById(projectId);
      if (!p) throw notFound('project not found');
      if (user.role === PLATFORM.DEVELOPER && !(await projects.managesProject(user.id, projectId))) throw forbidden();
      return p;
    },
    /** สมาชิกที่ใช้งานอยู่ของบ้าน — ข้อมูลส่วนตัว: เหตุการณ์ รูป วิดีโอ ตำแหน่ง */
    async requireMember(user, houseId) {
      const role = await memberships.activeRole(user.id, houseId);
      if (!role) throw forbidden();
      return role;
    },
    /** สมาชิกที่ไม่ใช่ผู้เข้าชั่วคราว */
    async requireResident(user, houseId) {
      const role = await memberships.activeRole(user.id, houseId);
      if (!role || role === 'guest') throw forbidden();
      return role;
    },
    async requireOwner(user, houseId) {
      if ((await memberships.activeRole(user.id, houseId)) !== 'owner') throw forbidden('เฉพาะเจ้าของบ้าน');
    },
    /** สมาชิก หรือผู้ดูแลบ้านนี้ — ข้อมูลที่ไม่ใช่เนื้อหาส่วนตัว (อุปกรณ์ กฎ พลังงาน แพ็กเกจ) */
    async requireAccess(user, houseId) {
      const role = await memberships.activeRole(user.id, houseId);
      if (role) return role;
      if (await managesHouse(user, houseId)) return 'manager';
      throw forbidden();
    },
    async requireOwnerOrManager(user, houseId) {
      const role = await memberships.activeRole(user.id, houseId);
      if (role === 'owner') return 'owner';
      if (await managesHouse(user, houseId)) return 'manager';
      throw forbidden();
    },
    async requireManagerOfHouse(user, houseId) {
      if (!(await managesHouse(user, houseId))) throw forbidden();
    },
  };
}
