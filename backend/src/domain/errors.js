// ข้อผิดพลาดของธุรกิจ: ชั้น HTTP แปลงเป็นรหัสสถานะให้เอง
export class AppError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const invalid = (m = 'invalid input') => new AppError(400, m);
export const unauthorized = (m = 'unauthorized') => new AppError(401, m);
export const paymentRequired = (m) => new AppError(402, m);
export const forbidden = (m = 'forbidden') => new AppError(403, m);
export const notFound = (m = 'not found') => new AppError(404, m);
export const tooMany = (m = 'too many requests') => new AppError(429, m);
export const conflict = (m) => new AppError(409, m);
export const tooLarge = (m = 'file too large') => new AppError(413, m);
