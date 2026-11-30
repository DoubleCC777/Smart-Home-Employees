# Smart Home 3-in-1 (กล้อง · โซลาร์/ไฟฟ้า · เชื่อมบ้าน)

ระบบบ้านอัจฉริยะสำหรับขายให้โครงการบ้าน: เว็บหลังบ้าน (แอดมิน/นิติบุคคล) + เว็บแอปลูกบ้าน
Vue 3 + Vuetify · Node.js (Fastify, Clean Architecture) · PostgreSQL (ข้อมูลถาวร) · MongoDB (ข้อมูลชั่วคราว + รูป/วิดีโอ GridFS)

## เริ่มใช้งาน (Windows / Mac / Linux — ไม่ต้องใช้ Docker)
```bash
npm run setup                            # ติดตั้งทั้งหมด + build หน้าเว็บ
copy backend\.env.example backend\.env   # (Mac/Linux: cp) แล้วแก้ค่า
npm start                                # เปิด http://localhost:3000
```
Windows PowerShell ขึ้น "running scripts is disabled": รัน `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` ครั้งเดียว (หรือพิมพ์ `npm.cmd` แทน `npm`)

### ค่าใน `backend/.env`
| ค่า | ความหมาย |
|---|---|
| `PG_URL` | `postgres://ผู้ใช้:รหัส@localhost:5432/smarthome` ระบบสร้างฐานข้อมูลและตารางให้เอง · ไม่ใส่ = ใช้ Postgres ในตัว (ทดลอง) |
| `MONGO_URL` | `mongodb://localhost:27017/smarthome` เก็บเหตุการณ์ พลังงานรายชั่วโมง กล่องแจ้งเตือน รูปและวิดีโอ (GridFS) · ต่อไม่ได้ = เก็บเป็นไฟล์ใน `backend/data` |
| `JWT_SECRET` | ข้อความสุ่มยาวๆ (บังคับเปลี่ยนเมื่อ `NODE_ENV=production`) |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | บัญชีแอดมินแรก |
| `SEED_DEMO` | `1` = ฐานข้อมูลว่างจะสร้างข้อมูลเดโม 3 โครงการ 120 หลัง · ใช้งานจริงตั้ง `0` |
| `PUBLIC_URL` | URL สาธารณะ (ลิงก์ในข้อความ LINE) |

รหัสผ่าน Postgres ผิด → Terminal จะบอก `password authentication failed` ให้ตรวจรหัสใน DBeaver หรือลบบรรทัด `PG_URL` เพื่อใช้ฐานข้อมูลในตัว

### คำสั่งที่ใช้บ่อย
- `npm run dev:api` + `npm run dev:web` — โหมดพัฒนา (หน้าเว็บที่ :5173)
- `npm test` — ทดสอบ (ค่าไฟ, นโยบายแจ้งเตือน, LINE webhook, สื่อ, dwell)
- `npm run reset-admin -- อีเมล รหัสใหม่` — ลืมรหัสแอดมิน
- `npm run reset-db -- --yes` — ล้างข้อมูลทั้งหมดแล้วเริ่มใหม่ (ได้ข้อมูลเดโมชุดใหม่)

### บัญชีเดโม (รหัส `demo1234`)
`owner@demo.local` เจ้าของบ้าน 2 หลัง · `member@demo.local` ลูกบ้าน · `guest@demo.local` ผู้เข้าชั่วคราว · `juristic@demo.local` นิติบุคคลโครงการกรีนเนอรี่ · `owner001…@demo.local` เจ้าของบ้านอื่นๆ
หน้าเข้าสู่ระบบมีปุ่มเข้าใช้บัญชีเดโมให้กด (เฉพาะโหมดพัฒนา)

## ฟีเจอร์
**ลูกบ้าน** — แดชบอร์ดบ้าน (กล้อง/ภาพล่าสุด เหตุการณ์ ไฟวันนี้ ค่าไฟคาดการณ์ ใครอยู่บ้าน) · โหมด อยู่บ้าน/ไม่อยู่บ้าน/ปิดแจ้งเตือน · ไทม์ไลน์เหตุการณ์ กรองตามชนิด/กล้อง/วันที่ ดูภาพ-คลิป รับทราบ แนบไฟล์ · กล้องและอุปกรณ์ + กฎตรวจจับคนยืนนาน · พลังงาน: รายวัน/รายชั่วโมง/รายเดือน ซื้อ-ใช้เอง-ขายคืน ค่าไฟอัตราก้าวหน้าเทียบ TOU และเงินที่โซลาร์ช่วยประหยัด · สมาชิกและเชิญด้วย QR (อนุมัติ/เปลี่ยนบทบาท/ผู้เข้าชั่วคราวมีวันหมดอายุ) · Geofence บนแผนที่ เปิด-ปิดโหมดอัตโนมัติเมื่อทุกคนออกจากบ้าน · ตั้งค่าแจ้งเตือนรายบ้าน (ชนิด ช่องทาง ช่วงห้ามรบกวน) · กล่องแจ้งเตือน · แพ็กเกจและใบแจ้งหนี้

**แจ้งเตือนจริง** — In-app (กระดิ่ง) · Web Push (VAPID สร้างอัตโนมัติ, service worker) · LINE Messaging API (ผูกบัญชีด้วยรหัส 6 หลักผ่าน webhook ที่ตรวจลายเซ็น) · บันทึกผลการส่งทุกช่องทาง · เทมเพลตข้อความแก้ได้

**แอดมิน** — ภาพรวม (MRR ยอดค้างรับ กราฟรายได้ เหตุการณ์ทั้งระบบ แพ็กเกจ สถานะบ้าน) · โครงการ (สร้าง/แก้ไข มอบหมายนิติบุคคล สร้างบ้านหลายหลัง) · บ้านทั้งหมด (ค้นหา/กรอง/แบ่งหน้า แก้ไข ตั้งแพ็กเกจ QR ส่งมอบบ้าน ติดตั้งอุปกรณ์) · อุปกรณ์ทั้งระบบ · ผู้ใช้ (สร้าง รหัสชั่วคราว ระงับ รีเซ็ตรหัส) · การเงิน (ออกใบแจ้งหนี้รายเดือน รับชำระ ค้างชำระอัตโนมัติ ใบแจ้งหนี้ฉบับพิมพ์/PDF) · แพ็กเกจ · ระบบแจ้งเตือน (ตั้ง LINE OA/Push เทมเพลต บันทึกการส่ง) · ตั้งค่าระบบ (ข้อมูลบริษัท ค่า Ft/VAT/TOU โหมดเดโม) · Audit log

**นิติบุคคล/ผู้พัฒนา** — เห็นเฉพาะโครงการที่สร้างหรือได้รับมอบหมาย: โครงการ บ้าน อุปกรณ์ QR ส่งมอบ

**ความเป็นส่วนตัว** — แอดมินและนิติบุคคลไม่เห็นเหตุการณ์ ภาพ วิดีโอ ตำแหน่ง หรือข้อความแจ้งเตือนของลูกบ้าน (เห็นเฉพาะสถิติ/ผลการส่ง) · ลิงก์รูป-วิดีโอหมดอายุใน 10 นาที · ลบสื่ออัตโนมัติตามอายุของแพ็กเกจ · บัญชีที่ถูกระงับออกจากระบบทันที

## ตั้งค่า LINE (แจ้งเตือนผ่าน LINE)
1. สร้าง LINE Official Account → เปิด Messaging API ใน LINE Developers Console
2. ในเว็บ: เมนู **ระบบแจ้งเตือน** → ใส่ Channel access token, Channel secret, LINE ID ของ OA → เปิดใช้งาน → กด "ทดสอบการเชื่อมต่อ"
3. ตั้ง Webhook URL เป็น `https://<โดเมนของคุณ>/api/webhooks/line` (ต้องเป็น https สาธารณะ — ทดสอบบนเครื่องใช้ ngrok/Cloudflare Tunnel ได้)
4. ผู้ใช้: เมนู **บัญชีและช่องทางแจ้งเตือน** → "เชื่อมบัญชี LINE" → เพิ่มเพื่อน OA แล้วส่งรหัส 6 หลัก

Web Push ใช้ได้ทันทีบน `http://localhost` หรือ https (iPhone ต้องเพิ่มเว็บไปหน้าจอโฮมก่อน)

## โครงสร้างโค้ด (Clean Architecture)
```
backend/src
  domain/          กฎธุรกิจล้วน: ค่าไฟ (tariff), พลังงาน, นโยบายแจ้งเตือน, ชนิดเหตุการณ์, geofence, dwell, ใบแจ้งหนี้
  application/     use-case: auth, house, invitation, device, rule, billing, energy, event, media,
                   notification, geofence, settings, admin, jobs (งานตามรอบ), seed (ข้อมูลเดโม)
  infrastructure/  postgres/ (SQL + migrations) · mongo/ (events, energy bucket รายวัน, notifications, GridFS)
                   local/ (สำรองเมื่อไม่มี MongoDB) · notify/ (LINE, Web Push) · security/ · qr
  interfaces/http/ Fastify routes ทั้งหมดอยู่ใต้ /api
  composition.js   ประกอบทุกชั้น · main.js จุดเริ่มระบบ
backend/assets/demo ภาพ/คลิปตัวอย่างสำหรับเหตุการณ์จำลอง
frontend/src
  pages/           Home, Inbox, Account, house/* (8 แท็บ), admin/* (13 หน้า), InvoicePrint
  components/      Chart, MapPicker (Leaflet/OSM), StatCard, HouseTable, ฟอร์มต่างๆ
  lib/             format, push, useServerTable, toast
```
ทิศทางพึ่งพา: interfaces → application → domain · infrastructure ถูกฉีดเข้ามาผ่าน composition

## เชื่อมอุปกรณ์จริง (กล่อง Edge ที่บ้าน)
กล่อง Edge ล็อกอินด้วยบัญชีสมาชิกบ้าน แล้วเรียก:
- `POST /api/devices/:id/heartbeat` ทุก 1–5 นาที (ขาดเกิน 10 นาที = ออฟไลน์ + แจ้ง "กล้องออฟไลน์")
- `POST /api/houses/:id/events` `{ type: "person_dwell", deviceId, data: { seconds } }` — ชนิด: person_dwell, person, vehicle, pet, parcel
- `POST /api/houses/:id/media?kind=snapshot|clip&eventId=...` body เป็นไฟล์ดิบ (image/jpeg, video/mp4)
- `POST /api/houses/:id/energy` `{ loadKwh, solarKwh, at }` ค่า kWh ของช่วงเวลานั้น (เช่นทุก 15 นาที)
- มือถือ: `POST /api/houses/:id/presence` `{ lat, lng }` เมื่อเข้า/ออกพื้นที่

## ขึ้นระบบจริงบน Render

1. อัปโหลดโค้ดทั้งโฟลเดอร์ขึ้น GitHub (ไฟล์ `.env`, `node_modules`, `data` ไม่ต้องอัป)
2. สร้างฐาน MongoDB ฟรีที่ MongoDB Atlas แล้วคัดลอก connection string (ใน Atlas เปิด Network Access ให้ 0.0.0.0/0)
3. Render → **New → Blueprint** → เลือก repo นี้ (ใช้ `render.yaml` ที่เตรียมไว้ จะสร้าง PostgreSQL และเว็บให้อัตโนมัติ)
4. กรอกค่า 3 ตัว: `MONGO_URL` (จาก Atlas), `ADMIN_PASSWORD` (รหัสแอดมินที่ต้องการ), `PUBLIC_URL` (ที่อยู่เว็บ https://ชื่อ.onrender.com)
5. กด Deploy รอประมาณ 5–10 นาที แล้วเข้าสู่ระบบด้วย `ADMIN_EMAIL` / `ADMIN_PASSWORD`

ข้อควรรู้: แพ็กเกจฟรีของ Render จะหลับเมื่อไม่มีคนใช้ (ตื่นช้า ~30 วินาที) และฐาน Postgres ฟรีหมดอายุหลัง 30 วัน ใช้งานจริงให้เลือกแพ็กเกจเสียเงิน ถ้าไม่ต้องการข้อมูลเดโมให้ตั้ง `SEED_DEMO=0`
