export const PLATFORM = Object.freeze({ ADMIN: 'admin', DEVELOPER: 'developer', USER: 'user' });
export const HOUSE = Object.freeze({ OWNER: 'owner', MEMBER: 'member', GUEST: 'guest' });

// แอดมินและนิติบุคคล/ผู้พัฒนา = ฝั่งจัดการ (เห็นสถิติ ไม่เห็นเนื้อหาส่วนตัวในบ้าน)
export const isManager = (platformRole) => platformRole === PLATFORM.ADMIN || platformRole === PLATFORM.DEVELOPER;
export const isPlatformRole = (r) => Object.values(PLATFORM).includes(r);
export const isHouseRole = (r) => Object.values(HOUSE).includes(r);
