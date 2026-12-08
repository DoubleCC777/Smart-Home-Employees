// ส่งออกตารางเป็น Excel (.xlsx) และ PDF — ไม่ใช้ไลบรารีเพิ่ม
//   Excel: สร้างไฟล์ .xlsx จริง (zip แบบไม่บีบอัด + XML ของ Office) เปิดใน Excel/Google Sheets ได้ ภาษาไทยไม่เพี้ยน
//   PDF  : ดาวน์โหลดไฟล์ .pdf ทันที ตารางมีเส้นตีช่อง (วาดด้วยฟอนต์ไทยของเครื่อง จึงแสดงภาษาไทยถูกต้อง)
// columns: [{ title: 'ชื่อ', get: (row) => ค่า, width?: ความกว้างตัวอักษร, num?: true ถ้าเป็นตัวเลข }]
const stamp = () => {
  const d = new Date(); const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
};
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const cellText = (v) => (v === null || v === undefined ? '' : String(v));

// ---------------------------------------------------------------- Excel (.xlsx)
const xml = (s) => cellText(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = (i) => { let s = ''; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };

let CRC;
function crc32(buf) {
  if (!CRC) CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
/** zip แบบเก็บเฉยๆ (ไม่บีบอัด) — พอสำหรับ .xlsx */
function zip(files) {
  const enc = new TextEncoder(); const parts = []; const central = []; let offset = 0;
  const u16 = (n) => [n & 0xff, (n >>> 8) & 0xff];
  const u32 = (n) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];
  for (const [name, text] of files) {
    const nameB = enc.encode(name); const data = enc.encode(text); const crc = crc32(data);
    const common = [...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nameB.length), ...u16(0)];
    const local = new Uint8Array([...u32(0x04034b50), ...common]);
    parts.push(local, nameB, data);
    central.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...common, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset)]), nameB);
    offset += local.length + nameB.length + data.length;
  }
  const cdSize = central.reduce((a, b) => a + b.length, 0);
  const end = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(cdSize), ...u32(offset), ...u16(0)]);
  return new Blob([...parts, ...central, end], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export function toExcel({ filename, sheet = 'ข้อมูล', title, columns, rows }) {
  const lines = []; let r = 1;
  // แถวชื่อรายงาน + เวลาส่งออก แล้วเว้น 1 แถว ก่อนหัวตาราง
  if (title) {
    lines.push(`<row r="${r}"><c r="A${r}" t="inlineStr" s="2"><is><t>${xml(title)}</t></is></c></row>`); r++;
    lines.push(`<row r="${r}"><c r="A${r}" t="inlineStr" s="3"><is><t>${xml(`ส่งออกเมื่อ ${new Date().toLocaleString('th-TH')} · ${rows.length} รายการ`)}</t></is></c></row>`); r += 2;
  }
  const headRow = r;
  lines.push(`<row r="${r}">${columns.map((c, i) => `<c r="${colName(i)}${r}" t="inlineStr" s="1"><is><t>${xml(c.title)}</t></is></c>`).join('')}</row>`); r++;
  for (const row of rows) {
    lines.push(`<row r="${r}">${columns.map((c, i) => {
      const v = c.get(row); const ref = `${colName(i)}${r}`;
      if (c.num && v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v))) return `<c r="${ref}"><v>${Number(v)}</v></c>`;
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
    }).join('')}</row>`);
    r++;
  }
  const cols = columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width || 18}" customWidth="1"/>`).join('');
  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="${headRow}" topLeftCell="A${headRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${lines.join('')}</sheetData><autoFilter ref="A${headRow}:${colName(columns.length - 1)}${Math.max(headRow, r - 1)}"/></worksheet>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="4"><font><sz val="11"/><name val="Tahoma"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Tahoma"/></font><font><b/><sz val="14"/><name val="Tahoma"/></font><font><sz val="10"/><color rgb="FF777777"/><name val="Tahoma"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFF5A36"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf fontId="2" applyFont="1"/><xf fontId="3" applyFont="1"/></cellXfs></styleSheet>`;
  const blob = zip([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xml(sheet.slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${xml(sheet.slice(0, 31))}'!$A$${headRow}:$${colName(columns.length - 1)}$${Math.max(headRow, r - 1)}</definedName></definedNames></workbook>`],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['xl/worksheets/sheet1.xml', sheetXml],
    ['xl/styles.xml', styles],
  ]);
  download(blob, `${filename}-${stamp()}.xlsx`);
}

// ---------------------------------------------------------------- PDF (ดาวน์โหลดไฟล์ทันที ไม่ต้องผ่านหน้าพิมพ์)
// วาดตาราง (มีเส้นตีช่อง) ลง canvas ทีละหน้า A4 ด้วยฟอนต์ไทยของเครื่อง แล้วห่อเป็นไฟล์ PDF เอง
const FONT = "'Sarabun', 'Noto Sans Thai', 'Leelawadee UI', Tahoma, sans-serif";
const MM = 5; // พิกเซลต่อมิลลิเมตร (~127 dpi คมพอสำหรับพิมพ์ ไฟล์ไม่ใหญ่เกิน)

// ตัดคำภาษาไทยให้พอดีช่อง (ใช้ตัวตัดคำของเบราว์เซอร์ ถ้าไม่มีก็ตัดทีละตัวอักษร)
const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
function wrap(ctx, text, maxW) {
  const words = seg ? [...seg.segment(text)].map((x) => x.segment) : [...text];
  const lines = []; let line = '';
  for (const w of words) {
    if (ctx.measureText(line + w).width <= maxW || !line) {
      if (ctx.measureText(line + w).width > maxW && !line) { // คำเดียวยาวเกินช่อง -> ตัดเป็นตัวอักษร
        for (const ch of w) { if (ctx.measureText(line + ch).width > maxW && line) { lines.push(line); line = ''; } line += ch; }
      } else line += w;
    } else { lines.push(line.trimEnd()); line = w.trimStart(); }
  }
  lines.push(line);
  return lines;
}

function pdfFromJpegs(pages, wPt, hPt) {
  const enc = new TextEncoder(); const parts = []; const offs = []; let len = 0;
  const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, body) => { offs[n] = len; put(n + ' 0 obj\n'); body(); put('\nendobj\n'); };
  put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const n = pages.length; const kids = pages.map((_, i) => (3 + i * 3) + ' 0 R').join(' ');
  obj(1, () => put('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => put('<< /Type /Pages /Kids [' + kids + '] /Count ' + n + ' >>'));
  pages.forEach((p, i) => {
    const pg = 3 + i * 3; const cs = pg + 1; const im = pg + 2;
    const content = 'q ' + wPt + ' 0 0 ' + hPt + ' 0 0 cm /Im0 Do Q';
    obj(pg, () => put('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + wPt + ' ' + hPt + '] /Resources << /XObject << /Im0 ' + im + ' 0 R >> >> /Contents ' + cs + ' 0 R >>'));
    obj(cs, () => put('<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream'));
    obj(im, () => { put('<< /Type /XObject /Subtype /Image /Width ' + p.w + ' /Height ' + p.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.data.length + ' >>\nstream\n'); put(p.data); put('\nendstream'); });
  });
  const total = 3 + n * 3; const xref = len;
  put('xref\n0 ' + total + '\n0000000000 65535 f \n' + offs.slice(1).map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join(''));
  put('trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF');
  return new Blob(parts, { type: 'application/pdf' });
}

export async function toPdf({ filename, title, subtitle, columns, rows }) {
  await document.fonts?.ready;
  const wide = columns.length > 6; // คอลัมน์เยอะ -> แนวนอน
  const Wmm = wide ? 297 : 210; const Hmm = wide ? 210 : 297; const M = 10;
  const W = Wmm * MM; const H = Hmm * MM; const X0 = M * MM; const CW = W - 2 * X0;
  const fs = 2.9 * MM; const lh = fs * 1.35; const pad = 1.6 * MM;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d'); ctx.textBaseline = 'top';
  // ความกว้างคอลัมน์ตามสัดส่วน width ที่กำหนดไว้
  const sum = columns.reduce((a, col) => a + (col.width || 14), 0);
  const cw = columns.map((col) => ((col.width || 14) / sum) * CW);
  const cellLines = (texts, bold) => { ctx.font = (bold ? '600 ' : '') + fs + 'px ' + FONT; return texts.map((t, i) => wrap(ctx, cellText(t), cw[i] - 2 * pad)); };
  const head = cellLines(columns.map((col) => col.title), true);
  const rowH = (ls) => Math.max(...ls.map((l) => l.length)) * lh + 2 * pad;
  const headH = rowH(head);
  const body = rows.map((r) => cellLines(columns.map((col) => col.get(r)), false));

  // แบ่งหน้า
  const top0 = M * MM + 15 * MM; const topN = M * MM; const bottom = H - M * MM - 6 * MM;
  const pageRows = [[]]; let y = top0 + headH;
  body.forEach((ls, i) => { const h = rowH(ls); if (y + h > bottom && pageRows.at(-1).length) { pageRows.push([]); y = topN + headH; } pageRows.at(-1).push(i); y += h; });

  const drawRow = (ls, y, h, isHead, zebra) => {
    ctx.fillStyle = isHead ? '#ff5a36' : zebra ? '#f7f7f8' : '#ffffff'; ctx.fillRect(X0, y, CW, h);
    ctx.font = (isHead ? '600 ' : '') + fs + 'px ' + FONT; ctx.fillStyle = isHead ? '#ffffff' : '#18181b';
    let x = X0;
    ls.forEach((lines, i) => {
      lines.forEach((t, k) => {
        const right = columns[i].num && !isHead;
        ctx.textAlign = right ? 'right' : 'left';
        ctx.fillText(t, right ? x + cw[i] - pad : x + pad, y + pad + k * lh);
      });
      x += cw[i];
    });
    ctx.textAlign = 'left';
    // เส้นตีช่อง
    ctx.strokeStyle = isHead ? '#d9472a' : '#c4c4cc'; ctx.lineWidth = 0.25 * MM;
    ctx.strokeRect(X0, y, CW, h); x = X0;
    for (let i = 0; i < cw.length - 1; i++) { x += cw[i]; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + h); ctx.stroke(); }
  };

  const when = new Date().toLocaleString('th-TH');
  const pages = [];
  for (let p = 0; p < pageRows.length; p++) {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    let y = p ? topN : top0;
    if (!p) {
      ctx.fillStyle = '#18181b'; ctx.font = '700 ' + 5 * MM + 'px ' + FONT; ctx.fillText(title || '', X0, M * MM);
      ctx.fillStyle = '#71717a'; ctx.font = 3 * MM + 'px ' + FONT;
      ctx.fillText((subtitle ? subtitle + ' · ' : '') + 'ส่งออกเมื่อ ' + when + ' · ' + rows.length + ' รายการ', X0, M * MM + 7.5 * MM);
    }
    drawRow(head, y, headH, true); y += headH;
    pageRows[p].forEach((ri, k) => { const h = rowH(body[ri]); drawRow(body[ri], y, h, false, k % 2); y += h; });
    ctx.fillStyle = '#a1a1aa'; ctx.font = 2.6 * MM + 'px ' + FONT; ctx.textAlign = 'right';
    ctx.fillText('หน้า ' + (p + 1) + ' / ' + pageRows.length, W - X0, H - M * MM - 3 * MM); ctx.textAlign = 'left';
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8));
    pages.push({ w: W, h: H, data: new Uint8Array(await blob.arrayBuffer()) });
  }
  const pt = (mm) => +(mm * 72 / 25.4).toFixed(2);
  download(pdfFromJpegs(pages, pt(Wmm), pt(Hmm)), filename + '-' + stamp() + '.pdf');
}
