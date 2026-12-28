// صفحة الامتحانات: البرنامج، القاعات، التنسيق والاعتماد، الجداول، والعرض العام للطلاب
import { S, ACT, ON, $, esc, isAdmin, depts, years, deptName, deptFull, deptColor, roomById, roomName, roomGroups, ltr, toast, openOverlay, closeOverlay, confirmBox, run, opts, fmtTime, copyText, myName, saveFile, loadDepts } from './core.js';
import { uid, normName, flatten } from './logic.js';
import { examDates, dayName, fmtDate, need, seatsOf, examCap, flatEx, examRooms, placed, checkExam, roomLoad, allocRooms, autoExams, subjectsFrom, newExam } from './exam-logic.js';
import { drawGrids, printDoc, sheet, newBook, xlsxReady } from './print.js';
import { slotRow, ALL_DAYS } from './admin.js';
import { DRAG } from './drag.js';
import { saveMe } from './student.js';
import { mins } from './theme.js';

const rerender = () => window.__render();
const U = () => S.ui;
export const isCoord = () => !!S.profile?.active && ['admin', 'affairs'].includes(S.profile.role);
export const exam = () => S.exams?.find(e => e.id === S.examId) || null;
const exDept = id => S.exDepts?.[id] || { items: [], status: 'draft' };
const EXS = { draft: ['قيد الإعداد', 'pill'], submitted: ['بانتظار الاعتماد', 'pill warn'], approved: ['معتمد', 'pill ok'], returned: ['أُعيد للتعديل', 'pill danger'] };
const pill = st => `<span class="${(EXS[st] || EXS.draft)[1]}">${(EXS[st] || EXS.draft)[0]}</span>`;
const mayEdit = (profile, ex, deptId, st) => ['admin', 'affairs'].includes(profile?.role) || (profile?.role === 'dept' && profile.dept === deptId && ex?.status === 'open' && !['submitted', 'approved'].includes(st || 'draft'));
const canEdit = id => !!S.profile?.active && !!exam() && mayEdit(S.profile, exam(), id, exDept(id).status);
const slotT = (ex, i) => ex.slots[i] ? ltr(`${ex.slots[i].start}–${ex.slots[i].end}`) : '؟';
const ctx = (ex = exam()) => ({ ex, rooms: S.rooms, years: years(), deptName });
const deptIds = () => depts().map(d => d.id);
const shortY = y => String(y).replace('السنة ', '');
const byTime = (a, b) => (a.date || '9').localeCompare(b.date || '9') || (a.slot ?? 9) - (b.slot ?? 9) || years().indexOf(a.year) - years().indexOf(b.year);
const roomsTxt = (it, seats = true) => (it.rooms || []).map(r => roomName(r.id) + (seats && it.rooms.length > 1 && r.seats ? ` (${r.seats})` : '')).join('، ') || 'لم تُحدَّد القاعة';

/* ---------- المتابعة الحية (تبدأ عند فتح الصفحة فقط، توفيراً للحصة المجانية) ---------- */
export function ensureExams(pub = false) {
  if (S.unsub.exams) return;
  S.exErr = null; S.exReady = false; S.exams = []; S.unsub.exams = () => {};
  const bad = e => { console.warn(e); S.exErr = e; S.exReady = true; rerender(); };
  S.unsub.exams = S.backend.watchExams(pub, l => {
    S.exams = l.sort((a, b) => String(b.start).localeCompare(String(a.start))); S.exReady = true;
    if (!exam()) S.examId = S.exams[0]?.id || null;
    rerender();
  }, bad);
}
function ensureExDepts(pub = false) {
  if (S.unsub.exDFor === S.examId) return;
  S.unsub.exD?.(); S.exDepts = {}; S.exDReady = !S.examId; S.unsub.exDFor = S.examId;
  if (S.examId) S.unsub.exD = S.backend.watchExamDepts(S.examId, pub, d => { S.exDepts = d; S.exDReady = true; rerender(); }, e => { S.exErr = e; S.exDReady = true; rerender(); });
}
/* ---------- امتحانات هذه اللحظة، للوحة المتابعة ---------- */
const localDay = (d = new Date()) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
/** الدورات الجارية اليوم. قد تتداخل دورتان، مثل النظاميين وطلاب السنوات السابقة */
export const activeExams = () => { const t = localDay(); return (S.exams || []).filter(e => e.start <= t && t <= e.end); };
export function examsNow(watch = true) {
  if (watch) ensureExams(); if (S.exErr) return null;
  if (!S.exReady) return watch ? { loading: true } : null;
  const act = activeExams(); if (!act.length) return null;
  S.exNow ||= {};
  if (watch) for (const e of act) if (!S.unsub['exNow_' + e.id]) {
    S.unsub['exNow_' + e.id] = () => {};
    S.unsub['exNow_' + e.id] = S.backend.watchExamDepts(e.id, false, d => { S.exNow[e.id] = d; rerender(); }, () => { S.exNow[e.id] = {}; rerender(); });
  }
  const today = localDay(), n = new Date(), t = n.getHours() * 60 + n.getMinutes(), next = [];
  for (const e of act) for (const date of examDates(e)) {
    if (date < today) continue;
    const slot = e.slots.findIndex(s => date > today || mins(s.end) > t); if (slot < 0) continue;
    next.push({ e, date, slot, start: mins(e.slots[slot].start), live: date === today && mins(e.slots[slot].start) <= t }); break;
  }
  if (!next.length) return null;
  const f = next.filter(x => x.live).length ? next.filter(x => x.live) : (() => { const m = next.reduce((a, b) => b.date < a.date || (b.date === a.date && b.start < a.start) ? b : a); return next.filter(x => x.date === m.date && x.start === m.start); })();
  if (watch && f.some(x => !S.exNow[x.e.id])) return { loading: true };
  const items = f.flatMap(x => flatEx(S.exNow[x.e.id] || {}).filter(i => i.date === x.date && i.slot === x.slot)), a = f[0];
  return { live: a.live, today: a.date === today, day: `${dayName(a.date)} ${ltr(fmtDate(a.date))}`, date: a.date, when: slotT(a.e, a.slot), examId: a.e.id, items, key: f.map(x => x.e.id + x.date + x.slot + x.live).join() };
}
export function resetExams() { S.exNow = {};  S.exams = []; S.examId = null; S.exDepts = {}; S.exReady = false; S.exDReady = false; S.exErr = null; ED = null; PROP = null; S.ui.exDept = undefined; S.ui.exYear = ''; S.ui.exTab = 'plan'; }

/* =================== الصفحة =================== */
export function viewExams() {
  ensureExams();
  if (!S.exReady) return '<div class="loader">جارٍ تحميل الامتحانات…</div>';
  if (S.exErr) return `<div class="card"><h2>تعذّر فتح الامتحانات</h2><div class="alert err" style="margin-top:10px">${S.exErr.code === 'permission-denied' ? 'قواعد الحماية الجديدة لم تُنشر بعد. انسخ محتوى firestore.rules الجديد إلى Firebase > Firestore > Rules ثم اضغط Publish، وحدّث هذه الصفحة.' : esc(S.errText(S.exErr))}</div></div>`;
  const ex = exam(), u = U();
  if (!ex) return `<div class="page-head"><h1>الامتحانات</h1></div><div class="card empty"><h2>لا توجد دورة امتحانية بعد</h2><p>${isCoord() ? 'ابدأ بتحديد تاريخ البداية والنهاية والفترات.' : 'ينشئها مدير الشؤون العلمية أو مدير النظام، ثم يضع كل قسم برنامجه.'}</p>${isCoord() ? '<br><button class="btn primary" data-act="exNew">+ دورة امتحانية جديدة</button>' : ''}</div>`;
  ensureExDepts();
  const tabs = { plan: 'البرنامج', rooms: 'القاعات', coord: 'التنسيق والاعتماد', out: 'الجداول والطباعة' };
  if (!tabs[u.exTab]) u.exTab = 'plan';
  return `<div class="page-head"><div><h1>${esc(ex.name)}</h1><p>من ${ltr(fmtDate(ex.start))} إلى ${ltr(fmtDate(ex.end))} • ${ex.slots.map((_, i) => slotT(ex, i)).join(' و')} • ${ex.seatPct}% من المقاعد ${ex.status === 'open' ? '<span class="pill ok">مفتوحة للأقسام</span>' : '<span class="pill warn">مقفلة</span>'} ${ex.published ? '<span class="pill brand">منشورة للطلاب</span>' : ''}</p></div>
    <div class="row">${S.exams.length > 1 ? `<select class="in" style="width:auto" data-on="exPick" aria-label="الدورة الامتحانية">${opts(S.exams, ex.id, e => e.name, e => e.id)}</select>` : ''}${isCoord() ? '<button class="btn" data-act="exEdit">إعدادات الدورة</button><button class="btn" data-act="exNew">+ دورة جديدة</button>' : ''}</div></div>
    <div class="seg" style="margin-bottom:14px">${Object.entries(tabs).map(([k, v]) => `<button class="${u.exTab === k ? 'on' : ''}" data-act="exTab" data-v="${k}">${v}</button>`).join('')}</div>
    ${!S.exDReady ? '<div class="loader">جارٍ التحميل…</div>' : { plan: viewPlan, rooms: viewLoad, coord: viewCoord, out: viewOut }[u.exTab](ex)}`;
}
ACT.exTab = el => { U().exTab = el.dataset.v; rerender(); };
ON.exPick = el => { S.examId = el.value; rerender(); };

const curEx = () => { const u = U(); if (u.exDept === undefined) u.exDept = S.profile?.role === 'dept' ? S.profile.dept : deptIds()[0]; if (u.exDept && !deptIds().includes(u.exDept)) u.exDept = deptIds()[0]; return u.exDept; };
/** نتيجة فحص كل الامتحانات مرة واحدة */
function issues(ex) { const m = {}; for (const it of flatEx(S.exDepts)) m[it.id] = checkExam(it, it.deptId, S.exDepts, ctx(ex)); return m; }

/* ---------- البرنامج ---------- */
function viewPlan(ex) {
  const did = curEx(), dates = examDates(ex), chk = issues(ex), u = U(), y = years().includes(u.exYear) ? u.exYear : '';
  const all = flatEx(S.exDepts).filter(i => (!did || i.deptId === did) && (!y || i.year === y)).sort(byTime);
  const ed = did ? canEdit(did) : false, d = did ? exDept(did) : null, st = d?.status || 'draft';
  const off = all.filter(i => !placed(i) || !dates.includes(i.date) || i.slot >= ex.slots.length);
  const card = i => { const c = chk[i.id]; return `<button ${ed ? 'data-drag="ex"' : ''} class="ses${c.errors.length ? ' err' : c.warnings.length ? ' warn' : ''}${i.mixed ? ' joint' : ''}" style="--c:${deptColor(i.deptId)}" data-act="exItem" data-id="${esc(i.id)}" data-dept="${esc(i.deptId)}"><b>${esc(i.subject)}${i.carryOnly ? ' <span class="tag">حملة</span>' : ''}${i.mixed ? ' <span class="tag">مختلطة</span>' : ''}</b><span class="meta"><span>${did ? '' : esc(deptName(i.deptId)) + ' '}${esc(shortY(i.year))}</span><span>${need(i) || '؟'} متقدم</span><span>${esc(roomsTxt(i, false))}</span></span></button>`; };
  const bad = all.filter(i => chk[i.id].errors.length).length, short = all.filter(i => placed(i) && need(i) > seatsOf(i)).length;
  const stat = (n, l, cls = '') => `<div class="stat ${n ? cls : ''}"><b>${n}</b><span>${l}</span></div>`;
  return `<div class="stack">
    ${did && st === 'returned' ? `<div class="alert err"><b>أُعيد البرنامج للتعديل</b>${d.note ? ': ' + esc(d.note) : ''}</div>` : ''}
    ${did && S.profile.role === 'dept' && did === S.profile.dept && !ed ? `<div class="alert info">${ex.status !== 'open' ? 'الدورة مقفلة للتعديل.' : st === 'approved' ? 'اعتُمد البرنامج. لأي تغيير تواصل مع مدير الشؤون العلمية ليعيده إليك.' : 'أُرسل البرنامج وهو بانتظار الاعتماد. اسحبه إن أردت التعديل.'}</div>` : ''}
    <div class="card" style="padding:14px"><div class="row" style="align-items:flex-end;gap:14px">
      <label class="field"><span>القسم</span><select class="in" data-on="exDeptSel"><option value="">كل الأقسام (للتنسيق)</option>${opts(depts(), did, x => x.name, x => x.id)}</select></label>
      <label class="field"><span>السنة</span><select class="in" data-on="exYearSel"><option value="">كل السنوات</option>${opts(years(), y)}</select></label>
      ${did ? `<div class="field"><span>حالة البرنامج</span><div style="min-height:42px;display:flex;align-items:center">${pill(st)}</div></div>` : ''}
      <div class="row" style="margin-inline-start:auto">${ed ? `<button class="btn primary" data-act="exAdd">+ امتحان</button><button class="btn" data-act="exImport">استيراد المواد من البرنامج</button>${d.items.length ? '<button class="btn" data-act="exAuto">توزيع تلقائي</button>' : ''}` : ''}
      ${did && S.profile.role === 'dept' && did === S.profile.dept && ex.status === 'open' ? (st === 'submitted' ? '<button class="btn" data-act="exWithdraw">سحب للتعديل</button>' : ed && d.items.length ? '<button class="btn accent" data-act="exSubmit">إرسال للاعتماد</button>' : '') : ''}</div>
    </div></div>
    <div class="stats">${stat(all.length, 'امتحان')}${stat(off.length, 'بلا موعد', 'warn')}${stat(bad, 'فيه تضارب', 'danger')}${stat(short, 'مقاعده لا تكفي', 'warn')}</div>
    ${off.length ? `<div class="card"><div class="card-h"><h2>بحاجة إلى موعد</h2><span class="pill warn">${off.length}</span></div><div class="rooms-grid" style="grid-template-columns:repeat(auto-fill,minmax(210px,1fr))">${off.map(card).join('')}</div></div>` : ''}
    ${all.length || ed ? `<div class="scroll"><table class="tt" style="min-width:560px"><thead><tr><th>التاريخ</th>${ex.slots.map((x, i) => `<th>الفترة ${i + 1}<small dir="ltr">${esc(x.start)}–${esc(x.end)}</small></th>`).join('')}</tr></thead><tbody>
      ${dates.map(dt => `<tr><td class="day">${dayName(dt)}<div class="tiny muted" dir="ltr">${fmtDate(dt)}</div></td>${ex.slots.map((_, i) => `<td class="${ed ? 'add' : ''}" ${ed ? `data-act="exAdd" data-drop="ex" data-date="${dt}" data-slot="${i}"` : ''}>${all.filter(x => x.date === dt && x.slot === i).map(card).join('')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : `<div class="card empty">لم يُدخل ${did ? 'هذا القسم' : 'أي قسم'} امتحاناته بعد.</div>`}
    <p class="small muted">الإطار الأحمر: تضارب • المتقطّع: تنبيه. انقر أي امتحان لعرض السبب.${ed ? ' انقر أي خانة لإضافة امتحان، أو اسحب امتحاناً إلى موعد آخر (على الهاتف: اضغط مطوّلاً ثم اسحب).' : ''}</p></div>`;
}
const pubSave = () => { if (!S.authUser) { const u = U(); saveMe(u.exDept, u.exYear); u.ttDept = u.exDept; u.ttYear = u.exYear; u.ttGroup = ''; } };
ON.exDeptSel = el => { U().exDept = el.value; pubSave(); rerender(); };
ON.exYearSel = el => { U().exYear = el.value; pubSave(); rerender(); };

/* ---------- الحفظ: داخل معاملة تعيد الفحص على أحدث بيانات كل الأقسام ---------- */
function saveEx(deptId, fn, okMsg) {
  const eid = S.examId, prof = S.profile;
  return run(() => S.backend.updateExamDept(eid, deptId, deptIds(), (fresh, exDoc) => {
    const d = fresh[deptId] || { items: [], status: 'draft', note: '' };
    if (!mayEdit(prof, exDoc, deptId, d.status)) throw new Error(exDoc.status !== 'open' ? 'الدورة مقفلة للتعديل.' : 'البرنامج مُرسل أو معتمد، فلا يمكن تعديله الآن.');
    const before = d.items || [], items = fn(before.map(x => ({ ...x, rooms: (x.rooms || []).map(r => ({ ...r })) })));
    const c = ctx(exDoc), A = { ...fresh, [deptId]: { ...d, items } }, B = { ...fresh, [deptId]: { ...d, items: before } };
    for (const it of items) {
      const o = before.find(b => b.id === it.id); if (o && JSON.stringify(o) === JSON.stringify(it)) continue;
      const pre = new Set(o ? checkExam(o, deptId, B, c).errors : []), bad = checkExam(it, deptId, A, c).errors.filter(e => !pre.has(e));
      if (bad.length) throw new Error(`لم يُحفظ «${it.subject}»: ${bad[0]}`);
    }
    return { items, status: d.status || 'draft', note: d.note || '' };
  }, myName()), okMsg);
}
function setStatus(deptId, status, note, okMsg) {
  const prof = S.profile;
  return run(() => S.backend.updateExamDept(S.examId, deptId, deptIds(), (fresh, exDoc) => {
    const d = fresh[deptId] || { items: [] };
    if (!['admin', 'affairs'].includes(prof.role) && (exDoc.status !== 'open' || d.status === 'approved')) throw new Error('لا يمكن تغيير حالة البرنامج الآن.');
    if (status === 'submitted' || status === 'approved') { const c = ctx(exDoc), b = (d.items || []).find(i => checkExam(i, deptId, fresh, c).errors.length); if (b) throw new Error(`عالِج التضارب أولاً في «${b.subject}»: ${checkExam(b, deptId, fresh, c).errors[0]}`); }
    return { items: d.items || [], status, note: note ?? '' };
  }, myName()), okMsg);
}
const incomplete = id => exDept(id).items.filter(i => !placed(i) || !(i.rooms || []).length || need(i) > seatsOf(i)).length;
ACT.exSubmit = async () => {
  const n = incomplete(S.profile.dept);
  if (!await confirmBox('إرسال البرنامج للاعتماد', `${n ? `<b>تنبيه:</b> ${n} امتحان بلا موعد أو قاعة كافية.<br>` : ''}سيُرسل إلى مدير الشؤون العلمية، ولن تستطيع تعديله إلا إذا سحبته أو أعاده إليك.`, 'إرسال', false)) return;
  setStatus(S.profile.dept, 'submitted', '', 'أُرسل البرنامج للاعتماد');
};
ACT.exWithdraw = () => setStatus(S.profile.dept, 'draft', '', 'عاد البرنامج إليك للتعديل');

/* ---------- نقل امتحان بالسحب ---------- */
DRAG.ex = card => {
  const did = card.dataset.dept, it = exDept(did).items.find(x => x.id === card.dataset.id); if (!it || !canEdit(did)) return null;
  const ex = exam(), c = ctx(ex), all = flatEx(S.exDepts), list = examRooms(ex, S.rooms), n = need(it);
  const test = td => {
    const date = td.dataset.date, slot = +td.dataset.slot; if (it.date === date && it.slot === slot) return { st: 'same', why: 'الموعد الحالي' };
    let rooms = it.rooms || [], m = { ...it, date, slot, rooms }, r = checkExam(m, did, S.exDepts, c), note = '';
    if (r.errors.length || (!rooms.length && n)) {
      const e = checkExam({ ...m, rooms: [] }, did, S.exDepts, c).errors[0]; if (e) return { st: 'no', why: e };
      const a = n ? allocRooms(n, it.mixed, roomLoad(all, date, slot, it.id), list, ex) : []; if (!a) return { st: 'no', why: 'لا توجد قاعات تكفي في هذا الموعد.' };
      note = rooms.length ? 'القاعة محجوزة، ستُنقل إلى ' : 'متاح، '; rooms = a.map(x => ({ ...x, proctor: rooms.find(o => o.id === x.id)?.proctor || '' })); m = { ...m, rooms }; r = checkExam(m, did, S.exDepts, c); if (r.errors.length) return { st: 'no', why: r.errors[0] };
      note += rooms.map(x => roomName(x.id)).join('، ') || 'بلا قاعة';
    }
    const w = r.warnings.find(x => /اليوم نفسه|الحاملين|المراقب/.test(x));
    return { st: w || (note && it.rooms?.length) ? 'alt' : 'ok', why: w || note || `متاح، ${rooms.map(x => roomName(x.id)).join('، ') || 'بلا قاعة'}`, rooms };
  };
  const put = p => saveEx(did, l => { const x = l.find(z => z.id === it.id); if (!x) throw new Error('حُذف هذا الامتحان.'); Object.assign(x, p); return l; });
  return { test, async drop(td, r) {
    if (r.st === 'same') return; if (r.st === 'no') { toast(r.why, true); return; }
    try {
      await put({ date: td.dataset.date, slot: +td.dataset.slot, rooms: r.rooms });
      toast(`نُقل امتحان «${it.subject}» إلى ${dayName(td.dataset.date)} ${ltr(fmtDate(td.dataset.date))}، الفترة ${+td.dataset.slot + 1}`, false, { label: 'تراجع', fn: () => put({ date: it.date, slot: it.slot, rooms: it.rooms }).then(() => toast('أُعيد إلى موعده السابق'), () => {}) });
    } catch (e) { /* عُرض السبب في الرسالة */ }
  } };
};

/* ---------- محرر الامتحان ---------- */
let ED = null;
ACT.exAdd = el => {
  const did = curEx(); if (!did || !canEdit(did)) return;
  ED = { deptId: did, isNew: true, it: newExam({ year: U().exYear || years()[0], date: el?.dataset?.date || '', slot: el?.dataset?.slot != null ? +el.dataset.slot : null }) }; drawEx();
};
ACT.exItem = el => {
  const it = exDept(el.dataset.dept).items.find(x => x.id === el.dataset.id); if (!it) return;
  ED = { deptId: el.dataset.dept, isNew: false, it: { ...it, rooms: (it.rooms || []).map(r => ({ ...r })) }, ro: !canEdit(el.dataset.dept) }; drawEx();
};
const proctorList = () => [...new Set([...flatEx(S.exDepts).flatMap(i => i.rooms.map(r => r.proctor)), ...flatten(S.depts).map(s => s.teacher)].map(x => (x || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
function drawEx() {
  const ex = exam(), i = ED.it, dis = ED.ro ? 'disabled' : '', st = exDept(ED.deptId).status;
  const subs = [...new Set((S.depts[ED.deptId]?.sessions || []).map(s => s.subject))];
  openOverlay(`<aside class="drawer" role="dialog" aria-modal="true" aria-label="محرر الامتحان"><div class="drawer-h"><div><h2>${ED.ro ? 'تفاصيل الامتحان' : ED.isNew ? 'امتحان جديد' : 'تعديل الامتحان'}</h2><p class="small muted">قسم ${esc(deptFull(ED.deptId))}</p></div><button class="x" data-act="closeOv" aria-label="إغلاق">✕</button></div>
    <div class="drawer-b" id="exBody">
      ${!ED.ro && isCoord() && ['submitted', 'approved'].includes(st) ? '<div class="alert info small">هذا البرنامج مُرسل أو معتمد. تعديلك يُحفظ مباشرة دون تغيير حالته.</div>' : ''}
      <label class="field"><span>المادة</span><input class="in" data-on="ex" data-k="subject" value="${esc(i.subject)}" list="dlEx" ${dis} ${ED.isNew ? 'autofocus' : ''}><datalist id="dlEx">${subs.map(x => `<option value="${esc(x)}">`).join('')}</datalist></label>
      <div class="grid3"><label class="field"><span>السنة</span><select class="in" data-on="ex" data-k="year" ${dis}>${opts(years(), i.year)}</select></label>
        <label class="field"><span>طلاب السنة</span><input class="in num" type="number" min="0" data-on="ex" data-k="students" value="${i.students || ''}" ${dis || (i.carryOnly ? 'disabled' : '')}></label>
        <label class="field"><span>عدد الحملة</span><input class="in num" type="number" min="0" data-on="ex" data-k="carry" value="${i.carry || ''}" ${dis}></label></div>
      <div class="row" style="gap:18px"><label class="chk"><input type="checkbox" data-on="ex" data-k="carryOnly" ${i.carryOnly ? 'checked' : ''} ${dis}> للحملة فقط</label>
        <label class="chk"><input type="checkbox" data-on="ex" data-k="mixed" ${i.mixed ? 'checked' : ''} ${dis}> قاعة مختلطة (تُشارَك مع امتحانات أخرى)</label></div>
      <div class="grid2"><label class="field"><span>التاريخ</span><select class="in" data-on="ex" data-k="date" ${dis}><option value="">— بلا موعد الآن —</option>${opts([...new Set([...examDates(ex), ...(i.date ? [i.date] : [])])].sort(), i.date, d => `${dayName(d)} ${ltr(fmtDate(d))}`)}</select></label>
        <label class="field"><span>الفترة</span><select class="in" data-on="ex" data-k="slot" ${dis}><option value="">—</option>${opts(ex.slots.map((_, k) => k), i.slot, k => `الفترة ${k + 1} (${slotT(ex, k)})`)}</select></label></div>
      <div id="exRooms"></div>
      <label class="field"><span>ملاحظة</span><input class="in" data-on="ex" data-k="note" value="${esc(i.note || '')}" ${dis}></label>
      <div id="exCheck"></div>
    </div>${ED.ro ? '' : `<div class="drawer-f"><button class="btn primary" id="exSaveBtn" data-act="exSave">حفظ</button>${ED.isNew ? '' : '<button class="btn danger" data-act="exDel" style="margin-inline-start:auto">حذف</button>'}</div>`}</aside>`);
  drawExRooms(); drawExCheck();
}
const edLoad = () => roomLoad(flatEx(S.exDepts), ED.it.date, ED.it.slot, ED.it.id);
/** المقاعد الباقية للامتحان الحالي في قاعة: 0 تعني غير متاحة */
const leftIn = (r, load) => { const l = load[r.id]; return l && !(l.open && ED.it.mixed) ? 0 : examCap(r, exam()) - (l?.used || 0); };
function drawExRooms() {
  const box = $('exRooms'); if (!box) return; const i = ED.it, ex = exam();
  if (!placed(i)) { box.innerHTML = '<div class="alert info small">اختر التاريخ والفترة لتظهر القاعات المتاحة.</div>'; return; }
  const load = edLoad(), list = examRooms(ex, S.rooms), mine = new Set(i.rooms.map(r => r.id)), n = need(i);
  const free = list.filter(r => !mine.has(r.id) && leftIn(r, load) > 0);
  box.innerHTML = `<div class="field"><span>القاعات والمراقبون</span>
    ${i.rooms.map((r, k) => { const rm = roomById(r.id), l = load[r.id]; return `<div class="card flat" style="padding:10px"><div class="row between"><b>${esc(roomName(r.id))}</b><span class="tiny muted">السعة الامتحانية ${rm ? examCap(rm, ex) : '؟'}${l ? ` • فيها ${l.used}: ${l.items.map(o => esc(o.subject)).join('، ')}` : ''}</span>${ED.ro ? '' : `<button class="btn sm danger" data-act="exRDel" data-i="${k}">إزالة</button>`}</div>
      <div class="row" style="margin-top:6px;flex-wrap:nowrap"><input class="in num" style="max-width:100px" type="number" min="0" aria-label="عدد الطلاب" placeholder="العدد" value="${r.seats || ''}" data-on="exR" data-i="${k}" data-k="seats" ${ED.ro ? 'disabled' : ''}><input class="in" aria-label="المراقبون" placeholder="المراقبون (افصل بفاصلة)" value="${esc(r.proctor || '')}" list="dlPr" data-on="exR" data-i="${k}" data-k="proctor" ${ED.ro ? 'disabled' : ''}></div></div>`; }).join('') || '<small>لم تُحدَّد قاعة بعد.</small>'}
    <datalist id="dlPr">${proctorList().map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    ${ED.ro ? '' : `<div class="row"><select class="in" style="flex:1;width:auto" data-on="exRAdd" aria-label="إضافة قاعة"><option value="">+ إضافة قاعة…</option>${roomGroups().map(g => { const rs = g.parts.flatMap(p => p.items).filter(r => free.includes(r)); return rs.length ? `<optgroup label="${esc(g.title)}">${rs.map(r => `<option value="${esc(r.id)}">${esc(r.name)} • ${leftIn(r, load)} مقعد${load[r.id] ? ' متبقٍّ (مختلطة)' : ''}</option>`).join('')}</optgroup>` : ''; }).join('')}</select><button class="btn" data-act="exSuggest" ${n ? '' : 'disabled title="أدخل عدد المتقدمين أولاً"'}>اقتراح قاعات</button></div>`}</div>`;
}
function drawExCheck() {
  const box = $('exCheck'); if (!box) return; const i = ED.it, c = ctx();
  const res = checkExam(i, ED.deptId, S.exDepts, c), o = exDept(ED.deptId).items.find(x => x.id === i.id);
  const pre = new Set(o ? checkExam(o, ED.deptId, S.exDepts, c).errors : []), bad = res.errors.filter(e => !pre.has(e)), old = res.errors.filter(e => pre.has(e));
  const ul = a => `<ul>${a.map(e => `<li>${esc(e)}</li>`).join('')}</ul>`;
  box.innerHTML = `<div class="small muted" style="margin-bottom:6px">المتقدمون: <b>${need(i)}</b> • المقاعد المخصصة: <b>${seatsOf(i)}</b></div>` + (bad.length ? `<div class="alert err"><b>لا يمكن الحفظ:</b>${ul(bad)}</div>` : '') + (old.length ? `<div class="alert err" style="margin-top:8px"><b>تضارب موجود من قبل:</b>${ul(old)}</div>` : '') + (res.warnings.length ? `<div class="alert warn" style="margin-top:8px"><b>تنبيهات:</b>${ul(res.warnings)}</div>` : '') + (!res.errors.length && !res.warnings.length ? '<div class="alert ok">الامتحان مكتمل وبلا تضارب.</div>' : '');
  const b = $('exSaveBtn'); if (b) b.disabled = !!bad.length;
}
ON.ex = el => {
  const k = el.dataset.k, i = ED.it; let v = el.type === 'checkbox' ? el.checked : el.value;
  if (k === 'students' || k === 'carry') v = Math.max(0, Math.trunc(+v || 0)); if (k === 'slot') v = v === '' ? null : +v;
  if (i[k] === v) return; i[k] = v;
  if (k === 'carryOnly') { const s = document.querySelector('[data-on="ex"][data-k="students"]'); if (s) s.disabled = v; }
  // تغيّر العدد وله قاعة واحدة: يتبعه عدد المقاعد
  if (['students', 'carry', 'carryOnly'].includes(k) && i.rooms.length === 1) i.rooms[0].seats = need(i);
  if (['date', 'slot', 'mixed', 'students', 'carry', 'carryOnly'].includes(k)) drawExRooms();
  drawExCheck();
};
ON.exR = el => { const r = ED.it.rooms[+el.dataset.i]; if (!r) return; r[el.dataset.k] = el.dataset.k === 'seats' ? Math.max(0, Math.trunc(+el.value || 0)) : el.value; drawExCheck(); };
ON.exRAdd = el => { const r = roomById(el.value); if (!r) return; const left = leftIn(r, edLoad()), miss = need(ED.it) - seatsOf(ED.it); ED.it.rooms.push({ id: r.id, seats: Math.max(0, Math.min(left, miss)), proctor: '' }); drawExRooms(); drawExCheck(); };
ACT.exRDel = el => { ED.it.rooms.splice(+el.dataset.i, 1); drawExRooms(); drawExCheck(); };
ACT.exSuggest = () => { const i = ED.it, ex = exam(), rs = allocRooms(need(i), i.mixed, edLoad(), examRooms(ex, S.rooms), ex); if (!rs) { toast('لا توجد قاعات تكفي في هذا الوقت. جرّب فترة أخرى.', true); return; } i.rooms = rs.map((r, k) => ({ ...r, proctor: i.rooms.find(x => x.id === r.id)?.proctor || '' })); drawExRooms(); drawExCheck(); };
ACT.exSave = async el => {
  const it = { ...ED.it, subject: ED.it.subject.trim(), rooms: placed(ED.it) ? ED.it.rooms.map(r => ({ ...r, proctor: (r.proctor || '').trim() })) : [] };
  if (!placed(it)) { it.date = ''; it.slot = null; }
  el.disabled = true;
  try { await saveEx(ED.deptId, l => { const k = l.findIndex(x => x.id === it.id); if (k >= 0) l[k] = it; else l.push(it); return l; }, 'تم حفظ الامتحان'); ED = null; closeOverlay(); } catch (e) { el.disabled = false; }
};
ACT.exDel = async () => { const { deptId, it } = ED; if (!await confirmBox('حذف الامتحان', `سيُحذف امتحان «${esc(it.subject)}».`, 'حذف')) return; await saveEx(deptId, l => l.filter(x => x.id !== it.id), 'تم حذف الامتحان'); ED = null; };

/* ---------- استيراد المواد من البرنامج الأسبوعي ---------- */
let IMP = null;
ACT.exImport = async () => {
  const did = curEx(), ex = exam(); if (!S.sems.length) { toast('لا يوجد فصل دراسي تُستورد منه المواد', true); return; }
  const sid = S.sems.some(s => s.id === ex.semId) ? ex.semId : S.semId;
  const d = sid === S.semId && S.deptsReady ? S.depts[did] : (await run(() => loadDepts(sid)))[did];
  const have = new Set(exDept(did).items.filter(i => !i.carryOnly).map(i => i.year + '|' + normName(i.subject)));
  IMP = { did, list: subjectsFrom(d, years()).filter(x => !have.has(x.year + '|' + normName(x.subject))) };
  if (!IMP.list.length) { toast(d?.sessions?.length ? 'كل مواد البرنامج موجودة مسبقاً' : 'لا توجد محاضرات لهذا القسم في الفصل المرتبط', !d?.sessions?.length); return; }
  const noN = [...new Set(IMP.list.filter(x => !x.students).map(x => x.year))];
  openOverlay(`<aside class="drawer" role="dialog" aria-modal="true"><div class="drawer-h"><div><h2>استيراد المواد</h2><p class="small muted">${esc(deptFull(did))} • ${esc(S.sems.find(s => s.id === sid)?.name || '')}</p></div><button class="x" data-act="closeOv">✕</button></div><div class="drawer-b">
    ${noN.length ? `<div class="alert warn small">لم يُدخل عدد طلاب: ${noN.map(esc).join('، ')}. أدخله هنا، أو من صفحة «الدفعات والفئات» قبل الاستيراد.<div class="row" style="margin-top:8px">${noN.map(y => `<label class="row">${esc(shortY(y))} <input class="in num impN" data-y="${esc(y)}" type="number" min="0" style="width:90px;min-height:34px"></label>`).join('')}</div></div>` : ''}
    <p class="small muted">المواد العملية فقط غير محددة. أزل ما ليس له امتحان.</p>
    ${years().filter(y => IMP.list.some(x => x.year === y)).map(y => `<div><h3 style="margin-bottom:6px">${esc(y)}</h3>${IMP.list.map((x, k) => x.year === y ? `<label class="chk" style="display:flex;padding:4px 0"><input type="checkbox" class="impS" data-i="${k}" ${x.theory ? 'checked' : ''}> ${esc(x.subject)}${x.theory ? '' : ' <span class="pill">عملي فقط</span>'}</label>` : '').join('')}</div>`).join('')}
    </div><div class="drawer-f"><button class="btn primary" data-act="exImpGo">استيراد المحدد</button></div></aside>`);
};
ACT.exImpGo = async el => {
  const n = Object.fromEntries([...document.querySelectorAll('.impN')].map(x => [x.dataset.y, Math.max(0, +x.value || 0)]));
  const add = [...document.querySelectorAll('.impS:checked')].map(c => IMP.list[+c.dataset.i]).map(x => newExam({ subject: x.subject, year: x.year, students: x.students || n[x.year] || 0 }));
  if (!add.length) { toast('حدّد مادة واحدة على الأقل', true); return; }
  el.disabled = true; try { await saveEx(IMP.did, l => [...l, ...add], `أُضيفت ${add.length} مادة، حدّد مواعيدها أو استخدم التوزيع التلقائي`); closeOverlay(); } catch (e) { el.disabled = false; }
};

/* ---------- التوزيع التلقائي ---------- */
let PROP = null;
ACT.exAuto = () => { PROP = { did: curEx(), scope: exDept(curEx()).items.some(i => !placed(i)) ? 'new' : 'all', mixMax: exam().mixMax ?? 15, seed: 1, res: null }; drawAuto(); };
function drawAuto() {
  const p = PROP, r = p.res, its = exDept(p.did).items, zero = its.filter(i => !need(i)).length;
  const line = (l, a, b) => `<tr><td>${l}</td><td class="n">${a ?? '—'}</td><td class="n"><b>${b ?? '—'}</b></td></tr>`;
  openOverlay(`<aside class="drawer" role="dialog" aria-modal="true"><div class="drawer-h"><div><h2>توزيع تلقائي</h2><p class="small muted">${esc(deptFull(p.did))}</p></div><button class="x" data-act="closeOv">✕</button></div><div class="drawer-b">
    ${!r ? `<p class="small muted">يباعد بين امتحانات السنة الواحدة، ويتجنب تعارض الحملة، ولا يمس قاعات الأقسام الأخرى. لن يُحفظ شيء قبل موافقتك.</p>
      <div class="field"><span>ماذا يُوزَّع؟</span><div class="seg"><button class="${p.scope === 'new' ? 'on' : ''}" data-act="exAuScope" data-v="new">التي بلا موعد فقط</button><button class="${p.scope === 'all' ? 'on' : ''}" data-act="exAuScope" data-v="all">إعادة توزيع الكل</button></div></div>
      ${p.scope === 'all' ? '<div class="alert warn small">ستتغير مواعيد هذا القسم وقاعاته، وتُمسح أسماء المراقبين لأن القاعات قد تتبدل.</div>' : ''}
      <label class="field"><span>قاعة مختلطة إذا كان المتقدمون هذا العدد أو أقل</span><input class="in num" style="max-width:140px" type="number" min="0" value="${p.mixMax}" id="exMix"><small>ضع 0 لإيقاف القاعات المختلطة.</small></label>
      ${zero ? `<div class="alert warn">${zero} امتحان بلا عدد متقدمين: سيُحدَّد موعده بلا قاعة.</div>` : ''}`
      : `<table class="data"><thead><tr><th></th><th>قبل</th><th>بعد</th></tr></thead><tbody>${line('امتحانات لها موعد', r.before.placed, r.after.placed)}${line('بلا موعد', r.before.left, r.after.left)}${line('امتحانان لسنة واحدة في يوم', r.before.same, r.after.same)}${line('تعارض محتمل للحملة', r.before.carry, r.after.carry)}${line('أقل فاصل بين امتحانين (أيام)', r.before.gap, r.after.gap)}</tbody></table>
      ${r.after.left ? `<div class="alert err">لم يتسع الوقت أو القاعات لـ${r.after.left} امتحان. زد الأيام أو القاعات أو نسبة المقاعد من إعدادات الدورة.</div>` : ''}
      ${years().map(y => { const l = r.items.filter(i => i.year === y && placed(i)).sort(byTime); return l.length ? `<div><h3>${esc(y)}</h3>${l.map(i => `<div class="small" style="padding:4px 0;border-bottom:1px solid var(--line-2)"><b>${esc(i.subject)}</b> ${i.mixed ? '<span class="pill joint">مختلطة</span>' : ''}<br><span class="muted">${dayName(i.date)} ${ltr(fmtDate(i.date))} • ${slotT(exam(), i.slot)} • ${esc(roomsTxt(i))}</span></div>`).join('')}</div>` : ''; }).join('')}`}
    </div><div class="drawer-f">${r ? '<button class="btn primary" data-act="exAuApply">اعتماد هذا التوزيع</button><button class="btn" data-act="exAuRun">اقتراح آخر</button><button class="btn ghost" data-act="exAuBack">رجوع</button>' : '<button class="btn primary" data-act="exAuRun">اقترح توزيعاً</button>'}</div></aside>`);
}
ACT.exAuScope = el => { PROP.mixMax = +$('exMix').value || 0; PROP.scope = el.dataset.v; drawAuto(); };
ACT.exAuBack = () => { PROP.res = null; drawAuto(); };
ACT.exAuRun = el => { if ($('exMix')) PROP.mixMax = +$('exMix').value || 0; else PROP.seed++; el.disabled = true; el.textContent = 'جارٍ التوزيع…'; setTimeout(() => { const ex = exam(); PROP.res = autoExams({ deptId: PROP.did, scope: PROP.scope, mixMax: PROP.mixMax, seed: PROP.seed }, { depts: S.exDepts, ex, rooms: S.rooms, years: years() }); drawAuto(); }, 30); };
ACT.exAuApply = async el => { const m = new Map(PROP.res.items.filter(i => PROP.res.moved.includes(i.id)).map(i => [i.id, i])); el.disabled = true; try { await saveEx(PROP.did, l => l.map(x => m.has(x.id) ? { ...x, ...(({ date, slot, rooms, mixed }) => ({ date, slot, rooms, mixed }))(m.get(x.id)) } : x), 'تم اعتماد التوزيع'); PROP = null; closeOverlay(); } catch (e) { el.disabled = false; } };

/* ---------- القاعات ---------- */
function viewLoad(ex) {
  const dates = examDates(ex), u = U(); if (!dates.length) return '<div class="card empty">لا توجد أيام امتحانات.</div>';
  if (!dates.includes(u.exDate)) u.exDate = dates[0];
  const all = flatEx(S.exDepts), list = examRooms(ex, S.rooms), loads = ex.slots.map((_, i) => roomLoad(all, u.exDate, i));
  return `<div class="stack"><div class="card" style="padding:14px"><label class="field" style="max-width:280px"><span>اليوم</span><select class="in" data-on="exDateSel">${opts(dates, u.exDate, d => `${dayName(d)} ${ltr(fmtDate(d))}`)}</select></label></div>
    <div class="scroll"><table class="tt" style="min-width:560px"><thead><tr><th style="width:130px">القاعة</th>${ex.slots.map((x, i) => `<th>الفترة ${i + 1}<small dir="ltr">${esc(x.start)}–${esc(x.end)}</small><small>${list.filter(r => !loads[i][r.id]).length} قاعة متاحة من ${list.length}</small></th>`).join('')}</tr></thead><tbody>
    ${roomGroups().map(g => { const rs = g.parts.flatMap(p => p.items).filter(r => list.includes(r)); return rs.length ? `<tr><td colspan="${ex.slots.length + 1}" style="height:auto;background:var(--line-2);font-weight:700">${esc(g.title)}</td></tr>` + rs.map(r => `<tr><td class="day" style="font-size:13px">${esc(r.name)}<div class="tiny muted">${examCap(r, ex)} مقعد امتحاني</div></td>${loads.map(l => { const x = l[r.id], cap = examCap(r, ex), bad = x && (x.used > cap || (x.items.length > 1 && !x.open)); return `<td style="${bad ? 'background:var(--danger-soft)' : ''}">${x ? x.items.map(i => `<button class="ses${i.mixed ? ' joint' : ''}" style="--c:${deptColor(i.deptId)}" data-act="exItem" data-id="${esc(i.id)}" data-dept="${esc(i.deptId)}"><b>${esc(i.subject)}</b><span class="meta">${esc(deptName(i.deptId))} ${esc(shortY(i.year))} • ${i.rooms.find(z => z.id === r.id).seats || '؟'} طالب${i.rooms.find(z => z.id === r.id).proctor ? ' • ' + esc(i.rooms.find(z => z.id === r.id).proctor) : ''}</span></button>`).join('') + `<span class="pill ${bad ? 'danger' : 'brand'}">${x.used}/${cap}</span>` : '<span class="small muted">متاحة</span>'}</td>`; }).join('')}</tr>`).join('') : ''; }).join('')}</tbody></table></div></div>`;
}
ON.exDateSel = el => { U().exDate = el.value; rerender(); };

/* ---------- التنسيق والاعتماد ---------- */
function viewCoord(ex) {
  const chk = issues(ex), c = isCoord(), ok = depts().filter(d => exDept(d.id).status === 'approved').length;
  const probs = flatEx(S.exDepts).flatMap(i => chk[i.id].errors.map(e => ({ i, e }))); 
  return `<div class="stack">
    ${c ? `<div class="card"><div class="card-h"><h2>إدارة الدورة</h2><span class="pill ${ok === depts().length ? 'ok' : ''}">${ok} من ${depts().length} أقسام معتمدة</span></div><div class="row"><button class="btn" data-act="exLock">${ex.status === 'open' ? 'قفل التعديل على الأقسام' : 'فتح التعديل للأقسام'}</button><button class="btn ${ex.published ? '' : 'primary'}" data-act="exPub">${ex.published ? 'إلغاء النشر' : 'نشر للطلاب'}</button><button class="btn danger" data-act="exDrop" style="margin-inline-start:auto">حذف الدورة</button></div><p class="small muted" style="margin-top:8px">عند النشر يرى الطلاب برامج الأقسام <b>المعتمدة فقط</b>.</p></div>` : ''}
    <div class="card"><div class="card-h"><h2>برامج الأقسام</h2></div><div class="scroll"><table class="data"><thead><tr><th>القسم</th><th>الحالة</th><th>الامتحانات</th><th>غير مكتمل</th><th>تضاربات</th><th>آخر تعديل</th><th></th></tr></thead><tbody>
    ${depts().map(d => { const x = exDept(d.id), n = x.items.length, bad = x.items.filter(i => chk[i.id].errors.length).length, inc = incomplete(d.id);
      return `<tr><td><span class="row" style="flex-wrap:nowrap"><span class="dot" style="background:${esc(d.color)}"></span><b>${esc(d.short || d.name)}</b></span></td><td>${n ? pill(x.status) : '<span class="pill">لم يبدأ</span>'}</td><td>${n || '—'}</td><td>${inc ? `<span class="pill warn">${inc}</span>` : n ? '<span class="pill ok">لا يوجد</span>' : '—'}</td><td>${bad ? `<span class="pill danger">${bad}</span>` : n ? '<span class="pill ok">لا يوجد</span>' : '—'}</td><td class="small muted">${x.updatedAt ? esc(fmtTime(x.updatedAt)) + (x.updatedBy ? ' • ' + esc(x.updatedBy) : '') : '—'}</td>
      <td><div class="row end" style="flex-wrap:nowrap"><button class="btn sm" data-act="exSee" data-v="${esc(d.id)}">عرض</button>${c && n ? `${x.status !== 'approved' ? `<button class="btn sm primary" data-act="exOk" data-v="${esc(d.id)}">اعتماد</button>` : ''}${['submitted', 'approved'].includes(x.status) ? `<button class="btn sm danger" data-act="exBack" data-v="${esc(d.id)}">إعادة للقسم</button>` : ''}` : ''}</div></td></tr>`; }).join('')}</tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>تضاربات بين الأقسام</h2><span class="pill ${probs.length ? 'danger' : 'ok'}">${probs.length || 'لا شيء'}</span></div>${probs.length ? `<div class="stack" style="gap:6px">${probs.slice(0, 60).map(({ i, e }) => `<button class="btn" style="justify-content:flex-start;white-space:normal;text-align:right" data-act="exItem" data-id="${esc(i.id)}" data-dept="${esc(i.deptId)}"><b>${esc(deptName(i.deptId))} «${esc(i.subject)}»</b>: ${esc(e)}</button>`).join('')}</div>` : '<p class="muted">لا يوجد حجز مكرر لأي قاعة، ولا امتحانان لسنة واحدة في الوقت نفسه.</p>'}</div></div>`;
}
ACT.exSee = el => { U().exDept = el.dataset.v; U().exYear = ''; U().exTab = 'plan'; rerender(); };
ACT.exOk = async el => { const id = el.dataset.v, n = incomplete(id), st = exDept(id).status; const msg = [st !== 'submitted' ? 'لم يرسل القسم برنامجه للاعتماد بعد.' : '', n ? `${n} امتحان بلا موعد أو قاعة كافية.` : ''].filter(Boolean).join('<br>'); if (!await confirmBox(`اعتماد برنامج ${deptName(id)}`, (msg ? `<b>تنبيه:</b> ${msg}<br>` : '') + 'بعد الاعتماد لا يستطيع القسم التعديل إلا إذا أعدته إليه.', 'اعتماد', false)) return; setStatus(id, 'approved', '', 'تم الاعتماد'); };
ACT.exBack = el => openOverlay(`<div class="modal" role="dialog" aria-modal="true"><h2>إعادة البرنامج إلى ${esc(deptName(el.dataset.v))}</h2><label class="field"><span>المطلوب تعديله (يظهر لرئيس القسم)</span><input class="in" id="exNote" autofocus placeholder="مثال: انقلوا امتحان الرياضيات إلى الفترة الثانية"></label><div class="row end"><button class="btn" data-act="closeOv">إلغاء</button><button class="btn danger" data-act="exBackGo" data-v="${esc(el.dataset.v)}">إعادة</button></div></div>`, { center: true });
ACT.exBackGo = async el => { await setStatus(el.dataset.v, 'returned', $('exNote').value.trim(), 'أُعيد البرنامج إلى القسم'); closeOverlay(); };
ACT.exLock = () => { const e = exam(); run(() => S.backend.saveExam(e.id, { status: e.status === 'open' ? 'locked' : 'open' }), e.status === 'open' ? 'أُقفل التعديل' : 'فُتح التعديل للأقسام'); };
ACT.exPub = async () => { const e = exam(), left = depts().filter(d => exDept(d.id).items.length && exDept(d.id).status !== 'approved'); if (!e.published && left.length && !await confirmBox('نشر للطلاب', `لن تظهر برامج غير معتمدة: ${left.map(d => esc(deptName(d.id))).join('، ')}.`, 'نشر المعتمد', false)) return; run(() => S.backend.saveExam(e.id, { published: !e.published }), e.published ? 'أُلغي النشر' : 'نُشرت البرامج المعتمدة للطلاب'); };
ACT.exDrop = async () => { const e = exam(); if (!await confirmBox('حذف الدورة الامتحانية', `سيُحذف «${esc(e.name)}» مع برامج كل الأقسام فيه نهائياً. صدّر نسخة Excel أولاً.`, 'حذف نهائي')) return; await run(() => S.backend.deleteExam(e.id), 'تم حذف الدورة'); };

/* ---------- إعدادات الدورة ---------- */
let OFF = [];
function exForm(e, isNew) {
  OFF = [...(e.offDates || [])];
  openOverlay(`<aside class="drawer" role="dialog" aria-modal="true"><div class="drawer-h"><h2>${isNew ? 'دورة امتحانية جديدة' : 'إعدادات الدورة'}</h2><button class="x" data-act="closeOv">✕</button></div><div class="drawer-b">
    <label class="field"><span>اسم الدورة</span><input class="in" id="xfName" value="${esc(e.name || '')}" placeholder="مثال: امتحانات الفصل الأول 2026-2027" autofocus></label>
    <label class="field"><span>الفصل الذي تُستورد منه المواد</span><select class="in" id="xfSem">${opts(S.sems, e.semId, s => s.name, s => s.id)}</select></label>
    <div class="grid2"><label class="field"><span>أول يوم</span><input class="in" type="date" id="xfStart" value="${esc(e.start || '')}"></label><label class="field"><span>آخر يوم</span><input class="in" type="date" id="xfEnd" value="${esc(e.end || '')}"></label></div>
    <div class="field"><span>أيام بلا امتحانات كل أسبوع</span><div class="chips" id="xfOff">${ALL_DAYS.map(d => `<button class="chip ${e.offDays.includes(d) ? 'on' : ''}" data-act="sfDay" data-v="${d}">${d}</button>`).join('')}</div></div>
    <div class="field"><span>عطل بتاريخ محدد</span><div class="row"><input class="in" type="date" id="xfOffD" style="width:auto"><button class="btn sm" data-act="xfOffAdd">+ إضافة</button></div><div class="chips" id="xfOffL"></div></div>
    <div class="field"><span>الفترات الامتحانية</span><div id="sfSlots" class="stack" style="gap:6px">${e.slots.map((x, i) => slotRow(x, i)).join('')}</div><div class="row"><button class="btn sm" data-act="sfAddSlot">+ فترة</button><button class="btn sm ghost" data-act="sfDelSlot">حذف آخر فترة</button></div></div>
    <div class="grid2"><label class="field"><span>نسبة المقاعد المستخدمة %</span><input class="in num" type="number" min="10" max="100" id="xfPct" value="${e.seatPct}"><small>50 تعني مقعداً فارغاً بين كل طالبين.</small></label><label class="field"><span>حد القاعة المختلطة</span><input class="in num" type="number" min="0" id="xfMix" value="${e.mixMax}"><small>يُقترح الخلط إذا كان المتقدمون هذا العدد أو أقل.</small></label></div>
    <div class="field"><span>القاعات المستخدمة في الامتحانات</span><div class="chips" id="xfRooms">${S.rooms.map(r => `<button class="chip ${e.roomIds.includes(r.id) ? 'on' : ''}" data-act="sfDay" data-v="${esc(r.id)}">${esc(r.name)}</button>`).join('')}</div></div>
    </div><div class="drawer-f"><button class="btn primary" data-act="xfSave" data-id="${isNew ? '' : esc(e.id)}">${isNew ? 'إنشاء الدورة' : 'حفظ'}</button></div></aside>`);
  drawOff();
}
const drawOff = () => { $('xfOffL').innerHTML = OFF.sort().map(d => `<button class="chip on" data-act="xfOffDel" data-v="${esc(d)}">${dayName(d)} ${ltr(fmtDate(d))} ✕</button>`).join(''); };
ACT.xfOffAdd = () => { const v = $('xfOffD').value; if (v && !OFF.includes(v)) OFF.push(v); drawOff(); };
ACT.xfOffDel = el => { OFF = OFF.filter(d => d !== el.dataset.v); drawOff(); };
ACT.exNew = () => { const sm = S.sems.find(s => s.id === S.semId); exForm({ name: sm ? 'امتحانات ' + sm.name : '', semId: S.semId, offDays: ALL_DAYS.filter(d => sm ? !sm.days.includes(d) : d === 'الجمعة'), slots: [{ start: '09:00', end: '12:00' }, { start: '12:30', end: '14:00' }], seatPct: 50, mixMax: 15, roomIds: S.rooms.filter(r => r.type === 'room').map(r => r.id) }, true); };
ACT.exEdit = () => { const e = exam(); exForm({ offDays: [], mixMax: 15, ...e, roomIds: e.roomIds?.length ? e.roomIds : S.rooms.filter(r => r.type === 'room').map(r => r.id) }, false); };
ACT.xfSave = async el => {
  const on = id => [...document.querySelectorAll(`#${id} .chip.on`)].map(b => b.dataset.v);
  const slots = [...document.querySelectorAll('.sfSlot')].map(r => { const [a, b] = r.querySelectorAll('input'); return { start: a.value, end: b.value }; });
  const e = { name: $('xfName').value.trim(), semId: $('xfSem').value, start: $('xfStart').value, end: $('xfEnd').value, offDays: on('xfOff'), offDates: OFF, slots, seatPct: Math.min(100, Math.max(10, +$('xfPct').value || 50)), mixMax: Math.max(0, +$('xfMix').value || 0), roomIds: on('xfRooms') };
  const bad = !e.name ? 'اكتب اسم الدورة' : !e.start || !e.end ? 'حدّد أول يوم وآخر يوم' : e.start > e.end ? 'آخر يوم قبل أول يوم' : !examDates(e).length ? 'لا يبقى أي يوم امتحان بعد حذف العطل' : slots.some(x => !x.start || !x.end || x.start >= x.end) ? 'في إحدى الفترات وقت النهاية قبل البداية' : slots.some((x, i) => i && x.start < slots[i - 1].end) ? 'توجد فترتان متداخلتان في الوقت' : !e.roomIds.length ? 'اختر قاعة واحدة على الأقل' : '';
  if (bad) { toast(bad, true); return; }
  const id = el.dataset.id;
  if (id) { const ds = examDates(e), lost = flatEx(S.exDepts).filter(i => placed(i) && (!ds.includes(i.date) || i.slot >= slots.length)).length; if (lost && !await confirmBox('امتحانات خارج المواعيد الجديدة', `${lost} امتحان سيصبح في يوم أو فترة غير موجودة، وسيظهر ضمن «بحاجة إلى موعد».`, 'حفظ رغم ذلك')) return; }
  const nid = await run(() => S.backend.saveExam(id || null, id ? e : { ...e, status: 'open', published: false, createdAt: Date.now(), createdBy: myName() }), id ? 'تم حفظ الإعدادات' : 'أُنشئت الدورة، وهي مفتوحة للأقسام الآن');
  S.examId = nid; closeOverlay(); rerender();
};

/* ---------- الجداول والتصدير ---------- */
const cell = (ex, i, withYear, withTime) => ({ a: i.subject + (i.carryOnly ? ' (حملة)' : ''), b: [withTime ? slotT(ex, i.slot) : '', withYear ? shortY(i.year) : '', roomsTxt(i)].filter(Boolean).join(' • '), color: deptColor(i.deptId) });
/** سنة واحدة: الأعمدة هي الفترات. كل السنوات: الأعمدة هي السنوات */
function grids(ex, did, y) {
  return (did ? [did] : deptIds()).map(id => {
    const its = exDept(id).items.filter(i => placed(i) && (!y || i.year === y)).sort(byTime); if (!its.length) return null;
    const ys = years().filter(v => its.some(i => i.year === v)), ds = [...new Set(its.map(i => i.date))];
    return { title: `${ex.name}`, title2: `قسم ${deptFull(id)}${y ? ' - ' + y : ''}`, sub: '', dept: id, head: 'التاريخ', cols: y ? ex.slots.map((s, i) => ({ a: 'الفترة ' + (i + 1), b: `${s.start}–${s.end}` })) : ys.map(v => ({ a: v, b: '' })), rows: ds.map(d => ({ d: dayName(d), d2: fmtDate(d), any: true, cells: y ? ex.slots.map((_, k) => its.filter(i => i.date === d && i.slot === k).map(i => cell(ex, i))) : ys.map(v => its.filter(i => i.date === d && i.year === v).map(i => cell(ex, i, false, true))) })) };
  }).filter(Boolean);
}
const roomRows = (ex, did) => flatEx(S.exDepts).filter(i => placed(i) && (!did || i.deptId === did)).sort(byTime).flatMap(i => (i.rooms.length ? i.rooms : [{ id: '', seats: 0, proctor: '' }]).map(r => ({ i, r }))).sort((a, b) => byTime(a.i, b.i) || roomName(a.r.id).localeCompare(roomName(b.r.id), 'ar', { numeric: true }));
function viewOut(ex) {
  const u = U(), did = curEx(), y = years().includes(u.exYear) ? u.exYear : '', mode = u.exOut || 'prog', g = grids(ex, did, y), rows = roomRows(ex, did);
  const drafts = (did ? [did] : deptIds()).filter(id => exDept(id).items.length && exDept(id).status !== 'approved');
  return `<div class="stack"><div class="card" style="padding:14px"><div class="row" style="gap:14px;align-items:flex-end">
    <div class="field"><span>الجدول</span><div class="seg"><button class="${mode === 'prog' ? 'on' : ''}" data-act="exOut" data-v="prog">برنامج الامتحانات</button><button class="${mode === 'rooms' ? 'on' : ''}" data-act="exOut" data-v="rooms">القاعات والمراقبون</button></div></div>
    <label class="field"><span>القسم</span><select class="in" data-on="exDeptSel"><option value="">كل الأقسام</option>${opts(depts(), did, x => x.name, x => x.id)}</select></label>
    ${mode === 'prog' ? `<label class="field"><span>السنة</span><select class="in" data-on="exYearSel"><option value="">كل السنوات</option>${opts(years(), y)}</select></label>` : ''}
    <div class="row" style="margin-inline-start:auto">${ex.published && did && exDept(did).status === 'approved' ? '<button class="btn primary" data-act="exLink">نسخ رابط الطلاب</button>' : ''}${mode === 'prog' ? '<button class="btn" data-act="exPng">صورة PNG</button>' : ''}<button class="btn" data-act="exPrint">ملف للطباعة</button><button class="btn" data-act="exXlsx">Excel كامل</button></div></div></div>
    ${drafts.length ? `<div class="alert warn">غير معتمد بعد: ${drafts.map(id => esc(deptName(id))).join('، ')}. لا توزّع هذه الجداول قبل الاعتماد.</div>` : ''}
    ${mode === 'prog' ? g.map(t => gridHTML(t)).join('') || '<div class="card empty">لا توجد امتحانات لها موعد.</div>' : rows.length ? `<div class="card"><div class="scroll">${roomsTable(ex, rows)}</div></div>` : '<div class="card empty">لا توجد امتحانات لها موعد.</div>'}</div>`;
}
const gridHTML = t => `<section class="card flat" style="padding:0;overflow:hidden"><div style="background:var(--bar);padding:12px 16px" class="row between"><h3 style="color:#fff">${esc(t.title2)}</h3><span class="tiny" style="color:var(--bar-ink)">${esc(t.title)}</span></div><div class="scroll"><table class="tt" style="min-width:${120 + t.cols.length * 150}px"><thead><tr><th>${t.head}</th>${t.cols.map(c => `<th>${esc(c.a)}${c.b ? `<small dir="ltr">${esc(c.b)}</small>` : ''}</th>`).join('')}</tr></thead><tbody>${t.rows.map(r => `<tr><td class="day">${r.d}<div class="tiny muted" dir="ltr">${r.d2}</div></td>${r.cells.map(c => `<td>${c.map(i => `<div class="ses" style="--c:${esc(i.color)}"><b>${esc(i.a)}</b><span class="meta">${esc(i.b)}</span></div>`).join('')}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`;
const roomsTable = (ex, rows) => `<table class="data"><thead><tr><th>التاريخ</th><th>الوقت</th><th>القاعة</th><th>المادة</th><th>القسم والسنة</th><th>العدد</th><th>المراقبون</th></tr></thead><tbody>${rows.map(({ i, r }) => `<tr><td class="nowrap">${dayName(i.date)} ${ltr(fmtDate(i.date))}</td><td class="nowrap">${slotT(ex, i.slot)}</td><td><b>${r.id ? esc(roomName(r.id)) : '—'}</b>${i.mixed ? ' <span class="pill joint">مختلطة</span>' : ''}</td><td>${esc(i.subject)}${i.carryOnly ? ' (حملة)' : ''}</td><td>${esc(deptName(i.deptId))} - ${esc(shortY(i.year))}</td><td>${r.seats || '—'}</td><td>${esc(r.proctor || '')}</td></tr>`).join('')}</tbody></table>`;
ACT.exOut = el => { U().exOut = el.dataset.v; rerender(); };
const fname = () => { const u = U(), did = curEx(); return `امتحانات_${did ? deptName(did) : 'كل_الأقسام'}${u.exOut === 'rooms' ? '_القاعات' : u.exYear ? '_' + u.exYear : ''}`.replace(/\s+/g, '_'); };
const curGrids = () => grids(exam(), curEx(), years().includes(U().exYear) ? U().exYear : '');
ACT.exPng = () => { const g = curGrids(); if (!g.length) { toast('لا توجد امتحانات لعرضها', true); return; } drawGrids(g.map(t => ({ ...t, title: t.title2, corner: t.title })), fname()); };
ACT.exPrint = () => {
  const ex = exam(); let body;
  if (U().exOut === 'rooms') { const r = roomRows(ex, curEx()); if (!r.length) { toast('لا توجد امتحانات لعرضها', true); return; } body = `<div class="sheet"><h1>توزيع القاعات والمراقبين${curEx() ? ' - قسم ' + esc(deptFull(curEx())) : ''}</h1><div class="sub">${esc(ex.name)}</div>${roomsTable(ex, r)}</div>`; }
  else { const g = curGrids(); if (!g.length) { toast('لا توجد امتحانات لعرضها', true); return; } body = g.map(t => `<div class="sheet"><h1>${esc(t.title2)}</h1><div class="sub">${esc(t.title)}</div><table><thead><tr><th style="width:90px">${t.head}</th>${t.cols.map(c => `<th>${esc(c.a)}${c.b ? `<small dir="ltr">${esc(c.b)}</small>` : ''}</th>`).join('')}</tr></thead><tbody>${t.rows.map(r => `<tr><th>${r.d}<small dir="ltr" style="display:block;font-weight:400">${r.d2}</small></th>${r.cells.map(c => `<td>${c.map(i => `<div class="it" style="border-right-color:${esc(i.color)}"><b>${esc(i.a)}</b><span>${esc(i.b)}</span></div>`).join('')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`).join(''); }
  printDoc(ex.name, body, fname());
};
ACT.exXlsx = () => {
  if (!xlsxReady()) return; const ex = exam(), wb = newBook(), add = (aoa, w, n) => XLSX.utils.book_append_sheet(wb, sheet(aoa, w), n), did = curEx(), plainT = s => s.replace(/[\u2066-\u2069]/g, '');
  const all = flatEx(S.exDepts).filter(i => !did || i.deptId === did).sort(byTime); if (!all.length) { toast('لا توجد امتحانات لعرضها', true); return; }
  add([['التاريخ', 'اليوم', 'الوقت', 'القسم', 'السنة', 'المادة', 'المتقدمون', 'منهم حملة', 'القاعات', 'مختلطة', 'ملاحظة', 'حالة البرنامج'], ...all.map(i => [fmtDate(i.date), i.date ? dayName(i.date) : '', placed(i) ? plainT(slotT(ex, i.slot)) : 'بلا موعد', deptName(i.deptId), i.year, i.subject, need(i) || '', i.carry || '', i.rooms.length ? roomsTxt(i) : '', i.mixed ? 'نعم' : '', i.note || '', EXS[exDept(i.deptId).status]?.[0] || ''])], [12, 10, 13, 14, 14, 30, 10, 10, 34, 8, 24, 16], 'كل الامتحانات');
  add([['التاريخ', 'اليوم', 'الوقت', 'القاعة', 'المادة', 'القسم', 'السنة', 'العدد', 'المراقبون'], ...roomRows(ex, did).map(({ i, r }) => [fmtDate(i.date), dayName(i.date), plainT(slotT(ex, i.slot)), r.id ? roomName(r.id) : '', i.subject, deptName(i.deptId), i.year, r.seats || '', r.proctor || ''])], [12, 10, 13, 22, 30, 14, 14, 8, 34], 'القاعات والمراقبون');
  const used = new Set(['كل الامتحانات', 'القاعات والمراقبون']);
  for (const t of grids(ex, did, '')) { let n = deptName(t.dept).replace(/[\\/?*[\]:]/g, ' ').slice(0, 28) || t.dept, k = 2; const b = n; while (used.has(n)) n = b + ' ' + k++; used.add(n); add([[t.title2 + ' - ' + t.title], [], ['التاريخ', ...t.cols.map(c => c.a)], ...t.rows.map(r => [r.d + ' ' + r.d2, ...r.cells.map(c => c.map(i => plainT(i.a + ' — ' + i.b)).join('\n'))])], [22, ...t.cols.map(() => 40)], n); }
  saveFile(fname() + '.xlsx', new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array' })));
};
ACT.exLink = () => { const yi = years().indexOf(U().exYear); copyText(location.href.split('#')[0] + '#exams-public/' + curEx() + (yi >= 0 ? '/' + (yi + 1) : ''), 'نُسخ الرابط، أرسله للطلاب'); };

/* =================== العرض العام للطلاب =================== */
export function publicExams() {
  const ex = exam(), u = U(); if (!S.exReady) return '<div class="loader">جارٍ التحميل…</div>';
  if (!ex) return '<div class="card empty">لا يوجد برنامج امتحانات منشور حالياً.</div>';
  ensureExDepts(true); if (!S.exDReady) return '<div class="loader">جارٍ التحميل…</div>';
  const w = S.publicExWant; if (w) { u.exDept = w.dept; u.exYear = years()[w.year - 1] || ''; S.publicExWant = null; }
  const has = depts().filter(d => exDept(d.id).items.some(placed)); if (!has.length) return `<div class="page-head"><h1>${esc(ex.name)}</h1></div><div class="card empty">لم يُعتمد أي برنامج بعد.</div>`;
  if (!has.some(d => d.id === u.exDept)) u.exDept = has[0].id;
  const ys = years().filter(y => exDept(u.exDept).items.some(i => placed(i) && i.year === y)); if (!ys.includes(u.exYear)) u.exYear = '';
  const its = exDept(u.exDept).items.filter(i => placed(i) && (!u.exYear || i.year === u.exYear)).sort(byTime);
  const ds = [...new Set(its.map(i => i.date))], td = localDay(), tm = localDay(new Date(Date.now() + 864e5)), old = ds.filter(d => d < td);
  const day = d => `<div class="card" style="padding:14px"><h3>${dayName(d)} ${ltr(fmtDate(d))}${d === td ? ' <span class="pill brand">اليوم</span>' : d === tm ? ' <span class="pill warn">غداً</span>' : ''}</h3><div class="stack" style="gap:8px;margin-top:8px">${its.filter(i => i.date === d).map(i => `<div class="ses" style="--c:${deptColor(i.deptId)};cursor:default;margin:0"><b style="font-size:15px">${esc(i.subject)}${i.carryOnly ? ' (حملة)' : ''}</b><span class="meta" style="font-size:13px"><span>${slotT(ex, i.slot)}</span>${u.exYear ? '' : `<span>${esc(i.year)}</span>`}<span>${esc(roomsTxt(i, false))}</span>${i.note ? `<span>${esc(i.note)}</span>` : ''}</span></div>`).join('')}</div></div>`;
  return `<div class="page-head"><div><h1>${esc(ex.name)}</h1><p>قسم ${esc(deptFull(u.exDept))}${u.exYear ? ' - ' + esc(u.exYear) : ''}</p></div>${S.exams.length > 1 ? `<select class="in" style="width:auto" data-on="exPick">${opts(S.exams, ex.id, e => e.name, e => e.id)}</select>` : ''}</div>
    <div class="card" style="padding:14px;margin-bottom:14px"><div class="grid2"><label class="field"><span>القسم</span><select class="in" data-on="exDeptSel">${opts(has, u.exDept, d => d.name, d => d.id)}</select></label><label class="field"><span>السنة</span><select class="in" data-on="exYearSel"><option value="">كل السنوات</option>${opts(ys, u.exYear)}</select></label></div></div>
    ${old.length ? `<details class="card" style="padding:14px;margin-bottom:12px"><summary>الامتحانات المنتهية (${its.filter(i => i.date < td).length})</summary><div class="stack" style="margin-top:12px">${old.map(day).join('')}</div></details>` : ''}
    <div class="stack">${ds.filter(d => d >= td).map(day).join('') || '<div class="card empty">انتهت امتحانات هذه السنة.</div>'}</div>`;
}
