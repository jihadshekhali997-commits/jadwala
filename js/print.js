// عرض الجداول الأسبوعية وتصديرها (صورة، طباعة، Excel)
import { S, esc, sem, deptName, deptFull, deptColor, roomName, roomById, years, depts, saveFile, toast, slotTime, buildingName } from './core.js';
import { flatten, groupLabel, allConflicts, sessionSize, covers, orphans } from './logic.js';

/** يبني جداول حسب الوضع: dept | teacher | room */
export function buildTables({ mode, deptId, year, group, teacher, room }, deptsData = S.depts) {
  const all = flatten(deptsData);
  if (mode === 'teacher') {
    const ss = all.filter(s => (s.teacher || '').trim() === teacher);
    return ss.length ? [{ title: 'جدول المدرّس: ' + teacher, sub: `${ss.length} محاضرة`, ss, show: 'teacher' }] : [];
  }
  if (mode === 'room') {
    const ss = all.filter(s => s.room === room);
    const r = roomById(room);
    return r ? [{ title: 'جدول إشغال ' + r.name, sub: `${buildingName(r.building)} • السعة ${r.capacity || '—'} • ${ss.length} محاضرة`, ss, show: 'room' }] : [];
  }
  const d = deptsData[deptId]; if (!d) return [];
  const ys = year ? [year] : years().filter(y => (d.sessions || []).some(s => s.year === y));
  return ys.map(y => {
    const ss = (d.sessions || []).filter(s => s.year === y && (!group || !s.groups?.length || s.groups.includes(group))).map(s => ({ ...s, deptId }));
    const c = d.cohorts?.[y];
    const info = c ? [c.students ? c.students + ' طالباً' : '', c.groups?.length ? c.groups.map(g => g.name + (g.size ? ` (${g.size})` : '')).join('، ') : ''].filter(Boolean).join(' • ') : '';
    return { title: `قسم ${deptFull(deptId)} - ${y}${group ? ' - الفئة ' + group : ''}`, sub: info, ss, show: 'dept' };
  }).filter(t => t.ss.length);
}
export function sesLines(s, show) {
  const l1 = s.subject + (s.kind === 'lab' ? ' (عملي)' : '');
  const parts = [];
  if (show !== 'dept') parts.push(deptName(s.deptId) + ' - ' + s.year.replace('السنة ', ''));
  parts.push(groupLabel(s));
  if (show !== 'room') parts.push(roomName(s.room));
  if (show !== 'teacher' && s.teacher) parts.push(s.teacher);
  return [l1, parts.join(' • ')];
}
export function daysFor(ss) { const sm = sem(); return sm.days.filter(d => d !== 'السبت' || ss.some(s => s.day === d)); }

export function tableHTML(t, { changed } = {}) {
  const sm = sem(); const days = daysFor(t.ss);
  return `<section class="card flat" style="padding:0;overflow:hidden">
    <div style="background:var(--bar);color:#fff;padding:12px 16px" class="row between"><h3 style="color:#fff">${esc(t.title)}</h3><span class="tiny" style="color:var(--bar-ink)">${esc(sm.name)}</span></div>
    ${t.sub ? `<div class="small muted" style="padding:8px 16px;border-bottom:1px solid var(--line)">${esc(t.sub)}</div>` : ''}
    <div class="scroll"><table class="tt"><thead><tr><th>اليوم</th>${sm.slots.map((x, i) => `<th>الفترة ${i + 1}<small dir="ltr">${esc(x.start)}–${esc(x.end)}</small></th>`).join('')}</tr></thead><tbody>
    ${days.map(d => { const any = t.ss.some(s => s.day === d); return `<tr><td class="day">${d}</td>${any ? sm.slots.map((_, i) => {
      const starts = t.ss.filter(s => s.day === d && s.slot === i), conts = t.ss.filter(s => s.day === d && s.slot < i && s.slot + (s.len || 1) > i);
      return `<td>${starts.map(s => { const [a, b] = sesLines(s, t.show); return `<div class="ses${s.joint ? ' joint' : ''}${changed?.has(s.id) ? ' moved' : ''}" style="--c:${deptColor(s.deptId)}"><b>${esc(a)}</b><span class="meta">${esc(b)}${(s.len || 1) > 1 ? ` • ${s.len} فترات` : ''}${changed?.has(s.id) ? ' • تغيّرت' : ''}</span></div>`; }).join('')}${conts.map(s => `<div class="ses" style="--c:${deptColor(s.deptId)};opacity:.55"><span class="meta">↤ تابع: ${esc(s.subject)}</span></div>`).join('')}</td>`;
    }).join('') : `<td colspan="${sm.slots.length}" class="off small muted" style="text-align:center;vertical-align:middle">لا دوام</td>`}</tr>`; }).join('')}
    </tbody></table></div></section>`;
}

/* ---------- صورة PNG ---------- */
function roundRect(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
export function exportPng(tables, fileBase) {
  if (!tables.length) { toast('لا توجد محاضرات لعرضها', true); return; }
  const sm = sem(), cols = sm.slots.map((s, i) => ({ a: 'الفترة ' + (i + 1), b: s.start + '–' + s.end }));
  return drawGrids(tables.map(t => ({ title: t.title, sub: t.sub, corner: sm.name, head: 'اليوم', cols, rows: daysFor(t.ss).map(d => ({ d, any: t.ss.some(s => s.day === d), cells: sm.slots.map((_, i) => t.ss.filter(s => s.day === d && s.slot <= i && s.slot + (s.len || 1) > i).map(s => { const [a, b] = sesLines(s, t.show), cont = s.slot !== i; return { a: cont ? '↤ ' + s.subject : a, b: cont ? '' : b, color: deptColor(s.deptId), cont }; })) })) })), fileBase);
}
/** يرسم أي شبكة: {title, sub, corner, head, cols:[{a,b}], rows:[{d, d2, any, cells:[[{a,b,color,cont}]]}]} */
export async function drawGrids(tables, fileBase) {
  try { await Promise.all([document.fonts.load('700 20px "IBM Plex Sans Arabic"'), document.fonts.load('700 20px "Noto Kufi Arabic"')]); } catch (e) {}
  const W = 1800, pad = 36, dayW = 140, F = '"IBM Plex Sans Arabic", Tahoma, sans-serif', FH = '"Noto Kufi Arabic", Tahoma, sans-serif';
  const c = document.createElement('canvas'), x = c.getContext('2d');
  const SF = '700 19px ' + F, RF = '500 15px ' + F, LH = 26;
  const wrap = (t, font, mw) => { x.font = font; const out = []; let cur = ''; for (const w of String(t).split(' ')) { const tt = cur ? cur + ' ' + w : w; if (cur && x.measureText(tt).width > mw) { out.push(cur); cur = w; } else cur = tt; } if (cur) out.push(cur); return out; };
  const blocks = tables.map(t => {
    const colW = (W - 2 * pad - dayW) / t.cols.length;
    const rows = t.rows.map(({ d, d2, any, cells: raw }) => {
      const cells = raw.map(l => l.map(s => ({ ...s, a: wrap(s.a, SF, colW - 34), b: s.b ? wrap(s.b, RF, colW - 34) : [] })));
      const h = any ? Math.max(80, ...cells.map(cl => cl.reduce((acc, it) => acc + it.a.length * LH + it.b.length * 22 + 18 + 8, 0) + 10)) : 46;
      return { d, d2, any, cells, h };
    });
    return { t, colW, rows, h: 74 + (t.sub ? 40 : 0) + 52 + rows.reduce((a, r) => a + r.h, 0) + 34 };
  });
  c.width = W; c.height = pad + blocks.reduce((a, b) => a + b.h, 0) + 40;
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, c.height); x.direction = 'rtl'; x.textBaseline = 'top';
  let y = pad;
  for (const b of blocks) {
    const colW = b.colW, colR = i => i === 0 ? W - pad : W - pad - dayW - (i - 1) * colW;
    x.fillStyle = '#083a33'; roundRect(x, pad, y, W - 2 * pad, 74, 14); x.fill();
    x.fillStyle = '#fff'; x.font = '700 30px ' + FH; x.textAlign = 'right'; x.fillText(b.t.title, W - pad - 24, y + 16);
    x.fillStyle = '#a9cbc4'; x.font = '500 16px ' + F; x.textAlign = 'left'; x.fillText(b.t.corner, pad + 24, y + 28);
    y += 74;
    if (b.t.sub) { x.fillStyle = '#5d6e69'; x.font = '500 17px ' + F; x.textAlign = 'right'; x.fillText(b.t.sub, W - pad - 16, y + 10); y += 40; }
    const top = y;
    x.fillStyle = '#e3f1ee'; x.fillRect(pad, y, W - 2 * pad, 52);
    x.fillStyle = '#083a33'; x.textAlign = 'center';
    x.font = '700 18px ' + F; x.fillText(b.t.head, colR(0) - dayW / 2, y + 15);
    b.t.cols.forEach((sl, i) => { x.font = '700 18px ' + F; x.fillText(sl.a, colR(i + 1) - colW / 2, y + (sl.b ? 6 : 15)); x.font = '500 14px ' + F; x.fillStyle = '#5d6e69'; x.direction = 'ltr'; x.fillText(sl.b, colR(i + 1) - colW / 2, y + 29); x.direction = 'rtl'; x.fillStyle = '#083a33'; });
    y += 52;
    for (const r of b.rows) {
      x.fillStyle = r.any ? '#fff' : '#f6f8f7'; x.fillRect(pad, y, W - 2 * pad, r.h);
      x.fillStyle = '#e3f1ee'; x.fillRect(W - pad - dayW, y, dayW, r.h);
      x.fillStyle = '#083a33'; x.font = '700 21px ' + FH; x.textAlign = 'center'; x.fillText(r.d, W - pad - dayW / 2, y + r.h / 2 - (r.d2 ? 26 : 14)); if (r.d2) { x.font = '500 16px ' + F; x.fillStyle = '#5d6e69'; x.direction = 'ltr'; x.fillText(r.d2, W - pad - dayW / 2, y + r.h / 2 + 8); x.direction = 'rtl'; }
      if (!r.any) { x.fillStyle = '#93a39f'; x.font = '500 16px ' + F; x.fillText('لا دوام', pad + (W - 2 * pad - dayW) / 2, y + r.h / 2 - 11); }
      else r.cells.forEach((items, i) => {
        let yy = y + 8; const right = colR(i + 1) - 7, w = colW - 14;
        for (const it of items) {
          const hh = it.a.length * LH + it.b.length * 22 + 14;
          x.globalAlpha = it.cont ? .5 : 1;
          x.fillStyle = '#f4f7f6'; roundRect(x, right - w, yy, w, hh, 8); x.fill();
          x.fillStyle = it.color; x.fillRect(right - 5, yy, 5, hh);
          x.fillStyle = '#13221f'; x.font = SF; x.textAlign = 'right'; it.a.forEach((ln, k) => x.fillText(ln, right - 14, yy + 6 + k * LH));
          x.fillStyle = '#5d6e69'; x.font = RF; it.b.forEach((ln, k) => x.fillText(ln, right - 14, yy + 6 + it.a.length * LH + k * 22));
          x.globalAlpha = 1; yy += hh + 8;
        }
      });
      y += r.h;
    }
    x.strokeStyle = '#c9d4d0'; x.lineWidth = 1.5; x.strokeRect(pad, top, W - 2 * pad, y - top);
    for (let i = 1; i <= b.t.cols.length; i++) { x.beginPath(); x.moveTo(colR(i), top); x.lineTo(colR(i), y); x.stroke(); }
    let yy = top + 52; for (const r of b.rows) { x.beginPath(); x.moveTo(pad, yy); x.lineTo(W - pad, yy); x.stroke(); yy += r.h; }
    y += 34;
  }
  x.fillStyle = '#93a39f'; x.font = '500 14px ' + F; x.textAlign = 'center'; x.fillText((S.college?.name || '') + ' • ' + new Date().toLocaleDateString('ar'), W / 2, c.height - 30);
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  saveFile(fileBase + '.png', blob);
}

/* ---------- ملف للطباعة ---------- */
export function exportPrint(tables, fileBase) {
  if (!tables.length) { toast('لا توجد محاضرات لعرضها', true); return; }
  const sm = sem();
  const body = tables.map(t => `<div class="sheet"><h1>${esc(t.title)}</h1><div class="sub">${esc(sm.name)}${t.sub ? ' • ' + esc(t.sub) : ''}</div><table><thead><tr><th style="width:80px">اليوم</th>${sm.slots.map((s, i) => `<th>الفترة ${i + 1}<small dir="ltr">${esc(s.start)}–${esc(s.end)}</small></th>`).join('')}</tr></thead><tbody>${daysFor(t.ss).map(d => `<tr><th>${d}</th>${t.ss.some(s => s.day === d) ? sm.slots.map((_, i) => `<td>${t.ss.filter(s => s.day === d && s.slot <= i && s.slot + (s.len || 1) > i).map(s => { const [a, b] = sesLines(s, t.show); return s.slot === i ? `<div class="it" style="border-right-color:${deptColor(s.deptId)}"><b>${esc(a)}</b><span>${esc(b)}</span></div>` : `<div class="it" style="opacity:.5"><span>↤ ${esc(s.subject)}</span></div>`; }).join('')}</td>`).join('') : `<td colspan="${sm.slots.length}" class="off">لا دوام</td>`}</tr>`).join('')}</tbody></table></div>`).join('');
  printDoc(tables[0].title, body, fileBase);
}
export function printDoc(title, body, fileBase) {
  const css = `body{font-family:'IBM Plex Sans Arabic',Tahoma,sans-serif;margin:24px;color:#13221f}.sheet{page-break-after:always;margin-bottom:28px}.sheet:last-child{page-break-after:auto}h1{font-family:'Noto Kufi Arabic',Tahoma,sans-serif;font-size:22px;margin:0;color:#083a33}.sub{color:#5d6e69;font-size:13px;margin:4px 0 10px}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border:1px solid #9fb1ac;padding:5px;vertical-align:top;font-size:12px}thead{display:table-header-group}tr{break-inside:avoid}thead th{background:#e3f1ee}thead small{display:block;color:#5d6e69;font-weight:400}tbody th{background:#f3f6f4;width:80px}.it{border-right:4px solid #127566;background:#f4f7f6;border-radius:4px;padding:3px 6px;margin-bottom:3px}.it b{display:block}.it span{color:#5d6e69;font-size:11px}.off{color:#93a39f;text-align:center;background:#f6f8f7}.bar{margin-bottom:16px}.bar button{font:inherit;font-weight:700;padding:8px 18px;border-radius:10px;border:0;background:#0d5249;color:#fff;cursor:pointer}@media print{.bar{display:none}body{margin:0}@page{size:A4 landscape;margin:9mm}}`;
  const lt = '<', html = `${lt}!DOCTYPE html>${lt}html lang="ar" dir="rtl">${lt}head>${lt}meta charset="UTF-8">${lt}title>${esc(title)}${lt}/title>${lt}link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;700&family=Noto+Kufi+Arabic:wght@700&display=swap" rel="stylesheet">${lt}style>${css}${lt}/style>${lt}/head>${lt}body>${lt}div class="bar">${lt}button onclick="window.print()">طباعة${lt}/button>${lt}/div>${body}${lt}/body>${lt}/html>`;
  saveFile(fileBase + '_للطباعة.html', html);
}

/* ---------- Excel ---------- */
export function sheet(aoa, widths) { const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = widths.map(w => ({ wch: w })); return ws; }
export function newBook() { const wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] }; return wb; }
export const xlsxReady = () => { if (!window.XLSX) { toast('مكتبة Excel لم تُحمَّل بعد، أعد المحاولة بعد لحظات', true); return false; } return true; };
export function exportTablesXlsx(tables, fileBase) {
  if (!xlsxReady() || !tables.length) return;
  const sm = sem(), wb = newBook();
  const names = new Set();
  // اسم ورقة Excel لا يتجاوز 31 حرفاً ويجب ألا يتكرر
  const sheetName = t => { const base = t.title.replace(/^قسم /, '').replace('هندسة ', '').replace('السنة ', '').replace(/[\\/?*[\]:]/g, ' ').trim() || 'جدول'; let n = base.slice(0, 31), i = 2; while (names.has(n)) { const x = ' ' + i++; n = base.slice(0, 31 - x.length) + x; } names.add(n); return n; };
  tables.forEach(t => {
    const aoa = [[t.title], [sm.name + (t.sub ? ' • ' + t.sub : '')], [], ['اليوم', ...sm.slots.map((s, i) => `الفترة ${i + 1} (${s.start}–${s.end})`)]];
    for (const d of daysFor(t.ss)) aoa.push([d, ...sm.slots.map((_, i) => t.ss.filter(s => s.day === d && s.slot <= i && s.slot + (s.len || 1) > i).map(s => sesLines(s, t.show).join(' — ')).join('\n'))]);
    XLSX.utils.book_append_sheet(wb, sheet(aoa, [12, ...sm.slots.map(() => 36)]), sheetName(t));
  });
  saveFile(fileBase + '.xlsx', new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array' })));
}
export const FLAT_HEAD = ['اليوم', 'المحاضرة', 'الوقت', 'المدة', 'السنة', 'القسم', 'المادة', 'الفئات', 'النوع', 'المدرّس', 'القاعة أو المخبر', 'مشتركة', 'ملاحظة'];
export function exportSemesterXlsx(blank = false) {
  if (!xlsxReady()) return;
  const sm = sem(), wb = newBook();
  const all = flatten(S.depts).sort((a, b) => sm.days.indexOf(a.day) - sm.days.indexOf(b.day) || a.slot - b.slot || a.deptId.localeCompare(b.deptId) || a.year.localeCompare(b.year));
  const rows = blank ? [['الأحد', 1, '', 1, 'السنة الأولى', 'حاسوب', 'أساسيات الحاسوب', 'ف1', 'نظري', 'د. أحمد', '15', '', '']] :
    all.map(s => [s.day, s.slot + 1, slotTime(s.slot), s.len || 1, s.year, deptName(s.deptId), s.subject, s.groups?.length ? s.groups.join('+') : 'كامل الدفعة', s.kind === 'lab' ? 'عملي' : 'نظري', s.teacher || '', s.room ? roomName(s.room) : '', s.joint ? 'نعم' : '', s.note || '']);
  XLSX.utils.book_append_sheet(wb, sheet([FLAT_HEAD, ...rows], [10, 9, 13, 7, 13, 13, 32, 14, 8, 20, 22, 8, 24]), 'البرنامج');
  if (!blank) {
    const C = allConflicts(S.depts, S.rooms);
    const ca = [['النوع', 'اليوم', 'الفترة', 'التفاصيل']];
    const line = s => `${deptName(s.deptId)} (${s.year}): ${s.subject} [${groupLabel(s)}] - ${roomName(s.room)}`;
    C.room.forEach(([a, b]) => ca.push(['تضارب قاعة', a.day, a.slot + 1, line(a) + ' ⟷ ' + line(b)]));
    C.student.forEach(([a, b]) => ca.push(['تضارب طلاب', a.day, a.slot + 1, line(a) + ' ⟷ ' + line(b)]));
    orphans(S.depts, { sem: sm, years: years(), rooms: S.rooms }).forEach(({ s, why }) => ca.push(['لا تظهر في الجدول', s.day, s.slot + 1, line(s) + ' - ' + why]));
    C.teacher.forEach(([a, b]) => ca.push(['تنبيه مدرّس: ' + a.teacher, a.day, a.slot + 1, line(a) + ' ⟷ ' + line(b)]));
    if (ca.length === 1) ca.push(['لا توجد تضاربات', '', '', '']);
    XLSX.utils.book_append_sheet(wb, sheet(ca, [22, 10, 8, 110]), 'التضاربات');
    for (const d of sm.days) {
      const daySs = all.filter(s => s.day === d); if (!daySs.length) continue;
      const aoa = [['المكان', 'السعة', ...sm.slots.map((s, i) => `الفترة ${i + 1} (${s.start})`)]];
      for (const r of S.rooms) aoa.push([r.name, r.capacity || '', ...sm.slots.map((_, i) => { const it = daySs.filter(s => s.room === r.id && covers(s).includes(i)); return it.length ? it.map(s => `${deptName(s.deptId)} ${s.year.replace('السنة ', '')}: ${s.subject}`).join(' | ') : 'متاحة'; })]);
      XLSX.utils.book_append_sheet(wb, sheet(aoa, [24, 7, ...sm.slots.map(() => 34)]), 'إشغال ' + d);
    }
    const coh = [['القسم', 'السنة', 'عدد الطلاب', 'الفئات']];
    for (const dp of depts()) { const d = S.depts[dp.id]; if (!d?.cohorts) continue; for (const [y, c] of Object.entries(d.cohorts)) coh.push([dp.short || dp.name, y, c.students || '', (c.groups || []).map(g => `${g.name}: ${g.size || 0}`).join('، ')]); }
    XLSX.utils.book_append_sheet(wb, sheet(coh, [16, 14, 10, 50]), 'الدفعات والفئات');
  }
  XLSX.utils.book_append_sheet(wb, sheet([['المعرف', 'الاسم', 'النوع', 'البناء', 'الطابق', 'السعة'], ...S.rooms.map(r => [r.id, r.name, r.type === 'lab' ? 'مخبر' : 'قاعة', r.building, r.floor, r.capacity || ''])], [10, 28, 8, 8, 8, 8]), 'القاعات');
  saveFile(blank ? 'قالب_البرنامج.xlsx' : `برنامج_${sm.name}.xlsx`.replace(/\s+/g, '_'), new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array' })));
}
export { sessionSize };
