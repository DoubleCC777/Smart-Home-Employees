const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const baht = (n) => `฿${Number(n || 0).toLocaleString('th-TH', { maximumFractionDigits: 0 })}`;
export const thaiMonth = (period) => { const [y, m] = period.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('th-TH', { month: 'long', year: 'numeric' }); };
const dateTh = (d) => new Date(d).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' });

/** แปลงข้อมูลสรุปเป็นอีเมล (ข้อความล้วน + HTML) — ข้อมูลรวมเท่านั้น ไม่มีเนื้อหาส่วนตัวของลูกบ้าน */
export function renderMonthlyReport(r, company = '') {
  const title = `รายงานประจำเดือน ${thaiMonth(r.period)}`;
  const lines = [
    `${title}${company ? ` · ${company}` : ''}`, '',
    `รายได้ประจำต่อเดือน (MRR): ${baht(r.mrr)} · บ้านที่สมัครแพ็กเกจ ${r.activeSubscriptions} หลัง`,
    `ใบแจ้งหนี้งวดนี้: ชำระแล้ว ${baht(r.paid)} (${r.paidCount} ใบ) · ค้างรับ ${baht(r.outstanding)} (${r.outstandingCount} ใบ)`,
    `เกินกำหนดชำระ: ${r.overdueCount} ใบ รวม ${baht(r.overdueTotal)}`,
    `อุปกรณ์ออฟไลน์: ${r.offline.length} เครื่อง · ผู้ใช้ใหม่เดือนนี้ ${r.newUsers} บัญชี · บ้านทั้งหมด ${r.houses} หลัง`,
  ];
  if (r.offline.length) { lines.push('', 'อุปกรณ์ออฟไลน์:'); for (const d of r.offline.slice(0, 20)) lines.push(`- ${d.project} ${d.unit_no} · ${d.name}`); }
  if (r.overdue.length) { lines.push('', 'ใบแจ้งหนี้เกินกำหนด:'); for (const i of r.overdue.slice(0, 20)) lines.push(`- ${i.no} · ${i.project} ${i.unit_no} · ${baht(i.total)} · ครบกำหนด ${dateTh(i.due_date)}`); }
  const row = (k, v, red) => `<tr><td style="padding:6px 12px;color:#64748b">${esc(k)}</td><td style="padding:6px 12px;font-weight:700${red ? ';color:#dc2626' : ''}">${esc(v)}</td></tr>`;
  const list = (items) => `<ul style="margin:0;padding-left:18px">${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
  const html = `<div style="font-family:Segoe UI,Tahoma,sans-serif;max-width:560px;margin:auto;color:#0f172a"><h2 style="margin:0 0 4px">${esc(title)}</h2><div style="color:#64748b;margin-bottom:12px">${esc(company)}</div>
<table style="border-collapse:collapse;width:100%;border:1px solid #e2e8f0">${row('รายได้ประจำต่อเดือน (MRR)', baht(r.mrr))}${row('บ้านที่สมัครแพ็กเกจ', `${r.activeSubscriptions} หลัง`)}${row('ชำระแล้วงวดนี้', `${baht(r.paid)} (${r.paidCount} ใบ)`)}${row('ค้างรับงวดนี้', `${baht(r.outstanding)} (${r.outstandingCount} ใบ)`)}${row('เกินกำหนดชำระ', `${r.overdueCount} ใบ · ${baht(r.overdueTotal)}`, r.overdueCount > 0)}${row('อุปกรณ์ออฟไลน์', `${r.offline.length} เครื่อง`, r.offline.length > 0)}${row('ผู้ใช้ใหม่เดือนนี้', `${r.newUsers} บัญชี`)}</table>
${r.offline.length ? `<h3 style="margin:16px 0 4px">อุปกรณ์ออฟไลน์</h3>${list(r.offline.slice(0, 20).map((d) => `${d.project} ${d.unit_no} · ${d.name}`))}` : ''}
${r.overdue.length ? `<h3 style="margin:16px 0 4px">ใบแจ้งหนี้เกินกำหนด</h3>${list(r.overdue.slice(0, 20).map((i) => `${i.no} · ${i.project} ${i.unit_no} · ${baht(i.total)} · ครบกำหนด ${dateTh(i.due_date)}`))}` : ''}
<p style="color:#94a3b8;font-size:12px;margin-top:20px">ส่งอัตโนมัติจากระบบ Smart Home 3 in 1</p></div>`;
  return { subject: `${title}${company ? ` · ${company}` : ''}`, text: lines.join('\n'), html };
}

/** ข้อความแจ้งใบแจ้งหนี้ (kind: new | reminder | overdue) */
export function renderInvoiceMessage(kind, inv, { company = '', link = '', bank = '' } = {}) {
  const due = dateTh(inv.due_date);
  const head = { new: `ใบแจ้งหนี้ค่าบริการ ${thaiMonth(inv.period)}`, reminder: `ใกล้ครบกำหนดชำระ · ใบแจ้งหนี้ ${inv.no}`, overdue: `เกินกำหนดชำระ · ใบแจ้งหนี้ ${inv.no}` }[kind];
  const lead = { new: 'มีใบแจ้งหนี้ใหม่สำหรับบ้านของคุณ', reminder: 'ใบแจ้งหนี้ใกล้ครบกำหนดชำระ', overdue: 'ใบแจ้งหนี้นี้เกินกำหนดชำระแล้ว กรุณาชำระโดยเร็ว' }[kind];
  const lines = [head, '', lead, `เลขที่ ${inv.no} · บ้าน ${inv.unit_no} · แพ็กเกจ ${inv.package_name}`, `ยอดชำระ ${baht(inv.total)} (รวม VAT) · ครบกำหนด ${due}`];
  if (bank) lines.push(`ช่องทางชำระเงิน: ${bank}`);
  if (link) lines.push(`ดูใบแจ้งหนี้: ${link}`);
  if (company) lines.push('', company);
  const cell = (k, v, bold) => `<tr><td style="padding:6px 12px;color:#64748b">${k}</td><td style="padding:6px 12px${bold ? ';font-weight:700' : ''}">${v}</td></tr>`;
  const html = `<div style="font-family:Segoe UI,Tahoma,sans-serif;max-width:520px;margin:auto;color:#0f172a"><h2 style="margin:0 0 8px;color:${kind === 'overdue' ? '#dc2626' : '#0f172a'}">${esc(head)}</h2><p>${esc(lead)}</p>
<table style="border-collapse:collapse;border:1px solid #e2e8f0;width:100%">${cell('เลขที่', esc(inv.no))}${cell('บ้าน', esc(inv.unit_no))}${cell('ยอดชำระ', `${baht(inv.total)} (รวม VAT)`, true)}${cell('ครบกำหนด', esc(due))}</table>
${bank ? `<p style="margin-top:12px">ช่องทางชำระเงิน: <b>${esc(bank)}</b></p>` : ''}${link ? `<p><a href="${esc(link)}" style="background:#ff4d2e;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;display:inline-block">ดูใบแจ้งหนี้</a></p>` : ''}<p style="color:#94a3b8;font-size:12px">${esc(company)}</p></div>`;
  return { subject: head, text: lines.join('\n'), html, short: `${head}\nยอด ${baht(inv.total)} · ครบกำหนด ${due}${link ? `\n${link}` : ''}` };
}
