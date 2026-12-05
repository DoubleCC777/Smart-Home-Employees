// คู่มือเชื่อมอุปกรณ์แบบง่าย — เลือกตาม "แอปที่ใช้ตั้งค่าอุปกรณ์ตอนซื้อมา" แล้วพาไปตัวเชื่อมที่เหมาะ
export type GuideAction = 'tuya-own' | 'tuya-managed' | 'hub' | 'form:homeassistant' | 'form:mqtt' | 'form:webhook' | 'form:hub';
export interface Guide {
  key: string;
  label: string;
  sub: string;
  icon: string;
  color: string;
  steps: string[];
  actions: { label: string; do: GuideAction; primary?: boolean }[];
  note?: string;
}

export function guides(managedTuya: boolean): Guide[] {
  return [
    {
      key: 'smartlife', label: 'Smart Life / Tuya Smart', sub: 'ปลั๊ก ไฟ สวิตช์ แอร์ ม่าน เซนเซอร์ ราคาประหยัดส่วนใหญ่ในไทย', icon: 'mdi-cellphone-link', color: '#ff6b35',
      steps: managedTuya
        ? [
          'แจ้งนิติบุคคลว่า "ขอ QR ผูก Smart Life" (ทาง LINE หรือที่สำนักงาน)',
          'เปิดแอป Smart Life › แท็บ "ฉัน" › กดไอคอนสแกนมุมขวาบน › สแกน QR ที่ได้ แล้วกดยืนยัน',
          'นิติบุคคลจับคู่บัญชีกับบ้านคุณ (ไม่กี่นาที) — ตัวเชื่อม "Smart Life" จะขึ้นในหน้านี้เอง',
          'กด "ค้นหาอุปกรณ์" ที่ตัวเชื่อมนั้น ติ๊กเลือก แล้วนำเข้า',
        ]
        : [
          'สมัครบัญชีนักพัฒนาฟรีที่ iot.tuya.com (คนละบัญชีกับแอป)',
          'Cloud › Development › Create Cloud Project · เลือก Smart Home และศูนย์ข้อมูล Western America',
          'ในโปรเจกต์: Devices › Link Tuya App Account › Add App Account › สแกน QR ด้วยแอป Smart Life (แท็บ "ฉัน" › ไอคอนสแกน)',
          'คัดลอก Access ID และ Access Secret จากหน้า Overview มากรอกที่นี่',
        ],
      actions: managedTuya
        ? [{ label: 'เข้าใจแล้ว', do: 'tuya-managed', primary: true }, { label: 'ใช้คีย์ Tuya ของฉันเอง', do: 'tuya-own' }]
        : [{ label: 'กรอกคีย์ Tuya', do: 'tuya-own', primary: true }],
      note: 'กลอนประตูยี่ห้อ Tuya ดูสถานะได้ แต่การปลดล็อกต้องทำในแอป Smart Life',
    },
    {
      key: 'hub', label: 'กล่องฮับของโครงการ', sub: 'กล่องเล็กเสียบไว้ในบ้าน ค้นหาอุปกรณ์ใน WiFi ให้เอง', icon: 'mdi-router-wireless', color: '#22c55e',
      steps: [
        'เสียบปลั๊กกล่องฮับและต่อ WiFi/สายแลนของบ้าน',
        'ดูรหัส 6 ตัวบนหน้าจอกล่อง หรือเปิด http://<ที่อยู่กล่อง>:8780 จากมือถือที่ต่อ WiFi บ้าน',
        'กรอกรหัสด้านล่าง — กล่องจะค้นหาอุปกรณ์ในบ้านให้ภายใน 1 นาที แล้วกด "ค้นหาอุปกรณ์"',
      ],
      actions: [{ label: 'กรอกรหัสกล่อง', do: 'hub', primary: true }],
      note: 'ค้นหาเองได้: Shelly, Sonoff/อุปกรณ์ที่แฟลช Tasmota, ไฟเส้น WLED · ยังไม่ต้องตั้งค่าเราเตอร์หรือเปิดพอร์ต',
    },
    {
      key: 'ewelink', label: 'eWeLink (Sonoff)', sub: 'สวิตช์และรีเลย์ Sonoff', icon: 'mdi-toggle-switch-outline', color: '#3b82f6',
      steps: [
        'ทางที่ 1 (แนะนำ): ใช้กล่องฮับ — ถ้า Sonoff แฟลชเป็น Tasmota แล้ว กล่องจะค้นหาเจอเอง',
        'ทางที่ 2: ใช้ Home Assistant + ส่วนเสริม Sonoff (SonoffLAN) แล้วเชื่อม Home Assistant ที่นี่',
      ],
      actions: [{ label: 'ใช้กล่องฮับ', do: 'hub', primary: true }, { label: 'เชื่อม Home Assistant', do: 'form:homeassistant' }],
      note: 'การต่อคลาวด์ eWeLink โดยตรงยังไม่รองรับ',
    },
    {
      key: 'mihome', label: 'Mi Home (Xiaomi)', sub: 'หลอดไฟ เซนเซอร์ หุ่นยนต์ดูดฝุ่น Xiaomi', icon: 'mdi-alpha-m-circle-outline', color: '#f97316',
      steps: [
        'ติดตั้ง Home Assistant (เช่น บน Raspberry Pi หรือ Home Assistant Green)',
        'ใน Home Assistant: ตั้งค่า › อุปกรณ์และบริการ › เพิ่ม "Xiaomi Home" แล้วล็อกอินบัญชี Mi',
        'เปิดให้เข้าจากอินเทอร์เน็ต (Nabu Casa หรือ Cloudflare Tunnel) แล้วนำที่อยู่ + โทเคนมากรอกที่นี่',
      ],
      actions: [{ label: 'เชื่อม Home Assistant', do: 'form:homeassistant', primary: true }],
    },
    {
      key: 'matter', label: 'Philips Hue / Matter / อื่นๆ', sub: 'Hue, IKEA, Aqara, อุปกรณ์ Matter, Google/Apple Home', icon: 'mdi-home-assistant', color: '#0ea5e9',
      steps: [
        'เพิ่มอุปกรณ์เข้า Home Assistant (รองรับเกือบทุกยี่ห้อ)',
        'Home Assistant › โปรไฟล์ › ความปลอดภัย › สร้าง Long-lived access token',
        'กรอกที่อยู่ Home Assistant (ที่เข้าจากอินเทอร์เน็ตได้) และโทเคนที่นี่ แล้วกดค้นหาอุปกรณ์',
      ],
      actions: [{ label: 'เชื่อม Home Assistant', do: 'form:homeassistant', primary: true }],
    },
    {
      key: 'diy', label: 'ESP32 / ทำเอง', sub: 'ESPHome, Tasmota, Zigbee2MQTT, Node-RED', icon: 'mdi-chip', color: '#a3a3a3',
      steps: [
        'ใช้ MQTT broker ที่เข้าจากอินเทอร์เน็ตได้ (เช่น HiveMQ Cloud) หรือ Webhook จาก Node-RED/n8n',
        'หัวข้อมาตรฐาน: <หัวข้อหลัก>/<รหัสอุปกรณ์>/state (ส่งสถานะ JSON) และ /set (รับคำสั่ง)',
      ],
      actions: [{ label: 'MQTT', do: 'form:mqtt', primary: true }, { label: 'Webhook', do: 'form:webhook' }, { label: 'โปรแกรมฮับของฉันเอง', do: 'form:hub' }],
    },
  ];
}
