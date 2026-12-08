# เว็บลูกบ้าน (Resident Web) · ส่วนที่ 1

Vue 3 + TypeScript + Vite + Vuetify 3 + Three.js + Pinia + Vue Router + Axios + GSAP

เปิดที่ `http://localhost:3001/resident/` (เซิร์ฟเวอร์เดียวกับหลังบ้าน)

## สิ่งที่มีในส่วนที่ 1
- เข้าสู่ระบบด้วย **เบอร์โทร** → ครั้งแรก/ลืม PIN ยืนยันด้วย **OTP ทาง SMS** → ตั้ง **PIN 6 หลัก**
- ครั้งต่อไป: เบอร์ + PIN · เปิดแอปใหม่หรือหายไปเกิน 5 นาทีต้องใส่ PIN (ล็อกหน้าจอ)
- กด PIN ผิด 5 ครั้ง ล็อก 15 นาที · ห้าม PIN เลขเรียง/เลขซ้ำ · OTP หมดอายุ 5 นาที ขอใหม่ได้ทุก 60 วินาที
- เบอร์ต้องลงทะเบียนและได้รับอนุมัติจากหลังบ้าน (นิติบุคคล/เจ้าของบ้าน) ก่อน
- หน้า Home: บ้าน 3D หมุน/ซูม/แตะห้อง/เปลี่ยนชั้น/หลังคา + จุดอุปกรณ์บนบ้าน + แผงข้อมูลห้อง/อุปกรณ์
- ห้อง · อุปกรณ์ (ดูสถานะ) · แจ้งเตือน · โปรไฟล์ (เปลี่ยน PIN, ล็อกหน้าจอ, ออกจากระบบ)
- รองรับมือถือ (เมนูล่าง + แผ่นเลื่อนขึ้น) แท็บเล็ต และจอใหญ่ (เมนูซ้าย + แผงขวา)

## ส่วนถัดไป
2. สั่งงานอุปกรณ์ (`POST /api/resident/devices/:id/control`) + อัปเดตสด (Socket.IO) + ยืนยันสถานะจากหลังบ้าน
3. ตัวละคร (Avatar) เดินในบ้าน + คำสั่ง "ไปห้องนั่งเล่น / ปิดไฟห้องนอน"
4. ศูนย์ความปลอดภัย · ระบบอัตโนมัติ (Scene) · ตั้งค่า

## รัน
```bash
# ครั้งแรก (จากโฟลเดอร์ smarthome)
npm --prefix resident-web install
npm --prefix resident-web run build     # ได้ resident-web/dist ที่หลังบ้านเสิร์ฟให้
npm start                                # แล้วเปิด http://localhost:3001/resident/

# แก้โค้ดแบบเห็นผลทันที (ต้องเปิดหลังบ้านไว้ด้วย)
npm --prefix resident-web run dev        # เปิด http://localhost:5174/resident/
```

ตั้งค่าใน `resident-web/.env` (ดู `.env.example`):
- `VITE_API_BASE` ที่อยู่ API (ค่าเริ่มต้น `/api`)
- `VITE_PROXY_TARGET` หลังบ้านตอน dev (ค่าเริ่มต้น `http://localhost:3001`)
- `VITE_USE_MOCK=true` ใช้ข้อมูลจำลองทั้งหมดโดยไม่ต้องเปิดหลังบ้าน (OTP = 123456)

## บัญชีทดลอง (ข้อมูลเดโม)
| เบอร์ | ชื่อ | สิทธิ์ |
|---|---|---|
| 081-234-5678 | คุณสมชาย (เจ้าของบ้าน A-07, S-03) | owner |
| 089-876-5432 | คุณมาลี (สมาชิกบ้าน A-07) | member |
| 086-111-2233 | แม่บ้าน สมศรี | guest |

ครั้งแรกระบบจะส่ง OTP — ยังไม่ได้ต่อ SMS จริง รหัสจะขึ้นในกล่องสีส้มบนหน้าจอ (และในหน้าต่างเซิร์ฟเวอร์)

## API ที่ใช้ (หลังบ้าน `/api/resident/*`)
| Method | Path | หมายเหตุ |
|---|---|---|
| POST | `/resident/auth/start` | ตรวจเบอร์ → `next: otp | pin` |
| POST | `/resident/auth/otp/request` · `/otp/verify` | ส่ง/ยืนยัน OTP |
| POST | `/resident/auth/pin/setup` · `/pin/login` · `/pin/unlock` · `/pin/change` | PIN |
| GET | `/resident/me` · `/resident/houses` | ผู้ใช้และบ้านที่เป็นสมาชิก |
| GET | `/resident/dashboard?house_id=` | ข้อมูลหน้า Home ครบในคำขอเดียว |
| GET | `/resident/rooms` · `/resident/devices` · `/resident/cameras` | ต้องส่ง `house_id` |
| GET | `/resident/security/events` · `/resident/notifications` | |

ทุกเส้นทางตรวจว่าเป็นสมาชิกบ้านนั้นจริง (ลองขอบ้านอื่นได้ `403 forbidden`) · ไม่ส่ง RTSP URL / IP / รหัสกล้อง

## PDPA
- `components/pdpa/ConsentForm.vue` ฟอร์มขอความยินยอม (ใช้ทั้งในหน้า Login และหน้า `/consent`)
- `components/pdpa/LegalDialog.vue` เอกสารฉบับเต็ม (เต็มจอบนมือถือ)
- `services/consent.service.ts` → `/api/resident/legal`, `/api/resident/consents`
- ล็อกอินอยู่แล้วแต่เงื่อนไขเปลี่ยนเวอร์ชัน → router guard พาไป `/consent` ก่อนใช้งานต่อ
- โหมดข้อมูลจำลอง: ความยินยอมเก็บใน localStorage (`mock_consents`)
