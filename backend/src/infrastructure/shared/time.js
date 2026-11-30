// เวลาประเทศไทย (UTC+7) สำหรับแบ่งวัน/ชั่วโมงของข้อมูลพลังงานและสถิติ
export const BKK_MS = 7 * 3600e3;
export const bkk = (d) => new Date(new Date(d).getTime() + BKK_MS);
export const dayKey = (d) => bkk(d).toISOString().slice(0, 10);
export const hourOf = (d) => bkk(d).getUTCHours();
export const dayStart = (key) => new Date(Date.parse(`${key}T00:00:00Z`) - BKK_MS);
export const addDays = (key, n) => new Date(Date.parse(`${key}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
