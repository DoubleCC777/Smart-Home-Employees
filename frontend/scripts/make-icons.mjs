// สร้างไอคอนแอป PNG (192/512/maskable/apple-touch) จากรูปบ้านของแบรนด์ — ไม่ต้องพึ่งไลบรารีภาพ
// รัน: node scripts/make-icons.mjs  (ผลลัพธ์อยู่ที่ public/icons/)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/icons');
fs.mkdirSync(out, { recursive: true });

// พิกัดในกรอบ 96x96 เดียวกับ public/icon.svg
const HOUSE = [[48, 20], [18, 44], [27, 44], [27, 74], [44, 74], [44, 58], [52, 58], [52, 74], [69, 74], [69, 44], [78, 44]];
const BOLT = [[51, 36], [41, 52], [48, 52], [45, 64], [56, 47], [49, 47]];

const inPoly = (x, y, p) => {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i]; const [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const inRound = (x, y, size, r) => {
  const cx = Math.min(Math.max(x, r), size - r); const cy = Math.min(Math.max(y, r), size - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

function render(size, { maskable }) {
  const A = [255, 106, 61]; const B = [255, 179, 71]; const DARK = [26, 15, 8];
  // maskable: เต็มกรอบ + ย่อรูปบ้านให้อยู่ในโซนปลอดภัย 80% · ปกติ: มุมโค้งเหมือนไอคอนเดิม
  const scale = (size / 96) * (maskable ? 0.72 : 1); const off = (size - 96 * scale) / 2;
  const SS = 3; const px = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0; let g = 0; let b = 0; let a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const fx = x + (sx + 0.5) / SS; const fy = y + (sy + 0.5) / SS;
          if (!maskable && !inRound(fx, fy, size, size * 0.23)) continue;
          const t = (fx + fy) / (2 * size);
          let c = mix(A, B, t);
          const ux = (fx - off) / scale; const uy = (fy - off) / scale;
          if (inPoly(ux, uy, BOLT)) c = B; else if (inPoly(ux, uy, HOUSE)) c = DARK;
          r += c[0]; g += c[1]; b += c[2]; a += 255;
        }
      }
      const n = SS * SS; const i = (y * size + x) * 4;
      const cov = a / 255; // จำนวนตัวอย่างที่อยู่ในรูป
      px[i] = cov ? Math.round(r / cov) : 0; px[i + 1] = cov ? Math.round(g / cov) : 0; px[i + 2] = cov ? Math.round(b / cov) : 0; px[i + 3] = Math.round((cov / n) * 255);
    }
  }
  return px;
}

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
function png(size, rgba) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

for (const [name, size, maskable] of [['icon-192.png', 192, false], ['icon-512.png', 512, false], ['maskable-512.png', 512, true], ['apple-touch-icon.png', 180, true]]) {
  fs.writeFileSync(path.join(out, name), png(size, render(size, { maskable })));
  console.log('สร้าง', name);
}
