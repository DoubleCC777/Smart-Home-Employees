// ประเภทสถานที่ (projects.kind) และคำที่ใช้เรียกในหน้าจอตามประเภท
//   ใช้โครงเดียวกันทั้งหมด: สถานที่ (โครงการ) -> ยูนิต (บ้าน/ห้อง/โซน) -> อุปกรณ์
export const KIND = {
  village: { label: 'หมู่บ้าน', icon: 'mdi-home-group', color: '#ff7a45', place: 'โครงการ', unit: 'บ้าน', count: 'หลัง', owner: 'บริษัทผู้พัฒนา' },
  office: { label: 'บริษัท / สำนักงาน', icon: 'mdi-domain', color: '#14b8a6', place: 'สถานที่', unit: 'พื้นที่', count: 'พื้นที่', owner: 'ชื่อบริษัท (นิติบุคคล)' },
  factory: { label: 'โรงงาน', icon: 'mdi-factory', color: '#64748b', place: 'สถานที่', unit: 'พื้นที่', count: 'พื้นที่', owner: 'ชื่อบริษัท (นิติบุคคล)' },
  hotel: { label: 'โรงแรม', icon: 'mdi-bed-outline', color: '#ec4899', place: 'สถานที่', unit: 'ห้องพัก', count: 'ห้อง', owner: 'ชื่อบริษัท (นิติบุคคล)' },
  condo: { label: 'คอนโด', icon: 'mdi-office-building-outline', color: '#8b5cf6', place: 'สถานที่', unit: 'ห้องชุด', count: 'ห้อง', owner: 'นิติบุคคลอาคารชุด' },
};
export const kindOf = (k) => KIND[k] || KIND.village;

// กลุ่มเมนู: แต่ละหน้ารายการแสดงเฉพาะประเภทในกลุ่มของตัวเอง
export const GROUP = {
  homes: { title: 'โครงการ', sub: 'หมู่บ้านและโครงการที่อยู่อาศัย', kinds: ['village'], add: 'สร้างโครงการ', search: 'ค้นหาชื่อ / รหัส / จังหวัด / บริษัท', unitCol: 'บ้านในระบบ' },
  business: { title: 'บริษัทและโรงงาน', sub: 'สำนักงาน โรงงาน คลังสินค้า และไลน์ผลิตที่ติดตั้งระบบ', kinds: ['office', 'factory'], add: 'เพิ่มบริษัท / โรงงาน', search: 'ค้นหาชื่อ / รหัส / จังหวัด / บริษัท', unitCol: 'พื้นที่ในระบบ' },
  stay: { title: 'โรงแรมและคอนโด', sub: 'โรงแรม คอนโด และห้องพักที่ติดตั้งระบบ', kinds: ['hotel', 'condo'], add: 'เพิ่มโรงแรม / คอนโด', search: 'ค้นหาชื่อ / รหัส / จังหวัด / นิติบุคคล', unitCol: 'ห้องในระบบ' },
};
export const groupOfKind = (k) => Object.entries(GROUP).find(([, g]) => g.kinds.includes(k))?.[0] || 'homes';
export const GROUP_PATH = { homes: '/manage/projects', business: '/manage/companies', stay: '/manage/hotels' };

// ประเภทยูนิตที่เลือกได้ตามประเภทสถานที่
export const UNIT_TYPES = {
  village: ['detached', 'twin', 'townhome', 'commercial'],
  office: ['office_floor', 'zone', 'warehouse', 'common_area'],
  factory: ['production_line', 'zone', 'warehouse', 'office_floor', 'common_area'],
  hotel: ['hotel_room', 'common_area'],
  condo: ['condo', 'common_area'],
};
