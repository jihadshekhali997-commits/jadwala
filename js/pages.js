// صفحات العمل: لوحة المتابعة، برنامج القسم، الدفعات، إشغال القاعات، الجداول
import { S, ACT, ON, $, esc, sem, isAdmin, seesAll, depts, years, deptName, deptFull, ltr, deptColor, roomById, roomName, roomGroups, buildingName, slotLabel, slotTime, canEditDept, STATUS, toast, openOverlay, closeOverlay, confirmBox, run, opts, fmtTime, copyText, myName } from './core.js';
import { checkSession, allConflicts, flatten, suggestRooms, splitCohort, suggestGroupCount, groupLabel, sessionSize, cohortOf, autoArrange, uid, covers, orphans } from './logic.js';
import { nowSlot } from './theme.js';
import { DRAG } from './drag.js';
import { examsNow } from './exams.js';
import { saveMe } from './student.js';
import { buildTables, tableHTML, exportPng, exportPrint, exportTablesXlsx } from './print.js';

export const rerender = () => window.__render();
const deptIds = () => depts().map(d => d.id);
const curDept = () => { if (!seesAll()) return S.profile?.dept; if (!S.ui.deptId || !deptIds().includes(S.ui.deptId)) S.ui.deptId = deptIds()[0]; return S.ui.deptId; };
const deptData = id => S.depts[id] || { sessions: [], cohorts: {} };
const semBanner = deptId => {
  const sm = sem(); if (!sm) return '';
  if (canEditDept(deptId)) return sm.status === 'open' ? '' : `<div class="alert info">الفصل في حالة "${STATUS[sm.status]?.[0]}". أنت مدير، فتستطيع التعديل.</div>`;
  if (seesAll()) return '<div class="alert info">حسابك يعرض البرامج الأسبوعية دون تعديلها.</div>';
  return `<div class="alert warn">${sm.status === 'locked' ? 'الفصل مقفل للتعديل. تواصل مع المدير إذا احتجت تغييراً.' : 'لم يفتح المدير هذا الفصل لتعديل الأقسام بعد.'}</div>`;
};
const deptSelect = (on = 'pickDept') => seesAll() ? `<label class="field"><span>القسم</span><select class="in" data-on="${on}">${opts(depts(), curDept(), d => d.name, d => d.id)}</select></label>` : '';

/* =================== القاعات الآن =================== */
function nowPanel(sm, all) {
  if (!S.rooms.length) return '';
  const e = examsNow(); if (e?.loading) return '<section class="now"><p>جارٍ تحميل قاعات الامتحانات…</p></section>';
  const n = e || nowSlot(sm); if (!n) return '';
  // المصدر: الامتحانات إن كانت الدورة جارية، وإلا البرنامج الأسبوعي
  const here = e ? e.items : all.filter(s => s.day === n.day && covers(s).includes(n.slot)), at = id => here.filter(s => e ? s.rooms.some(r => r.id === id) : s.room === id);
  const used = S.rooms.filter(r => at(r.id).length).length, ds = depts().filter(d => here.some(s => s.deptId === d.id && (e ? s.rooms.length : s.room)));
  const what = e ? 'قاعات الامتحانات' : 'القاعات', when = e ? e.when : slotLabel(n.slot);
  const go = e ? `data-act="nowExam" data-ex="${esc(e.examId)}" data-date="${esc(e.date)}"` : `data-act="nowRoom" data-day="${esc(n.day)}" data-slot="${n.slot}"`;
  const short = r => r.name.replace(/^قاعة\s*/, '').replace(/^مخبر\s*/, '');
  return `<section class="now" aria-label="القاعات الآن"><div class="now-h"><h2>${n.live ? '<span class="now-live"></span>' + what + ' الآن' : what + ' في الفترة القادمة'}</h2><p>${n.today ? 'اليوم' : esc(n.day)}، ${when}، <b style="color:#fff">${used}</b> مشغولة و<b style="color:#fff">${S.rooms.length - used}</b> متاحة</p></div>
    <div class="now-b">${roomGroups().flatMap(g => g.parts.map(p => `<div class="now-g"><span>${esc(g.title)}، ${esc(p.title)}</span><div class="now-r">${p.items.map(r => { const it = at(r.id); const t = it.length ? it.map(s => `${s.subject} (${deptName(s.deptId)} ${s.year})`).join('، ') : 'متاحة'; return `<button class="now-c${it.length ? ' on' : ''}" ${it.length ? `style="--c:${esc(deptColor(it[0].deptId))}"` : ''} ${go} title="${esc(r.name + ': ' + t)}" aria-label="${esc(r.name + ': ' + t)}">${esc(short(r))}</button>`; }).join('')}</div></div>`)).join('')}</div>
    ${ds.length ? `<div class="now-k">${ds.map(d => `<span><i style="--c:${esc(d.color)}"></i>${esc(d.short || d.name)}</span>`).join('')}</div>` : ''}</section>`;
}
ACT.nowExam = el => { S.examId = el.dataset.ex; S.ui.exTab = 'rooms'; S.ui.exDate = el.dataset.date; location.hash = '#exams'; };
ACT.nowRoom = el => { S.ui.day = el.dataset.day; S.ui.slot = +el.dataset.slot; S.ui.roomView = 'map'; location.hash = '#rooms'; };

/* =================== لوحة المتابعة =================== */
export function viewDash() {
  const sm = sem(); if (!sm) return noSem();
  const C = allConflicts(S.depts, S.rooms), all = flatten(S.depts);
  const mine = seesAll() ? null : S.profile.dept;
  const scope = mine ? all.filter(s => s.deptId === mine) : all;
  const ids = new Set(scope.map(s => s.id));
  const cnt = arr => arr.filter(([a, b]) => ids.has(a.id) || ids.has(b.id)).length;
  const noRoom = scope.filter(s => !s.room).length;
  const capIssues = scope.filter(s => { const r = roomById(s.room); const n = sessionSize(S.depts[s.deptId], s); return r && r.capacity && n > r.capacity; });
  const lost = orphans(S.depts, { sem: sm, years: years(), rooms: S.rooms }).filter(x => ids.has(x.s.id));
  const noTeacher = scope.filter(s => !(s.teacher || '').trim()).length;
  const problems = [
    ...lost.map(({ s, why }) => ({ t: 'danger', s, msg: `«${s.subject}» (${deptName(s.deptId)}) لا تظهر في الجدول: ${why}` })),
    ...C.room.filter(([a, b]) => ids.has(a.id) || ids.has(b.id)).map(([a, b]) => ({ t: 'danger', s: ids.has(a.id) ? a : b, msg: `تضارب في ${roomName(a.room)}: ${deptName(a.deptId)} «${a.subject}» و${deptName(b.deptId)} «${b.subject}»` })),
    ...C.student.filter(([a]) => ids.has(a.id)).map(([a, b]) => ({ t: 'danger', s: a, msg: `تضارب طلاب ${deptName(a.deptId)} ${a.year}: «${a.subject}» و«${b.subject}»` })),
    ...C.teacher.filter(([a, b]) => ids.has(a.id) || ids.has(b.id)).map(([a, b]) => ({ t: 'warn', s: ids.has(a.id) ? a : b, msg: `المدرّس ${a.teacher} في محاضرتين: «${a.subject}» (${deptName(a.deptId)}) و«${b.subject}» (${deptName(b.deptId)})` })),
    ...capIssues.map(s => ({ t: 'warn', s, msg: `«${s.subject}» (${deptName(s.deptId)}): الطلاب أكثر من سعة ${roomName(s.room)}` }))
  ];
  const stat = (n, l, cls = '') => `<div class="stat ${n && cls ? cls : (cls === 'ok' ? 'ok' : '')}"><b>${n}</b><span>${l}</span></div>`;
  return `<div class="page-head"><div><h1>${mine ? 'قسم ' + esc(deptFull(mine)) : 'لوحة المتابعة'}</h1><p>${esc(sm.name)} • <span class="${STATUS[sm.status]?.[1]}">${STATUS[sm.status]?.[0]}</span>${sm.published ? ' <span class="pill brand">منشور للطلاب</span>' : ''}</p></div>
    <a class="btn primary" href="#program">فتح برنامج ${mine ? 'القسم' : 'الأقسام'}</a></div>
    <div class="stack lg">
    ${nowPanel(sm, all)}
    <div class="stats">${stat(scope.length, 'محاضرة مُدخلة')}${stat(cnt(C.room), 'تضارب قاعات', 'danger')}${stat(cnt(C.student), 'تضارب طلاب', 'danger')}${stat(cnt(C.teacher), 'تنبيه مدرّسين', 'warn')}${stat(noRoom, 'محاضرة بلا قاعة', 'warn')}${stat(capIssues.length, 'محاضرة تتجاوز سعة القاعة', 'warn')}</div>
    ${noTeacher ? `<div class="alert info">${noTeacher === scope.length ? 'لم يُدخل اسم أي مدرّس بعد' : `${noTeacher} محاضرة بلا اسم مدرّس`}، ولذلك لا يستطيع النظام كشف تعارض مواعيد المدرّسين فيها.</div>` : ''}
    ${mine ? '' : `<div class="card"><div class="card-h"><h2>تقدّم الأقسام</h2><span class="small muted">آخر تعديل لكل قسم</span></div><div class="scroll"><table class="data"><thead><tr><th>القسم</th><th>المحاضرات</th><th>السنوات</th><th>تضاربات</th><th>آخر تعديل</th></tr></thead><tbody>
      ${depts().map(dp => { const d = S.depts[dp.id]; const ss = d?.sessions || []; const own = new Set(ss.map(s => s.id)); const k = C.room.filter(([a, b]) => own.has(a.id) || own.has(b.id)).length + C.student.filter(([a]) => own.has(a.id)).length;
        return `<tr><td><span class="row"><span class="dot" style="background:${dp.color}"></span><b>${esc(dp.name)}</b></span></td><td class="n">${ss.length || '<span class="pill">لم يبدأ</span>'}</td><td class="small">${years().filter(y => ss.some(s => s.year === y)).map(y => y.replace('السنة ', '')).join('، ') || '—'}</td><td>${k ? `<span class="pill danger">${k}</span>` : (ss.length ? '<span class="pill ok">لا يوجد</span>' : '—')}</td><td class="small muted">${d?.updatedAt ? esc(fmtTime(d.updatedAt)) + (d.updatedBy ? ' • ' + esc(d.updatedBy) : '') : '—'}</td></tr>`; }).join('')}
      </tbody></table></div></div>`}
    <div class="card"><div class="card-h"><h2>مشكلات تحتاج متابعة</h2><span class="pill ${problems.length ? 'warn' : 'ok'}">${problems.length || 'لا شيء'}</span></div>
      ${problems.length ? `<div class="stack" style="gap:6px">${problems.slice(0, 60).map(p => `<button class="btn" style="justify-content:flex-start;white-space:normal;text-align:right" data-act="editSes" data-id="${p.s.id}" data-dept="${p.s.deptId}"><span class="pill ${p.t}">${p.t === 'danger' ? 'تضارب' : 'تنبيه'}</span> ${esc(p.msg)} <span class="muted small">• ${p.s.day}، ${slotLabel(p.s.slot, false)}</span></button>`).join('')}</div>` : '<p class="muted">البرنامج خالٍ من التضاربات والتنبيهات.</p>'}
    </div></div>`;
}
const noSem = () => `<div class="card empty"><h2>لا يوجد فصل دراسي بعد</h2><p>${isAdmin() ? 'ابدأ بإنشاء فصل جديد من صفحة <a href="#sems">الفصول الدراسية</a>.' : 'لم يبدأ المدير أي فصل دراسي بعد.'}</p></div>`;

/* =================== برنامج القسم =================== */
export function viewProgram() {
  const sm = sem(); if (!sm) return noSem();
  const did = curDept(); const d = deptData(did);
  const ys = years();
  if (!S.ui.year || !ys.includes(S.ui.year)) S.ui.year = ys.find(y => (d.sessions || []).some(s => s.year === y)) || ys[0];
  const y = S.ui.year, coh = cohortOf(d, y), gNames = coh.groups.map(g => g.name);
  if (S.ui.group && !gNames.includes(S.ui.group)) S.ui.group = '';
  const C = allConflicts(S.depts, S.rooms);
  const ss = (d.sessions || []).filter(s => s.year === y && (!S.ui.group || !s.groups?.length || s.groups.includes(S.ui.group))).map(s => ({ ...s, deptId: did }));
  const editable = canEditDept(did);
  const cls = s => C.ids.room.has(s.id) || C.ids.student.has(s.id) ? ' err' : (C.ids.teacher.has(s.id) || !s.room ? ' warn' : '');
  const days = sm.days;
  const grid = `<div class="scroll"><table class="tt"><thead><tr><th>اليوم</th>${sm.slots.map((x, i) => `<th>الفترة ${i + 1}<small dir="ltr">${esc(x.start)}–${esc(x.end)}</small></th>`).join('')}</tr></thead><tbody>
    ${days.map(day => `<tr><td class="day">${day}</td>${sm.slots.map((_, i) => {
      const starts = ss.filter(s => s.day === day && s.slot === i), conts = ss.filter(s => s.day === day && s.slot < i && s.slot + (s.len || 1) > i);
      return `<td class="${editable ? 'add' : ''}" ${editable ? `data-act="newSes" data-drop="ses" data-day="${day}" data-slot="${i}"` : ''}>${starts.map(s => `<button ${editable ? 'data-drag="ses"' : ''} class="ses${cls(s)}${s.joint ? ' joint' : ''}" style="--c:${deptColor(did)}" data-act="editSes" data-id="${s.id}" data-dept="${did}"><b>${esc(s.subject)}${s.kind === 'lab' ? ' <span class="tag">عملي</span>' : ''}</b><span class="meta"><span>${esc(groupLabel(s))}</span><span>${esc(roomName(s.room))}</span>${s.teacher ? `<span>${esc(s.teacher)}</span>` : ''}${(s.len || 1) > 1 ? `<span>${s.len} فترات</span>` : ''}${s.joint ? '<span>مشتركة</span>' : ''}</span></button>`).join('')}${conts.map(s => `<button class="ses" style="--c:${deptColor(did)};opacity:.5" data-act="editSes" data-id="${s.id}" data-dept="${did}"><span class="meta">↤ تابع: ${esc(s.subject)}</span></button>`).join('')}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table></div>`;
  const list = `<div class="scroll"><table class="data"><thead><tr><th>اليوم</th><th>الوقت</th><th>المادة</th><th>الفئات</th><th>المدرّس</th><th>القاعة</th><th>الطلاب</th><th>الحالة</th></tr></thead><tbody>
    ${[...ss].sort((a, b) => days.indexOf(a.day) - days.indexOf(b.day) || a.slot - b.slot).map(s => { const r = roomById(s.room), n = sessionSize(d, s);
      return `<tr style="cursor:pointer" data-act="editSes" data-id="${s.id}" data-dept="${did}"><td>${s.day}</td><td class="nowrap small">${slotTime(s.slot)}${(s.len || 1) > 1 ? ` (+${s.len - 1})` : ''}</td><td><b>${esc(s.subject)}</b>${s.kind === 'lab' ? ' <span class="pill">عملي</span>' : ''}</td><td class="small">${esc(groupLabel(s))}</td><td class="small">${esc(s.teacher || '—')}</td><td class="small">${esc(roomName(s.room))}</td><td class="n small">${n || '—'}${r?.capacity && n > r.capacity ? ' <span class="pill warn">أكبر من السعة</span>' : ''}</td><td>${C.ids.room.has(s.id) ? '<span class="pill danger">تضارب قاعة</span>' : C.ids.student.has(s.id) ? '<span class="pill danger">تضارب طلاب</span>' : C.ids.teacher.has(s.id) ? '<span class="pill warn">المدرّس مشغول</span>' : !s.room ? '<span class="pill warn">بلا قاعة</span>' : '<span class="pill ok">سليمة</span>'}</td></tr>`; }).join('') || '<tr><td colspan="8" class="empty">لا توجد محاضرات لهذه السنة بعد.</td></tr>'}
    </tbody></table></div>`;
  return `<div class="page-head"><div><h1>برنامج قسم ${esc(deptFull(did))}</h1><p>${esc(sm.name)} • ${(d.sessions || []).length} محاضرة${d.updatedAt ? ' • آخر تعديل ' + esc(fmtTime(d.updatedAt)) : ''}</p></div>
    <div class="row">${editable ? `<button class="btn primary" data-act="newSes">+ محاضرة جديدة</button><button class="btn" data-act="openAuto">ترتيب تلقائي</button>` : ''}<a class="btn" href="#tables">طباعة وتصدير</a></div></div>
    <div class="stack">
    ${semBanner(did)}
    <div class="card" style="padding:14px"><div class="row" style="align-items:flex-end;gap:14px">
      ${deptSelect()}
      <div class="field"><span>السنة</span><div class="seg">${ys.map(x => `<button class="${x === y ? 'on' : ''}" data-act="pickYear" data-v="${esc(x)}">${esc(x.replace('السنة ', ''))}<span class="muted tiny"> ${(d.sessions || []).filter(s => s.year === x).length || ''}</span></button>`).join('')}</div></div>
      <div class="field"><span>الفئة</span><div class="seg"><button class="${!S.ui.group ? 'on' : ''}" data-act="pickGroup" data-v="">الكل</button>${gNames.map(g => `<button class="${S.ui.group === g ? 'on' : ''}" data-act="pickGroup" data-v="${esc(g)}">${esc(g)}</button>`).join('')}</div></div>
      <div class="field" style="margin-inline-start:auto"><span>العرض</span><div class="seg"><button class="${S.ui.progView === 'grid' ? 'on' : ''}" data-act="progView" data-v="grid">شبكة</button><button class="${S.ui.progView === 'list' ? 'on' : ''}" data-act="progView" data-v="list">قائمة</button></div></div>
    </div>
    <p class="small muted" style="margin-top:10px">${coh.students ? `الدفعة: ${coh.students} طالباً` : 'لم يُحدَّد عدد طلاب الدفعة بعد'}${gNames.length ? ' • الفئات: ' + coh.groups.map(g => esc(g.name) + (g.size ? ` (${g.size})` : '')).join('، ') : ''} • <a href="#cohorts">تعديل الدفعة والفئات</a></p></div>
    ${S.ui.progView === 'list' ? list : grid}
    <p class="small muted">${editable ? 'انقر أي خانة فارغة لإضافة محاضرة، أو انقر محاضرة لتعديلها، أو اسحبها إلى موعد آخر (على الهاتف: اضغط مطوّلاً ثم اسحب).' : ''} الإطار الأحمر: تضارب يمنع الحفظ • المتقطّع: تنبيه (مدرّس مشغول أو بلا قاعة).</p>
    </div>`;
}
ON.pickDept = el => { S.ui.deptId = el.value; S.ui.group = ''; rerender(); };
ACT.pickYear = el => { S.ui.year = el.dataset.v; S.ui.group = ''; rerender(); };
ACT.pickGroup = el => { S.ui.group = el.dataset.v; rerender(); };
ACT.progView = el => { S.ui.progView = el.dataset.v; rerender(); };

/* ---------- محرر المحاضرة ---------- */
let ED = null; // {deptId, s (مسودة), isNew}
ACT.newSes = el => {
  const did = curDept(); if (!canEditDept(did)) return;
  const sm = sem();
  ED = { deptId: did, isNew: true, s: { id: uid(), year: S.ui.year || years()[0], groups: S.ui.group ? [S.ui.group] : [], subject: '', teacher: '', kind: 'theory', day: el?.dataset?.day || sm.days[1] || sm.days[0], slot: +(el?.dataset?.slot ?? 0), len: 1, room: el?.dataset?.room || '', joint: false, note: '' } };
  if (el?.dataset?.room) { const r = roomById(el.dataset.room); if (r?.type === 'lab') ED.s.kind = 'lab'; }
  drawEditor();
};
ACT.editSes = el => {
  const did = el.dataset.dept, s = (S.depts[did]?.sessions || []).find(x => x.id === el.dataset.id);
  if (!s) return;
  ED = { deptId: did, isNew: false, s: JSON.parse(JSON.stringify(s)), readonly: !canEditDept(did) };
  drawEditor();
};
function teacherList() { return [...new Set(flatten(S.depts).map(s => (s.teacher || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar')); }
function drawEditor() {
  const sm = sem(), s = ED.s, d = deptData(ED.deptId), coh = cohortOf(d, s.year), ro = ED.readonly;
  const subjects = [...new Set((d.sessions || []).map(x => x.subject))].sort((a, b) => a.localeCompare(b, 'ar'));
  openOverlay(`<aside class="drawer" role="dialog" aria-modal="true" aria-label="محرر المحاضرة">
    <div class="drawer-h"><div><h2>${ro ? 'تفاصيل المحاضرة' : ED.isNew ? 'محاضرة جديدة' : 'تعديل المحاضرة'}</h2>${ED.isNew && isAdmin() ? `<label class="row small" style="margin-top:4px">القسم <select class="in" style="width:auto;min-height:34px;padding:2px 10px" data-on="edDept">${opts(depts(), ED.deptId, x => x.name, x => x.id)}</select></label>` : `<p class="small muted">قسم ${esc(deptFull(ED.deptId))}</p>`}</div><button class="x" data-act="closeOv" aria-label="إغلاق">✕</button></div>
    <div class="drawer-b" id="edBody">
      <div class="grid2">
        <label class="field"><span>السنة</span><select class="in" data-on="ed" data-k="year" ${ro ? 'disabled' : ''}>${opts(years(), s.year)}</select></label>
        <div class="field"><span>النوع</span><div class="seg"><button class="${s.kind !== 'lab' ? 'on' : ''}" data-act="edKind" data-v="theory" ${ro ? 'disabled' : ''}>نظري</button><button class="${s.kind === 'lab' ? 'on' : ''}" data-act="edKind" data-v="lab" ${ro ? 'disabled' : ''}>عملي</button></div></div>
      </div>
      <div class="field"><span>الفئات</span><div class="chips"><button class="chip ${!s.groups.length ? 'on' : ''}" data-act="edGroup" data-v="" ${ro ? 'disabled' : ''}>كامل الدفعة</button>${coh.groups.map(g => `<button class="chip ${s.groups.includes(g.name) ? 'on' : ''}" data-act="edGroup" data-v="${esc(g.name)}" ${ro ? 'disabled' : ''}>${esc(g.name)}${g.size ? ` <span class="tiny">(${g.size})</span>` : ''}</button>`).join('')}</div>
        ${coh.groups.length ? '' : '<small>لا توجد فئات لهذه السنة. يمكنك تقسيم الدفعة من صفحة "الدفعات والفئات".</small>'}</div>
      <label class="field"><span>المادة</span><input class="in" data-on="ed" data-k="subject" value="${esc(s.subject)}" list="dlSubj" placeholder="مثال: الدارات الإلكترونية" ${ro ? 'disabled' : ''} autofocus><datalist id="dlSubj">${subjects.map(x => `<option value="${esc(x)}">`).join('')}</datalist></label>
      <label class="field"><span>مدرّس المادة</span><input class="in" data-on="ed" data-k="teacher" value="${esc(s.teacher)}" list="dlTeach" placeholder="مثال: د. سامر الأحمد" ${ro ? 'disabled' : ''}><datalist id="dlTeach">${teacherList().map(x => `<option value="${esc(x)}">`).join('')}</datalist><small>يُستخدم للتنبيه إذا كان المدرّس مشغولاً في الوقت نفسه بأي قسم.</small></label>
      <div class="grid3">
        <label class="field"><span>اليوم</span><select class="in" data-on="ed" data-k="day" ${ro ? 'disabled' : ''}>${opts(sm.days, s.day)}</select></label>
        <label class="field"><span>البداية</span><select class="in" data-on="ed" data-k="slot" ${ro ? 'disabled' : ''}>${opts(sm.slots.map((_, i) => i), s.slot, i => slotLabel(i))}</select></label>
        <label class="field"><span>المدة</span><select class="in" data-on="ed" data-k="len" ${ro ? 'disabled' : ''}>${opts([1, 2, 3], s.len || 1, n => n === 1 ? 'فترة واحدة' : n === 2 ? 'فترتان' : '3 فترات')}</select></label>
      </div>
      <label class="field"><span>القاعة أو المخبر</span><select class="in" data-on="ed" data-k="room" id="edRoom" ${ro ? 'disabled' : ''}></select></label>
      <div id="edSuggest"></div>
      <label class="chk"><input type="checkbox" data-on="ed" data-k="joint" ${s.joint ? 'checked' : ''} ${ro ? 'disabled' : ''}> محاضرة مشتركة مع قسم أو سنة أخرى في القاعة نفسها</label>
      <label class="field"><span>ملاحظة</span><input class="in" data-on="ed" data-k="note" value="${esc(s.note || '')}" ${ro ? 'disabled' : ''}></label>
      <div id="edCheck"></div>
    </div>
    ${ro ? '' : `<div class="drawer-f"><button class="btn primary" data-act="edSave" id="edSaveBtn">حفظ</button>${ED.isNew ? '' : `<button class="btn" data-act="edCopy">نسخ لفئة أو يوم آخر</button><button class="btn danger" data-act="edDel" style="margin-inline-start:auto">حذف</button>`}</div>`}
  </aside>`);
  refreshEditor();
}
function refreshEditor() {
  if (!ED || !$('edBody')) return;
  const s = ED.s, sm = sem();
  const ctx = { rooms: S.rooms, sem: sm, deptName };
  const probe = { ...S.depts, [ED.deptId]: deptData(ED.deptId) };
  const res = checkSession(s, ED.deptId, probe, ctx);
  const orig = !ED.isNew && (deptData(ED.deptId).sessions || []).find(x => x.id === s.id);
  const pre = new Set(orig ? checkSession(orig, ED.deptId, probe, ctx).errors : []);
  const newErr = res.errors.filter(e => !pre.has(e)), oldErr = res.errors.filter(e => pre.has(e));
  // القاعات: المتاحة أولاً
  const busy = new Set(flatten(probe).filter(o => o.id !== s.id && o.room && o.day === s.day && o.slot < s.slot + (s.len || 1) && s.slot < o.slot + (o.len || 1) && !(o.joint && s.joint)).map(o => o.room));
  const size = sessionSize(deptData(ED.deptId), s);
  $('edRoom').innerHTML = `<option value="">— بلا قاعة الآن —</option>` + roomGroups().map(g => `<optgroup label="${esc(g.title)}">${g.parts.flatMap(p => p.items).map(r => `<option value="${esc(r.id)}"${r.id === s.room ? ' selected' : ''}${busy.has(r.id) && r.id !== s.room ? ' disabled' : ''}>${esc(r.name)} • ${r.capacity || '؟'} مقعد${busy.has(r.id) ? ' • محجوزة' : ''}${size && r.capacity && r.capacity < size ? ' • صغيرة' : ''}</option>`).join('')}</optgroup>`).join('');
  const sug = ED.readonly ? [] : suggestRooms(s, ED.deptId, probe, S.rooms, 6);
  $('edSuggest').innerHTML = sug.length ? `<div class="small muted" style="margin-bottom:4px">قاعات متاحة مناسبة${size ? ` لـ${size} طالباً` : ''}:</div><div class="chips">${sug.map(r => `<button class="chip ${r.id === s.room ? 'on' : ''}" data-act="edPick" data-v="${esc(r.id)}">${esc(r.name)} <span class="tiny">(${r.capacity || '؟'})</span></button>`).join('')}</div>` : (ED.readonly ? '' : '<div class="alert warn">لا توجد قاعة متاحة مناسبة في هذا الوقت.</div>');
  $('edCheck').innerHTML = (newErr.length ? `<div class="alert err"><b>لا يمكن الحفظ:</b><ul>${newErr.map(e => `<li>${esc(e)}</li>`).join('')}</ul></div>` : '') +
    (oldErr.length ? `<div class="alert err" style="margin-top:8px"><b>تضارب موجود من قبل (عالِجه بنقل المحاضرة أو تغيير القاعة):</b><ul>${oldErr.map(e => `<li>${esc(e)}</li>`).join('')}</ul></div>` : '') +
    (res.warnings.length ? `<div class="alert warn" style="margin-top:8px"><b>تنبيهات:</b><ul>${res.warnings.map(e => `<li>${esc(e)}</li>`).join('')}</ul></div>` : '') +
    (!res.errors.length && !res.warnings.length ? '<div class="alert ok">لا توجد تضاربات. يمكنك الحفظ.</div>' : '');
  const b = $('edSaveBtn'); if (b) b.disabled = !!newErr.length;
}
ON.edDept = el => { ED.deptId = el.value; ED.s.groups = []; drawEditor(); };
ON.ed = el => {
  const k = el.dataset.k; let v = el.type === 'checkbox' ? el.checked : el.value;
  if (k === 'slot' || k === 'len') v = +v;
  ED.s[k] = v;
  if (k === 'year') { ED.s.groups = []; drawEditor(); return; }
  if (k === 'room') { const r = roomById(v); if (r && ED.s.kind !== 'lab' && r.type === 'lab') ED.s.kind = 'lab'; }
  refreshEditor();
};
ACT.edKind = el => { ED.s.kind = el.dataset.v; el.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === el)); refreshEditor(); };
ACT.edGroup = el => {
  const v = el.dataset.v, g = ED.s.groups;
  ED.s.groups = !v ? [] : (g.includes(v) ? g.filter(x => x !== v) : [...g, v]);
  el.parentElement.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c.dataset.v ? ED.s.groups.includes(c.dataset.v) : !ED.s.groups.length));
  refreshEditor();
};
ACT.edPick = el => { ED.s.room = el.dataset.v; refreshEditor(); };
ACT.closeOv = () => closeOverlay();

/** حفظ داخل معاملة: يعاد فحص التضارب على أحدث بيانات الخادم */
async function saveSessions(deptId, mutateSessions, okMsg) {
  const ctx = { rooms: S.rooms, deptName };
  return run(() => S.backend.updateDept(S.semId, deptId, deptIds(), (fresh, semDoc) => {
    if (!isAdmin() && semDoc?.status !== 'open') throw new Error('الفصل غير مفتوح للتعديل.');
    const d = fresh[deptId] || { sessions: [], cohorts: {} };
    const before = d.sessions || [];
    const after = mutateSessions(before.map(x => ({ ...x })), d);
    const changed = after.filter(x => { const o = before.find(b => b.id === x.id); return !o || JSON.stringify(o) !== JSON.stringify(x); });
    const probe = { ...fresh, [deptId]: { ...d, sessions: after } };
    const probeBefore = { ...fresh, [deptId]: { ...d, sessions: before } };
    for (const c of changed) {
      const r = checkSession(c, deptId, probe, { ...ctx, sem: semDoc });
      const o = before.find(b => b.id === c.id);
      const pre = new Set(o ? checkSession(o, deptId, probeBefore, { ...ctx, sem: semDoc }).errors : []);
      const bad = r.errors.filter(e => !pre.has(e));
      if (bad.length) throw new Error('لم يُحفظ: ' + bad[0]);
    }
    return { sessions: after, cohorts: d.cohorts || {} };
  }, myName()), okMsg);
}
/* ---------- نقل محاضرة بالسحب ---------- */
DRAG.ses = card => {
  const did = card.dataset.dept, s = (S.depts[did]?.sessions || []).find(x => x.id === card.dataset.id); if (!s || !canEditDept(did)) return null;
  const sm = sem(), ctx = { rooms: S.rooms, sem: sm, deptName }, size = sessionSize(S.depts[did], s);
  const test = td => {
    const day = td.dataset.day, slot = +td.dataset.slot; if (day === s.day && slot === s.slot) return { st: 'same', why: 'الموعد الحالي' };
    const c = { ...s, day, slot }, r = checkSession(c, did, S.depts, ctx);
    if (!r.errors.length) { const w = r.warnings.find(x => x.startsWith('المدرّس')); return { st: w ? 'alt' : 'ok', why: w || (s.room ? `متاح، ${roomName(s.room)}` : 'متاح، بلا قاعة'), room: s.room }; }
    const e = checkSession({ ...c, room: '' }, did, S.depts, ctx).errors[0]; if (e) return { st: 'no', why: e };
    // القاعة وحدها هي المشكلة: نقترح بديلاً للنظري فقط، لأن المخابر ليست متشابهة
    const alt = s.kind === 'lab' || s.joint ? null : suggestRooms({ ...c, room: '' }, did, S.depts, S.rooms, 40).find(x => x.type === 'room' && (!size || !x.capacity || x.capacity >= size));
    return alt ? { st: 'alt', why: `${roomName(s.room)} محجوزة، ستُنقل إلى ${alt.name}`, room: alt.id } : { st: 'no', why: r.errors[0] };
  };
  const put = p => saveSessions(did, l => { const x = l.find(z => z.id === s.id); if (!x) throw new Error('حُذفت هذه المحاضرة.'); Object.assign(x, p); return l; });
  return { test, async drop(td, r) {
    if (r.st === 'same') return; if (r.st === 'no') { toast(r.why, true); return; }
    try {
      await put({ day: td.dataset.day, slot: +td.dataset.slot, room: r.room });
      toast(`نُقلت «${s.subject}» إلى ${td.dataset.day}، ${slotLabel(+td.dataset.slot, false)}${r.room !== s.room ? '، ' + roomName(r.room) : ''}`, false, { label: 'تراجع', fn: () => put({ day: s.day, slot: s.slot, room: s.room }).then(() => toast('أُعيدت إلى موعدها السابق'), () => {}) });
    } catch (e) { /* عُرض السبب في الرسالة */ }
  } };
};
ACT.edSave = async () => {
  const s = { ...ED.s, subject: ED.s.subject.trim(), teacher: (ED.s.teacher || '').trim() };
  await saveSessions(ED.deptId, list => { const i = list.findIndex(x => x.id === s.id); if (i >= 0) list[i] = s; else list.push(s); return list; }, ED.isNew ? 'تمت إضافة المحاضرة' : 'تم حفظ التعديل');
  closeOverlay();
};
ACT.edDel = async () => {
  if (!await confirmBox('حذف المحاضرة', `سيتم حذف «${esc(ED.s.subject)}» من البرنامج.`, 'حذف')) return;
  await saveSessions(ED.deptId, list => list.filter(x => x.id !== ED.s.id), 'تم حذف المحاضرة');
  ED = null;
};
ACT.edCopy = () => { ED = { ...ED, isNew: true, s: { ...ED.s, id: uid(), room: '' } }; drawEditor(); toast('نسخة جديدة: غيّر الفئة أو اليوم ثم احفظ'); };

/* ---------- الترتيب التلقائي ---------- */
let AUTO = null, PROPOSAL = null;
ACT.openAuto = () => {
  const did = curDept(), d = deptData(did), sm = sem();
  const sc = (d.sessions || []).filter(s => s.year === S.ui.year);
  AUTO = { deptId: did, years: [S.ui.year], mode: 'full', days: new Set(sm.days.filter(x => sc.some(s => s.day === x))), consecutive: true, strict: false, avoidLast: true, maxPerDay: 4, rooms: new Set(sc.filter(s => roomById(s.room)?.type === 'room').map(s => s.room)), fixed: new Set(), seed: 1 };
  PROPOSAL = null; drawAuto();
};
function drawAuto() {
  const sm = sem(), d = deptData(AUTO.deptId);
  const subjects = [...new Set((d.sessions || []).filter(s => AUTO.years.includes(s.year)).map(s => s.subject))].sort((a, b) => a.localeCompare(b, 'ar'));
  const chip = (act, v, on, l) => `<button class="chip ${on ? 'on' : ''}" data-act="${act}" data-v="${esc(v)}">${esc(l)}</button>`;
  let body;
  if (!PROPOSAL) {
    body = `<div class="alert info">يحرّك محاضرات قسم ${esc(deptName(AUTO.deptId))} فقط، ولا يضعها في قاعة محجوزة لقسم آخر. المخابر تبقى نفسها ويتغيّر وقتها فقط، والمحاضرات المشتركة لا تتحرك. ويتجنّب أوقات انشغال المدرّسين المُدخلة.</div>
      <div class="field"><span>السنوات</span><div class="chips">${years().map(y => chip('auYear', y, AUTO.years.includes(y), y)).join('')}</div></div>
      <div class="field"><span>ما الذي يتغيّر؟</span><div class="seg"><button class="${AUTO.mode === 'full' ? 'on' : ''}" data-act="auMode" data-v="full">الأيام والأوقات والقاعات</button><button class="${AUTO.mode === 'rooms' ? 'on' : ''}" data-act="auMode" data-v="rooms">القاعات فقط</button></div></div>
      <div class="field" style="${AUTO.mode === 'rooms' ? 'opacity:.4;pointer-events:none' : ''}"><span>أيام الحضور المفضّلة</span><div class="chips">${sm.days.map(x => chip('auDay', x, AUTO.days.has(x), x)).join('')}</div>
        <div class="row" style="margin-top:6px"><label class="chk"><input type="checkbox" data-on="auOpt" data-k="consecutive" ${AUTO.consecutive ? 'checked' : ''}> أيام متتابعة</label><label class="chk"><input type="checkbox" data-on="auOpt" data-k="strict" ${AUTO.strict ? 'checked' : ''}> ممنوع خارج الأيام المفضّلة</label><label class="chk"><input type="checkbox" data-on="auOpt" data-k="avoidLast" ${AUTO.avoidLast ? 'checked' : ''}> تجنّب آخر فترة</label></div>
        <label class="field" style="max-width:220px;margin-top:6px"><span>أقصى عدد فترات في اليوم للفئة</span><select class="in" data-on="auMax">${opts([2, 3, 4, 5], AUTO.maxPerDay)}</select></label></div>
      <div class="field"><span>القاعات المفضّلة (${AUTO.rooms.size || 'أي قاعة'})</span>${roomGroups().map(g => g.parts.filter(p => !p.lab).map(p => `<div class="row" style="margin-bottom:4px"><button class="btn ghost sm" data-act="auRoomGroup" data-v="${esc(p.key)}">${esc(g.title)} - ${esc(p.title)}:</button>${p.items.map(r => chip('auRoom', r.id, AUTO.rooms.has(r.id), r.name.replace('قاعة ', ''))).join('')}</div>`).join('')).join('')}<button class="btn ghost sm" data-act="auRoomGroup" data-v="none">مسح الاختيار</button></div>
      <div class="field"><span>مواد ثابتة لا تتحرك</span><div class="chips">${subjects.map(x => chip('auFix', x, AUTO.fixed.has(x), x)).join('')}</div></div>`;
  } else {
    const P = PROPOSAL, b = P.before, a = P.after;
    const row = (t, x, y) => `<tr><td>${t}</td><td class="n">${x}</td><td class="n"><b style="color:${y < x ? 'var(--ok)' : y > x ? 'var(--danger)' : 'inherit'}">${y}</b></td></tr>`;
    const ch = new Set(P.changes.map(c => c.id));
    const probe = { ...S.depts, [AUTO.deptId]: { ...deptData(AUTO.deptId), sessions: (deptData(AUTO.deptId).sessions || []).map(s => { const c = P.changes.find(x => x.id === s.id); return c ? { ...s, day: c.day, slot: c.slot, room: c.room } : s; }) } };
    body = `<h3>${P.changes.length ? `الاقتراح: تتغيّر ${P.changes.length} محاضرة` : 'البرنامج الحالي هو الأفضل حسب تفضيلاتك'}</h3>
      <table class="data"><thead><tr><th>المقياس</th><th>قبل</th><th>بعد</th></tr></thead><tbody>${row('تضارب قاعات', b.room, a.room)}${row('تضارب طلاب', b.stu, a.stu)}${row('محاضرات خارج الأيام المفضّلة', b.offDay, a.offDay)}${row('خارج القاعات المفضّلة', b.offRoom, a.offRoom)}${row('أيام فارغة بين أيام الحضور', b.gaps, a.gaps)}${row('فراغات داخل اليوم', b.holes, a.holes)}${row('تجاوز الحد اليومي', b.over, a.over)}${row('تجاوز سعة القاعة', b.cap, a.cap)}${row('تعارض مع وقت المدرّس', b.teacher, a.teacher)}</tbody></table>
      <table class="data"><thead><tr><th>أيام الحضور</th><th>قبل</th><th>بعد</th></tr></thead><tbody>${a.groups.map((g, i) => { const o = b.groups[i] || { days: [] }; return `<tr><td class="small">${esc(g.y.replace('السنة ', ''))} - ${g.g === '*' ? 'الدفعة' : esc(g.g)}</td><td class="small">${o.days.length} (${o.days.join('، ')})</td><td class="small"><b>${g.days.length}</b> (${g.days.join('، ')})</td></tr>`; }).join('')}</tbody></table>
      ${AUTO.years.map(y => buildTables({ mode: 'dept', deptId: AUTO.deptId, year: y }, probe).map(t => tableHTML(t, { changed: ch })).join('')).join('')}`;
  }
  openOverlay(`<aside class="drawer" style="width:min(920px,100%)" role="dialog" aria-modal="true"><div class="drawer-h"><h2>ترتيب تلقائي لبرنامج القسم</h2><button class="x" data-act="closeOv">✕</button></div><div class="drawer-b">${body}</div>
    <div class="drawer-f">${PROPOSAL ? `${PROPOSAL.changes.length ? '<button class="btn primary" data-act="auApply">اعتماد التوزيع</button>' : ''}<button class="btn" data-act="auRetry">جرّب توزيعاً آخر</button><button class="btn ghost" data-act="auBack">تعديل التفضيلات</button>` : '<button class="btn primary" data-act="auRun" id="auRunBtn">رتّب البرنامج</button>'}</div></aside>`);
}
const togg = (set, v) => set.has(v) ? set.delete(v) : set.add(v);
ACT.auYear = el => { const y = el.dataset.v; AUTO.years = AUTO.years.includes(y) ? AUTO.years.filter(x => x !== y) : [...AUTO.years, y]; if (!AUTO.years.length) AUTO.years = [y]; drawAuto(); };
ACT.auMode = el => { AUTO.mode = el.dataset.v; drawAuto(); };
ACT.auDay = el => { togg(AUTO.days, el.dataset.v); drawAuto(); };
ACT.auRoom = el => { togg(AUTO.rooms, el.dataset.v); drawAuto(); };
ACT.auFix = el => { togg(AUTO.fixed, el.dataset.v); drawAuto(); };
ACT.auRoomGroup = el => { if (el.dataset.v === 'none') AUTO.rooms.clear(); else { const p = roomGroups().flatMap(g => g.parts).find(p => p.key === el.dataset.v); const all = p.items.every(r => AUTO.rooms.has(r.id)); p.items.forEach(r => all ? AUTO.rooms.delete(r.id) : AUTO.rooms.add(r.id)); } drawAuto(); };
ON.auOpt = el => { AUTO[el.dataset.k] = el.checked; };
ON.auMax = el => { AUTO.maxPerDay = +el.value; };
ACT.auRun = () => { const b = $('auRunBtn'); if (b) { b.disabled = true; b.textContent = 'جارٍ الترتيب…'; } setTimeout(() => { try { PROPOSAL = autoArrange(AUTO, { depts: S.depts, rooms: S.rooms, sem: sem() }); } catch (e) { console.error(e); toast('حدث خطأ أثناء الترتيب', true); } drawAuto(); }, 30); };
ACT.auRetry = () => { AUTO.seed++; PROPOSAL = null; ACT.auRun(); };
ACT.auBack = () => { PROPOSAL = null; drawAuto(); };
ACT.auApply = async () => {
  const P = PROPOSAL;
  await saveSessions(AUTO.deptId, list => list.map(s => { const c = P.changes.find(x => x.id === s.id); return c ? { ...s, day: c.day, slot: c.slot, room: c.room } : s; }), `تم اعتماد التوزيع الجديد (${P.changes.length} محاضرة)`);
  closeOverlay();
};

/* =================== الدفعات والفئات =================== */
export function viewCohorts() {
  const sm = sem(); if (!sm) return noSem();
  const did = curDept(), d = deptData(did), editable = canEditDept(did);
  const labs = S.rooms.filter(r => r.type === 'lab' && r.capacity);
  const minLab = labs.length ? Math.min(...labs.map(r => r.capacity)) : 25;
  return `<div class="page-head"><div><h1>الدفعات والفئات</h1><p>قسم ${esc(deptFull(did))} • حدّد عدد طلاب كل سنة وقسّمهم إلى فئات للعملي.</p></div></div>
    <div class="stack">${semBanner(did)}<div class="card" style="padding:14px">${deptSelect()}</div>
    ${years().map(y => { const c = cohortOf(d, y); const used = new Set((d.sessions || []).filter(s => s.year === y).flatMap(s => s.groups || [])); const sum = c.groups.reduce((a, g) => a + (+g.size || 0), 0);
      return `<div class="card"><div class="card-h"><h2>${esc(y)}</h2><span class="small muted">${(d.sessions || []).filter(s => s.year === y).length} محاضرة</span></div>
      <div class="row" style="align-items:flex-end;gap:14px">
        <label class="field" style="width:160px"><span>عدد طلاب الدفعة</span><input class="in num" type="number" min="0" value="${c.students || ''}" data-on="cohStudents" data-y="${esc(y)}" ${editable ? '' : 'disabled'}></label>
        ${editable ? `<label class="field" style="width:150px"><span>عدد الفئات</span><input class="in num" type="number" min="1" max="20" id="gn-${esc(y)}" value="${c.groups.length || suggestGroupCount(c.students || 0, minLab)}"></label>
        <button class="btn" data-act="cohSplit" data-y="${esc(y)}">وزّع الطلاب على الفئات</button>
        <span class="small muted">اقتراح حسب أصغر مخبر (${minLab} مقعداً): ${suggestGroupCount(c.students || 0, minLab)} فئات</span>` : ''}
      </div>
      ${c.groups.length ? `<div class="scroll" style="margin-top:12px"><table class="data"><thead><tr><th>الفئة</th><th>عدد الطلاب</th><th>مستخدمة في البرنامج</th><th></th></tr></thead><tbody>${c.groups.map((g, i) => `<tr><td><input class="in" style="max-width:120px" value="${esc(g.name)}" data-on="cohGName" data-y="${esc(y)}" data-i="${i}" ${editable ? '' : 'disabled'}></td><td><input class="in num" type="number" min="0" style="max-width:120px" value="${g.size || ''}" data-on="cohGSize" data-y="${esc(y)}" data-i="${i}" ${editable ? '' : 'disabled'}></td><td>${used.has(g.name) ? '<span class="pill brand">نعم</span>' : '<span class="pill">لا</span>'}</td><td>${editable ? `<button class="btn sm danger" data-act="cohGDel" data-y="${esc(y)}" data-i="${i}">حذف</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
      <p class="small ${c.students && sum !== c.students ? '' : 'muted'}" style="margin-top:6px">${c.students && sum !== c.students ? `<span class="pill warn">مجموع الفئات ${sum} لا يساوي عدد الطلاب ${c.students}</span>` : `مجموع الفئات: ${sum}`}</p>` : '<p class="small muted" style="margin-top:10px">لا توجد فئات: كل المحاضرات لكامل الدفعة.</p>'}
      ${editable ? `<button class="btn sm ghost" data-act="cohGAdd" data-y="${esc(y)}">+ إضافة فئة</button>` : ''}
      ${[...used].filter(g => !c.groups.some(x => x.name === g)).length ? `<div class="alert warn" style="margin-top:8px">فئات مستخدمة في البرنامج لكنها غير معرّفة هنا: ${[...used].filter(g => !c.groups.some(x => x.name === g)).map(esc).join('، ')}</div>` : ''}
    </div>`; }).join('')}</div>`;
}
async function saveCohort(y, fn, msg) {
  const did = curDept();
  await run(() => S.backend.updateDept(S.semId, did, deptIds(), (fresh, semDoc) => {
    if (!isAdmin() && semDoc?.status !== 'open') throw new Error('الفصل غير مفتوح للتعديل.');
    const d = fresh[did] || { sessions: [], cohorts: {} };
    const cohorts = { ...(d.cohorts || {}) }; const c = { students: 0, groups: [], ...(cohorts[y] || {}) }; c.groups = (c.groups || []).map(g => ({ ...g }));
    fn(c, d); cohorts[y] = c; return { sessions: d.sessions || [], cohorts };
  }, myName()), msg);
}
ON.cohStudents = el => saveCohort(el.dataset.y, c => { c.students = Math.max(0, +el.value || 0); }, 'تم حفظ عدد الطلاب');
ON.cohGName = el => saveCohort(el.dataset.y, (c, d) => {
  const i = +el.dataset.i, old = c.groups[i].name, nv = el.value.trim() || old; c.groups[i].name = nv;
  if (old !== nv) (d.sessions || []).forEach(s => { if (s.year === el.dataset.y && s.groups?.includes(old)) s.groups = s.groups.map(g => g === old ? nv : g); });
}, 'تم تغيير اسم الفئة وتحديث المحاضرات');
ON.cohGSize = el => saveCohort(el.dataset.y, c => { c.groups[+el.dataset.i].size = Math.max(0, +el.value || 0); }, 'تم الحفظ');
ACT.cohGDel = async el => {
  const c = cohortOf(deptData(curDept()), el.dataset.y), g = c.groups[+el.dataset.i]?.name;
  const n = (deptData(curDept()).sessions || []).filter(s => s.year === el.dataset.y && s.groups?.includes(g)).length;
  if (n) { toast(`لا يمكن حذف الفئة ${g}: تستخدمها ${n} محاضرة. انقل هذه المحاضرات إلى فئة أخرى أولاً.`, true); return; }
  saveCohort(el.dataset.y, c => { c.groups = c.groups.filter(x => x.name !== g); }, 'تم حذف الفئة');
};
ACT.cohGAdd = el => saveCohort(el.dataset.y, c => { let n = c.groups.length + 1; while (c.groups.some(g => g.name === 'ف' + n)) n++; c.groups.push({ name: 'ف' + n, size: 0 }); }, 'تمت إضافة فئة');
ACT.cohSplit = async el => {
  const y = el.dataset.y, n = +($('gn-' + y)?.value || 1), c = cohortOf(deptData(curDept()), y);
  if (!c.students) { toast('اكتب عدد طلاب الدفعة أولاً', true); return; }
  if (c.groups.length && !await confirmBox('توزيع الطلاب', `سيُعاد توزيع ${c.students} طالباً على ${n} فئات بالتساوي. أسماء الفئات الحالية تبقى، والفئات الزائدة تُضاف أو تُحذف.`, 'توزيع', false)) return;
  saveCohort(y, c2 => { const sp = splitCohort(c2.students, n); c2.groups = sp.map((g, i) => ({ name: c2.groups[i]?.name || g.name, size: g.size })); }, 'تم توزيع الطلاب على الفئات');
};

/* =================== إشغال القاعات =================== */
export function viewRooms() {
  const sm = sem(); if (!sm) return noSem();
  if (!S.ui.day || !sm.days.includes(S.ui.day)) { const td = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', null, 'السبت'][new Date().getDay()]; S.ui.day = sm.days.includes(td) ? td : sm.days[0]; }
  if (S.ui.slot >= sm.slots.length) S.ui.slot = 0;
  const all = flatten(S.depts).filter(s => s.day === S.ui.day);
  const at = (rid, i) => all.filter(s => s.room === rid && covers(s).includes(i));
  const head = `<div class="page-head"><div><h1>إشغال القاعات والمخابر</h1><p>${esc(sm.name)}</p></div><div class="seg"><button class="${S.ui.roomView === 'map' ? 'on' : ''}" data-act="roomView" data-v="map">الخريطة</button><button class="${S.ui.roomView === 'day' ? 'on' : ''}" data-act="roomView" data-v="day">جدول اليوم</button></div></div>
    <div class="card" style="padding:14px"><div class="row" style="gap:14px;align-items:flex-end"><div class="field"><span>اليوم</span><div class="seg">${sm.days.map(d => `<button class="${d === S.ui.day ? 'on' : ''}" data-act="pickDay" data-v="${d}">${d}</button>`).join('')}</div></div>
    ${S.ui.roomView === 'map' ? `<div class="field"><span>الفترة</span><div class="seg">${sm.slots.map((x, i) => `<button class="${i === S.ui.slot ? 'on' : ''}" data-act="pickSlot" data-v="${i}">${i + 1}<span class="tiny muted"> ${x.start}</span></button>`).join('')}</div></div>` : ''}</div></div>`;
  if (S.ui.roomView === 'day') {
    return head + `<div class="scroll" style="margin-top:14px"><table class="tt"><thead><tr><th style="width:150px">المكان</th>${sm.slots.map((x, i) => `<th>الفترة ${i + 1}<small dir="ltr">${x.start}–${x.end}</small></th>`).join('')}</tr></thead><tbody>
      ${roomGroups().map(g => g.parts.map(p => `<tr><td colspan="${sm.slots.length + 1}" style="height:auto;background:var(--line-2);font-weight:700">${esc(g.title)} - ${esc(p.title)}</td></tr>` + p.items.map(r => `<tr><td class="day" style="font-size:13px">${esc(r.name)}<div class="tiny muted">${r.capacity || '؟'} مقعد</div></td>${sm.slots.map((_, i) => { const it = at(r.id, i); const clash = it.length > 1 && !it.every(s => s.joint);
        return `<td class="${!it.length ? 'add' : ''}" ${!it.length ? `data-act="bookRoom" data-room="${esc(r.id)}" data-day="${S.ui.day}" data-slot="${i}"` : ''} style="${clash ? 'background:var(--danger-soft)' : ''}">${it.map(s => `<button class="ses" style="--c:${deptColor(s.deptId)}" data-act="editSes" data-id="${s.id}" data-dept="${s.deptId}"><b>${esc(s.subject)}</b><span class="meta">${esc(deptName(s.deptId))} ${esc(s.year.replace('السنة ', ''))} • ${esc(groupLabel(s))}</span></button>`).join('')}</td>`; }).join('')}</tr>`).join('')).join('')).join('')}
      </tbody></table></div>`;
  }
  let txt = `القاعات المتاحة يوم ${S.ui.day} - ${slotLabel(S.ui.slot)}:`;
  const body = roomGroups().map(g => `<div class="card"><div class="card-h"><h2>${esc(g.title)}</h2></div>${g.parts.map(p => { const free = p.items.filter(r => !at(r.id, S.ui.slot).length); txt += `\n• ${g.title} - ${p.title}: ${free.map(r => r.name.replace('قاعة ', '')).join('، ') || 'لا يوجد'}`;
    return `<h3 style="margin:10px 0 8px">${esc(p.title)} <span class="pill ok">${free.length} متاحة من ${p.items.length}</span></h3><div class="rooms-grid">${p.items.map(r => { const it = at(r.id, S.ui.slot); const clash = it.length > 1 && !it.every(s => s.joint);
      return it.length ? `<button class="room ${clash ? 'clash' : 'busy'}" style="--c:${deptColor(it[0].deptId)}" data-act="editSes" data-id="${it[0].id}" data-dept="${it[0].deptId}"><span class="rn"><span>${esc(r.name)}</span>${clash ? '<span class="pill danger">تضارب</span>' : it.every(s => s.joint) && it.length > 1 ? '<span class="pill joint">مشتركة</span>' : ''}</span>${it.map(s => `<span><b>${esc(s.subject)}</b><br><span class="tiny muted">${esc(deptName(s.deptId))} ${esc(s.year.replace('السنة ', ''))} • ${esc(groupLabel(s))} • ${sessionSize(S.depts[s.deptId], s) || '؟'}/${r.capacity || '؟'}</span></span>`).join('')}</button>`
        : `<button class="room free" data-act="bookRoom" data-room="${esc(r.id)}" data-day="${S.ui.day}" data-slot="${S.ui.slot}"><span class="rn"><span>${esc(r.name)}</span><span class="pill ok">متاحة</span></span><span class="cap">${r.capacity || '؟'} مقعد</span></button>`; }).join('')}</div>`; }).join('')}</div>`).join('');
  S.ui.freeTxt = txt;
  return head + `<div class="row end" style="margin:12px 0"><button class="btn sm" data-act="copyFree">نسخ قائمة المتاح كنص</button></div><div class="stack">${body}</div>`;
}
ACT.roomView = el => { S.ui.roomView = el.dataset.v; rerender(); };
ACT.pickDay = el => { S.ui.day = el.dataset.v; rerender(); };
ACT.pickSlot = el => { S.ui.slot = +el.dataset.v; rerender(); };
ACT.copyFree = () => copyText(S.ui.freeTxt || '', 'تم نسخ قائمة القاعات المتاحة');
ACT.bookRoom = el => {
  const did = curDept();
  if (!canEditDept(did)) { toast('لا يمكنك إضافة محاضرات في هذا الفصل', true); return; }
  ACT.newSes(el);
};

/* =================== الجداول والطباعة =================== */
export function viewTables(publicMode = false) {
  const sm = sem(); if (!sm) return noSem();
  const u = S.ui; const all = flatten(S.depts);
  if (!u.ttDept || !S.depts[u.ttDept]) u.ttDept = (!publicMode && !isAdmin() && S.profile?.dept && S.depts[S.profile.dept]) ? S.profile.dept : (depts().find(d => S.depts[d.id]?.sessions?.length)?.id || depts()[0]?.id);
  const d = S.depts[u.ttDept] || {};
  const ys = years().filter(y => (d.sessions || []).some(s => s.year === y));
  if (u.ttYear && !ys.includes(u.ttYear)) u.ttYear = '';
  const gs = [...new Set((d.sessions || []).filter(s => !u.ttYear || s.year === u.ttYear).flatMap(s => s.groups || []))].sort((a, b) => a.localeCompare(b, 'ar', { numeric: true }));
  if (u.ttGroup && !gs.includes(u.ttGroup)) u.ttGroup = '';
  const teachers = [...new Set(all.map(s => (s.teacher || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
  if (u.ttMode === 'teacher' && !teachers.includes(u.ttTeacher)) u.ttTeacher = teachers[0] || '';
  if (u.ttMode === 'room' && !roomById(u.ttRoom)) u.ttRoom = S.rooms[0]?.id || '';
  const tables = currentTables();
  return `<div class="page-head"><div><h1>${publicMode ? 'الجداول الأسبوعية' : 'الجداول والطباعة'}</h1><p>${esc(sm.name)}${publicMode ? '' : ' • جداول جاهزة للتعليق أو الإرسال للطلاب'}</p></div>
    <div class="row no-print">${sm.published && u.ttMode === 'dept' ? '<button class="btn primary" data-act="ttLink">نسخ رابط الطلاب</button>' : ''}<button class="btn" data-act="ttPng">صورة PNG</button><button class="btn" data-act="ttPrint">ملف للطباعة</button><button class="btn" data-act="ttXlsx">Excel</button></div></div>
    <div class="card no-print" style="padding:14px;margin-bottom:14px"><div class="row" style="gap:14px;align-items:flex-end">
      <div class="field"><span>نوع الجدول</span><div class="seg"><button class="${u.ttMode === 'dept' ? 'on' : ''}" data-act="ttMode" data-v="dept">قسم وسنة</button><button class="${u.ttMode === 'teacher' ? 'on' : ''}" data-act="ttMode" data-v="teacher">مدرّس</button><button class="${u.ttMode === 'room' ? 'on' : ''}" data-act="ttMode" data-v="room">قاعة</button></div></div>
      ${u.ttMode === 'dept' ? `<label class="field"><span>القسم</span><select class="in" data-on="ttSel" data-k="ttDept">${opts(depts(), u.ttDept, x => x.name, x => x.id)}</select></label>
        <label class="field"><span>السنة</span><select class="in" data-on="ttSel" data-k="ttYear"><option value="">كل السنوات</option>${opts(ys, u.ttYear)}</select></label>
        <label class="field"><span>الفئة</span><select class="in" data-on="ttSel" data-k="ttGroup"><option value="">كل الفئات</option>${opts(gs, u.ttGroup)}</select></label>` : ''}
      ${u.ttMode === 'teacher' ? `<label class="field" style="min-width:240px"><span>المدرّس</span><select class="in" data-on="ttSel" data-k="ttTeacher">${teachers.length ? opts(teachers, u.ttTeacher) : '<option>لا توجد أسماء مدرّسين بعد</option>'}</select></label>` : ''}
      ${u.ttMode === 'room' ? `<label class="field" style="min-width:240px"><span>القاعة</span><select class="in" data-on="ttSel" data-k="ttRoom">${roomGroups().map(g => `<optgroup label="${esc(g.title)}">${g.parts.flatMap(p => p.items).map(r => `<option value="${esc(r.id)}"${r.id === u.ttRoom ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</optgroup>`).join('')}</select></label>` : ''}
    </div></div>
    <div class="stack lg">${tables.length ? tables.map(t => tableHTML(t)).join('') : '<div class="card empty">لا توجد محاضرات لهذا الاختيار.</div>'}</div>`;
}
function currentTables() { const u = S.ui; return buildTables({ mode: u.ttMode, deptId: u.ttDept, year: u.ttYear, group: u.ttGroup, teacher: u.ttTeacher, room: u.ttRoom }); }
const ttFile = () => { const u = S.ui; return ('جدول_' + (u.ttMode === 'teacher' ? u.ttTeacher : u.ttMode === 'room' ? roomName(u.ttRoom) : deptName(u.ttDept) + (u.ttYear ? '_' + u.ttYear : '') + (u.ttGroup ? '_' + u.ttGroup : ''))).replace(/\s+/g, '_'); };
/** رابط مباشر لجدول قسم وسنة، يفتح للطلاب بلا تسجيل دخول */
ACT.ttLink = () => { const u = S.ui, yi = years().indexOf(u.ttYear); copyText(location.href.split('#')[0] + '#public/' + u.ttDept + (yi >= 0 ? '/' + (yi + 1) : ''), 'نُسخ الرابط، أرسله للطلاب'); };
ACT.ttMode = el => { S.ui.ttMode = el.dataset.v; rerender(); };
ON.ttSel = el => { S.ui[el.dataset.k] = el.value; if (el.dataset.k === 'ttDept') { S.ui.ttYear = ''; S.ui.ttGroup = ''; } if (!S.authUser) { const u = S.ui; saveMe(u.ttDept, u.ttYear, u.ttGroup); u.exDept = u.ttDept; u.exYear = u.ttYear; } rerender(); };
ACT.ttPng = () => exportPng(currentTables(), ttFile());
ACT.ttPrint = () => exportPrint(currentTables(), ttFile());
ACT.ttXlsx = () => exportTablesXlsx(currentTables(), ttFile());
