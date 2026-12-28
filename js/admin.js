// صفحات الإدارة: الفصول، المستخدمون، الأقسام، القاعات، الاستيراد والتصدير، الإعداد الأول
import { S, ACT, ON, $, esc, sem, isAdmin, depts, years, deptName, roomGroups, buildingName, floorName, STATUS, toast, openOverlay, closeOverlay, confirmBox, run, opts, copyText, myName, saveFile, loadDepts, roomName, roleName, isDeputy } from './core.js';
import { buildFromRows, rowsFromLegacy, rowsFromSheet, flatten, uid, orphans } from './logic.js';
import { DEFAULT_DEPARTMENTS, DEFAULT_YEARS, DEFAULT_BUILDINGS, DEFAULT_DAYS, DEFAULT_SLOTS, defaultRooms, LEGACY_ROWS, LEGACY_LABEL } from './seed.js';
import { exportSemesterXlsx } from './print.js';

const rerender = () => window.__render();
export const ALL_DAYS = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];

/* =================== الإعداد الأول =================== */
export function viewSetup() {
  return `<div class="card" style="max-width:720px;margin:20px auto"><h1>أهلاً بك، لنُعدّ النظام</h1>
    <p class="muted" style="margin:6px 0 16px">هذه أول مرة يُفتح فيها النظام. سنُنشئ إعدادات الكلية بالأقسام والقاعات المعروفة (تستطيع تعديلها لاحقاً)، ثم فصلاً دراسياً أول مع إمكانية استيراد برنامج الفصل الأول 2026-2027 الجاهز.</p>
    <div class="stack">
      <label class="field"><span>اسم الكلية</span><input class="in" id="setName" value="كلية العلوم الطبيعية والتكنولوجيا"></label>
      <label class="field"><span>اسم الفصل الأول</span><input class="in" id="setSem" value="الفصل الأول 2026-2027"></label>
      <label class="chk"><input type="checkbox" id="setImport" checked> استيراد برنامج الفصل الأول 2026-2027 (423 محاضرة من ملف PDF)</label>
      <div class="alert info small">الأقسام: ${DEFAULT_DEPARTMENTS.map(d => d.short).join('، ')}<br>القاعات: البناء الأول (1–11 في الطابق الأول، 12–18 في الثاني، ومخابر الحاسوب 1–3)، البناء الثاني (19–27 في الأول، 28–30 في الثاني، ومخبر الحاسوب 4)، ومرافق أخرى. السعة الافتراضية: 60 للقاعة و25 للمخبر.</div>
      <button class="btn primary" data-act="runSetup" id="setupBtn">إنشاء الإعدادات والبدء</button>
    </div></div>`;
}
ACT.runSetup = async () => {
  const b = $('setupBtn'); b.disabled = true; b.textContent = 'جارٍ الإعداد…';
  try {
    const rooms = defaultRooms();
    const college = { name: $('setName').value.trim() || 'الكلية', departments: DEFAULT_DEPARTMENTS, years: DEFAULT_YEARS, buildings: DEFAULT_BUILDINGS };
    await S.backend.saveRooms(rooms);
    const semData = { name: $('setSem').value.trim() || 'الفصل الأول', status: 'draft', published: false, days: DEFAULT_DAYS, slots: DEFAULT_SLOTS, createdAt: Date.now(), createdBy: myName() };
    const sid = await S.backend.saveSemester(null, semData);
    if ($('setImport').checked) {
      const built = buildFromRows(rowsFromLegacy(LEGACY_ROWS, DEFAULT_YEARS), { departments: DEFAULT_DEPARTMENTS, years: DEFAULT_YEARS, rooms, sem: semData });
      await S.backend.writeDepts(sid, built.depts, myName());
    }
    await S.backend.saveCollege({ ...college, currentSemester: sid });
    S.semId = sid; location.hash = '#sems'; toast('تم إعداد النظام. افتح الفصل للأقسام عندما تكون جاهزاً.');
  } catch (e) { console.error(e); toast(S.errText(e), true); b.disabled = false; b.textContent = 'إنشاء الإعدادات والبدء'; }
};

/* =================== الفصول الدراسية =================== */
export function viewSems() {
  const list = [...S.sems].sort((a, b) => (b.createdAt?.seconds || b.createdAt || 0) - (a.createdAt?.seconds || a.createdAt || 0));
  return `<div class="page-head"><div><h1>الفصول الدراسية</h1><p>ابدأ فصلاً جديداً، حدّد أوقات المحاضرات، ثم افتحه لتعديل الأقسام. بعد الانتهاء اقفله وانشره للطلاب.</p></div><button class="btn primary" data-act="semNew">+ فصل جديد</button></div>
    <div class="stack">${list.map(s => { const cnt = s.id === S.semId ? flatten(S.depts).length : null; const cur = S.college?.currentSemester === s.id;
      return `<div class="card"><div class="card-h"><div><h2>${esc(s.name)} ${cur ? '<span class="pill brand">الفصل الحالي</span>' : ''}</h2><p class="small muted">${s.days?.length || 0} أيام • ${s.slots?.length || 0} فترات (<span dir="ltr">${esc(s.slots?.[0]?.start || '')}–${esc(s.slots?.[s.slots.length - 1]?.end || '')}</span>)${cnt != null ? ` • ${cnt} محاضرة` : ''}</p></div>
        <div class="row"><span class="${STATUS[s.status]?.[1] || 'pill'}">${STATUS[s.status]?.[0] || s.status}</span>${s.published ? '<span class="pill brand">منشور للطلاب</span>' : '<span class="pill">غير منشور</span>'}</div></div>
        <div class="row">
          ${s.status !== 'open' ? `<button class="btn primary sm" data-act="semStatus" data-id="${s.id}" data-v="open">فتح للأقسام</button>` : `<button class="btn sm" data-act="semStatus" data-id="${s.id}" data-v="locked">قفل التعديل</button>`}
          ${s.status !== 'draft' ? `<button class="btn sm" data-act="semStatus" data-id="${s.id}" data-v="draft">إرجاع إلى مسودة</button>` : ''}
          <button class="btn sm" data-act="semPublish" data-id="${s.id}">${s.published ? 'إلغاء النشر' : 'نشر للطلاب'}</button>
          ${cur ? '' : `<button class="btn sm" data-act="semCurrent" data-id="${s.id}">جعله الفصل الحالي</button>`}
          <button class="btn sm" data-act="semEdit" data-id="${s.id}">الأيام والأوقات</button>
          ${s.id !== S.semId ? `<button class="btn sm ghost" data-act="semOpen" data-id="${s.id}">عرض</button>` : ''}
          <button class="btn sm danger" data-act="semDel" data-id="${s.id}" style="margin-inline-start:auto">حذف</button>
        </div></div>`; }).join('') || '<div class="card empty">لا توجد فصول بعد.</div>'}
    <div class="alert info small"><b>دورة الفصل:</b> مسودة (يراها المدير فقط) ← مفتوح (كل قسم يُدخل برنامجه) ← مقفل (لا تعديل إلا للمدير). "النشر للطلاب" يجعل الجداول ظاهرة لأي زائر بلا تسجيل دخول.</div></div>`;
}
function semForm(s, isNew) {
  const days = s.days || DEFAULT_DAYS, slots = s.slots || DEFAULT_SLOTS;
  openOverlay(`<aside class="drawer" role="dialog" aria-modal="true"><div class="drawer-h"><h2>${isNew ? 'فصل دراسي جديد' : 'إعدادات الفصل'}</h2><button class="x" data-act="closeOv">✕</button></div>
    <div class="drawer-b">
      <label class="field"><span>اسم الفصل</span><input class="in" id="sfName" value="${esc(s.name || '')}" placeholder="مثال: الفصل الثاني 2026-2027" autofocus></label>
      ${isNew ? `<label class="field"><span>البدء من</span><select class="in" id="sfCopy"><option value="">فصل فارغ</option>${S.sems.map(x => `<option value="${x.id}">نسخ من: ${esc(x.name)}</option>`).join('')}</select></label>
      <label class="field"><span>ماذا يُنسخ؟</span><select class="in" id="sfWhat"><option value="cohorts">الدفعات والفئات فقط (الأقسام تُدخل برامج جديدة)</option><option value="all">البرنامج كاملاً (للتعديل عليه)</option></select></label>` : ''}
      <div class="field"><span>أيام الدوام</span><div class="chips" id="sfDays">${ALL_DAYS.map(d => `<button class="chip ${days.includes(d) ? 'on' : ''}" data-act="sfDay" data-v="${d}">${d}</button>`).join('')}</div></div>
      <div class="field"><span>فترات المحاضرات</span><div id="sfSlots" class="stack" style="gap:6px">${slots.map((x, i) => slotRow(x, i)).join('')}</div>
        <div class="row"><button class="btn sm" data-act="sfAddSlot">+ فترة</button><button class="btn sm ghost" data-act="sfDelSlot">حذف آخر فترة</button></div>
        <small>تغيير عدد الفترات لا يحذف المحاضرات، لكن المحاضرات التي تقع خارج الدوام تظهر في لوحة المتابعة حتى تنقلها.</small></div>
    </div><div class="drawer-f"><button class="btn primary" data-act="sfSave" data-id="${isNew ? '' : s.id}">${isNew ? 'إنشاء الفصل' : 'حفظ'}</button></div></aside>`);
}
export const slotRow = (x, i) => `<div class="row sfSlot"><b style="width:70px">الفترة ${i + 1}</b><input class="in" type="time" value="${esc(x.start)}" style="max-width:140px"><span>إلى</span><input class="in" type="time" value="${esc(x.end)}" style="max-width:140px"></div>`;
ACT.semNew = () => semForm({}, true);
ACT.semEdit = el => semForm(S.sems.find(s => s.id === el.dataset.id), false);
ACT.sfDay = el => el.classList.toggle('on');
ACT.sfAddSlot = () => { const rows = document.querySelectorAll('.sfSlot'); const last = rows[rows.length - 1]?.querySelectorAll('input')[1]?.value || '08:00'; const [h, m] = last.split(':').map(Number); const t = mins => `${String(Math.floor(mins / 60) % 24).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`; $('sfSlots').insertAdjacentHTML('beforeend', slotRow({ start: last, end: t(h * 60 + m + 90) }, rows.length)); };
ACT.sfDelSlot = () => { const rows = document.querySelectorAll('.sfSlot'); if (rows.length > 1) rows[rows.length - 1].remove(); };
ACT.sfSave = async el => {
  const name = $('sfName').value.trim(); if (!name) { toast('اكتب اسم الفصل', true); return; }
  const days = [...document.querySelectorAll('#sfDays .chip.on')].map(b => b.dataset.v);
  const slots = [...document.querySelectorAll('.sfSlot')].map(r => { const [a, b] = r.querySelectorAll('input'); return { start: a.value, end: b.value }; });
  if (!days.length || !slots.length) { toast('حدّد يوماً وفترة على الأقل', true); return; }
  if (slots.some(x => !x.start || !x.end || x.start >= x.end)) { toast('في إحدى الفترات وقت النهاية قبل البداية', true); return; }
  if (slots.some((x, i) => i && x.start < slots[i - 1].end)) { toast('توجد فترتان متداخلتان في الوقت', true); return; }
  days.sort((a, b) => ALL_DAYS.indexOf(a) - ALL_DAYS.indexOf(b));
  const id = el.dataset.id;
  if (id) {
    const lost = orphans(await run(() => loadDepts(id)), { sem: { days, slots }, years: years(), rooms: S.rooms }).filter(x => !days.includes(x.s.day) || x.s.slot + (x.s.len || 1) > slots.length);
    if (lost.length && !await confirmBox('محاضرات خارج الدوام الجديد', `${lost.length} محاضرة تقع في يوم أو فترة ستُحذف من الدوام. لن تُحذف المحاضرات، لكنها ستختفي من الجداول وتظهر في لوحة المتابعة حتى تنقلها.`, 'حفظ رغم ذلك')) return;
  }
  if (id) { await run(() => S.backend.saveSemester(id, { name, days, slots }), 'تم حفظ إعدادات الفصل'); closeOverlay(); return; }
  const copyFrom = $('sfCopy').value, what = $('sfWhat').value;
  await run(async () => {
    const sid = await S.backend.saveSemester(null, { name, days, slots, status: 'draft', published: false, createdAt: Date.now(), createdBy: myName() });
    if (copyFrom) {
      const src = await loadDepts(copyFrom);
      const map = {};
      for (const [k, d] of Object.entries(src)) map[k] = { cohorts: d.cohorts || {}, sessions: what === 'all' ? (d.sessions || []).map(s => ({ ...s, id: uid() })) : [] };
      if (Object.keys(map).length) await S.backend.writeDepts(sid, map, myName());
    }
    S.semId = sid; S.semPicked = true;
  }, 'تم إنشاء الفصل الجديد كمسودة');
  closeOverlay();
};
ACT.semStatus = el => run(() => S.backend.saveSemester(el.dataset.id, { status: el.dataset.v }), el.dataset.v === 'open' ? 'الفصل مفتوح الآن لتعديل الأقسام' : el.dataset.v === 'locked' ? 'تم قفل الفصل' : 'أصبح الفصل مسودة');
ACT.semPublish = el => { const s = S.sems.find(x => x.id === el.dataset.id); run(() => S.backend.saveSemester(s.id, { published: !s.published }), s.published ? 'أُلغي النشر' : 'نُشرت الجداول للطلاب'); };
ACT.semCurrent = el => run(() => S.backend.saveCollege({ ...S.college, currentSemester: el.dataset.id }), 'تم تعيين الفصل الحالي');
ACT.semOpen = el => { S.semPicked = true; S.semId = el.dataset.id; window.__switchSem(); location.hash = '#dash'; };
ACT.semDel = async el => {
  const s = S.sems.find(x => x.id === el.dataset.id);
  if (!await confirmBox('حذف الفصل', `سيُحذف «${esc(s.name)}» مع كل برامج الأقسام فيه نهائياً. صدّر نسخة Excel قبل الحذف إن احتجتها.`, 'حذف نهائي')) return;
  await run(() => S.backend.deleteSemester(s.id), 'تم حذف الفصل');
  if (S.semId === s.id) { S.semId = null; window.__switchSem(); }
};

/* =================== المستخدمون =================== */
let USERS = null;
export function viewUsers() {
  if (!USERS) { S.backend.listUsers().then(u => { USERS = u; rerender(); }).catch(e => { USERS = []; toast(S.errText(e), true); rerender(); }); return '<div class="loader">جارٍ تحميل المستخدمين…</div>'; }
  const list = [...USERS].sort((a, b) => (a.role === 'admin' ? 0 : 1) - (b.role === 'admin' ? 0 : 1) || (a.dept || '').localeCompare(b.dept || ''));
  return `<div class="page-head"><div><h1>المستخدمون</h1><p>حساب لرئيس كل قسم ونائبه، وحساب لمدير الشؤون العلمية، وحسابات للمديرين.</p></div><button class="btn primary" data-act="userNew">+ مستخدم جديد</button></div>
    <div class="card"><div class="scroll"><table class="data"><thead><tr><th>الاسم</th><th>البريد</th><th>الدور</th><th>القسم</th><th>الحالة</th><th></th></tr></thead><tbody>
    ${list.map(u => `<tr><td><b>${esc(u.name || '—')}</b></td><td class="small" dir="ltr" style="text-align:right">${esc(u.email || '')}</td><td><span class="pill ${u.role === 'dept' ? '' : 'brand'}">${roleName(u) || '—'}</span></td><td>${u.role === 'dept' ? esc(deptName(u.dept)) : '—'}</td><td>${u.active ? '<span class="pill ok">مفعّل</span>' : '<span class="pill danger">موقوف</span>'}</td>
      <td class="row end">${u.uid === S.authUser.uid ? '<span class="small muted">أنت</span>' : `<button class="btn sm" data-act="userEdit" data-id="${u.uid}">تعديل</button><button class="btn sm ${u.active ? 'danger' : ''}" data-act="userToggle" data-id="${u.uid}">${u.active ? 'إيقاف' : 'تفعيل'}</button>`}${S.backend.mode === 'firebase' ? `<button class="btn sm ghost" data-act="userReset" data-email="${esc(u.email)}">إرسال رابط كلمة مرور</button>` : ''}</td></tr>`).join('')}
    </tbody></table></div></div>
    <p class="small muted" style="margin-top:10px">إيقاف الحساب يمنعه فوراً من قراءة البيانات وتعديلها. لحذف الحساب نهائياً من Firebase استخدم لوحة Firebase > Authentication.</p>`;
}
function userForm(u) {
  const isNew = !u; u = u || { role: 'dept', dept: depts()[0]?.id, active: true };
  const pw = Math.random().toString(36).slice(2, 6) + '-' + Math.random().toString(36).slice(2, 6);
  openOverlay(`<aside class="drawer" role="dialog" aria-modal="true"><div class="drawer-h"><h2>${isNew ? 'مستخدم جديد' : 'تعديل المستخدم'}</h2><button class="x" data-act="closeOv">✕</button></div><div class="drawer-b">
    <label class="field"><span>الاسم</span><input class="in" id="ufName" value="${esc(u.name || '')}" placeholder="مثال: أ. ريم — قسم الاتصالات" autofocus></label>
    ${isNew ? `<label class="field"><span>البريد الإلكتروني</span><input class="in" id="ufEmail" type="email" dir="ltr" placeholder="telecom@college.edu"></label>
    <label class="field"><span>كلمة المرور الأولى</span><input class="in" id="ufPw" dir="ltr" value="${pw}"><small>أرسلها للمستخدم، ويستطيع تغييرها لاحقاً من "نسيت كلمة المرور".</small></label>` : `<p class="small muted" dir="ltr" style="text-align:right">${esc(u.email)}</p>`}
    <label class="field"><span>الدور</span><select class="in" id="ufRole" data-on="ufRole"><option value="dept"${u.role === 'dept' && !isDeputy(u) ? ' selected' : ''}>رئيس قسم (يعدّل برنامج قسمه وامتحاناته فقط)</option><option value="deputy"${isDeputy(u) ? ' selected' : ''}>نائب رئيس قسم (صلاحيات رئيس القسم نفسها)</option><option value="affairs"${u.role === 'affairs' ? ' selected' : ''}>مدير الشؤون العلمية (ينسّق الامتحانات ويعتمدها، ويرى كل البرامج)</option><option value="admin"${u.role === 'admin' ? ' selected' : ''}>مدير (كل الصلاحيات)</option></select></label>
    <label class="field${u.role === 'dept' ? '' : ' hidden'}" id="ufDeptBox"><span>القسم</span><select class="in" id="ufDept">${opts(depts(), u.dept, d => d.name, d => d.id)}</select></label>
    </div><div class="drawer-f"><button class="btn primary" data-act="ufSave" data-id="${isNew ? '' : u.uid}">${isNew ? 'إنشاء الحساب' : 'حفظ'}</button></div></aside>`);
}
ACT.userNew = () => userForm(null);
ON.ufRole = el => $('ufDeptBox').classList.toggle('hidden', !['dept', 'deputy'].includes(el.value));
ACT.userEdit = el => userForm(USERS.find(u => u.uid === el.dataset.id));
ACT.ufSave = async el => {
  const name = $('ufName').value.trim(), pick = $('ufRole').value, role = pick === 'deputy' ? 'dept' : pick, title = pick === 'deputy' ? 'deputy' : '', dept = role === 'dept' ? $('ufDept').value : '';
  if (el.dataset.id) { await run(() => S.backend.setProfile(el.dataset.id, { name, role, title, dept }), 'تم حفظ المستخدم'); USERS = null; closeOverlay(); rerender(); return; }
  const email = $('ufEmail').value.trim().toLowerCase(), pw = $('ufPw').value;
  if (!email || !name) { toast('اكتب الاسم والبريد', true); return; }
  el.disabled = true;
  try {
    const nid = await S.backend.createUser(email, pw);
    await S.backend.setProfile(nid, { email, name, role, title, dept, active: true, createdAt: Date.now() });
    USERS = null; closeOverlay(); rerender();
    openOverlay(`<div class="modal"><h2>تم إنشاء الحساب</h2><p>أرسل هذه البيانات إلى ${esc(name)}:</p><div class="alert info" dir="ltr" style="text-align:left">${esc(location.href.split('#')[0])}<br>${esc(email)}<br>${esc(pw)}</div><div class="row end"><button class="btn" data-act="copyCred" data-t="${esc(`رابط النظام: ${location.href.split('#')[0]}\nالبريد: ${email}\nكلمة المرور: ${pw}`)}">نسخ</button><button class="btn primary" data-act="closeOv">تم</button></div></div>`, { center: true });
  } catch (e) { toast(S.errText(e), true); el.disabled = false; }
};
ACT.copyCred = el => copyText(el.dataset.t, 'تم نسخ بيانات الدخول');
ACT.userToggle = async el => { const u = USERS.find(x => x.uid === el.dataset.id); await run(() => S.backend.setProfile(u.uid, { active: !u.active }), u.active ? 'تم إيقاف الحساب' : 'تم تفعيل الحساب'); USERS = null; rerender(); };
ACT.userReset = el => run(() => S.backend.resetPassword(el.dataset.email), 'أُرسل رابط تعيين كلمة المرور إلى البريد');
export const resetUsersCache = () => { USERS = null; };

/* =================== الأقسام والسنوات =================== */
export function viewDepts() {
  const c = S.college; const used = id => S.sems.length && Object.keys(S.depts).includes(id) && (S.depts[id].sessions || []).length;
  return `<div class="page-head"><div><h1>الكلية والأقسام</h1><p>أسماء الأقسام وألوانها وسنوات الدراسة.</p></div></div>
    <div class="stack"><div class="card"><label class="field"><span>اسم الكلية</span><input class="in" value="${esc(c.name)}" data-on="colName"></label></div>
    <div class="card"><div class="card-h"><h2>الأقسام</h2><button class="btn sm" data-act="deptAdd">+ قسم</button></div><div class="scroll"><table class="data"><thead><tr><th>اللون</th><th>الاسم الكامل</th><th>الاسم المختصر</th><th>المعرّف</th><th></th></tr></thead><tbody>
      ${c.departments.map((d, i) => `<tr><td><input type="color" value="${esc(d.color)}" data-on="deptF" data-i="${i}" data-k="color" style="width:44px;height:36px;border:0;background:none"></td><td><input class="in" value="${esc(d.name)}" data-on="deptF" data-i="${i}" data-k="name"></td><td><input class="in" value="${esc(d.short || '')}" data-on="deptF" data-i="${i}" data-k="short"></td><td class="small muted" dir="ltr">${esc(d.id)}</td><td>${used(d.id) ? '<span class="small muted">فيه محاضرات</span>' : `<button class="btn sm danger" data-act="deptDel" data-i="${i}">حذف</button>`}</td></tr>`).join('')}
    </tbody></table></div></div>
    <div class="card"><label class="field"><span>سنوات الدراسة (افصل بينها بفاصلة)</span><input class="in" value="${esc(c.years.join('، '))}" data-on="colYears"></label><small class="muted">مثال: السنة الأولى، السنة الثانية، السنة الثالثة، السنة الرابعة، السنة الخامسة</small></div></div>`;
}
const saveCol = (patch, msg = 'تم الحفظ') => run(() => S.backend.saveCollege({ ...S.college, ...patch }), msg);
ON.colName = el => saveCol({ name: el.value.trim() || S.college.name });
/** يحسب استخدام شيء ما في كل الفصول، لا في الفصل المعروض فقط */
async function examsData() { try { return await Promise.all((await S.backend.listExams()).map(async e => ({ e, d: await S.backend.getExamDepts(e.id) }))); } catch (x) { if (x?.code === 'permission-denied') return []; throw x; } }
async function usedIn(test) { const out = [];
  // الامتحانات: كل قاعة في الامتحان تُعامل كمحاضرة عند الفحص
  for (const { e, d } of await examsData()) { const n = Object.entries(d).flatMap(([deptId, x]) => (x.items || []).filter(i => (i.rooms.length ? i.rooms : [{ id: '' }]).some(r => test({ year: i.year, deptId, room: r.id })))).length; if (n) out.push(`${e.name} (${n})`); } for (const s of S.sems) { const n = flatten(await loadDepts(s.id)).filter(test).length; if (n) out.push(`${s.name} (${n})`); } return out; }
ON.colYears = el => run(async () => {
  const old = S.college.years, ys = [...new Set(el.value.split(/[،,]/).map(x => x.trim()).filter(Boolean))];
  if (!ys.length || ys.join() === old.join()) { rerender(); return; }
  // تغيير الاسم في المكان نفسه = إعادة تسمية، فتُحدَّث المحاضرات والدفعات معها في كل الفصول
  const ren = {}, gone = [];
  old.forEach((y, i) => { if (ys.includes(y)) return; if (ys.length >= old.length && ys[i] && !old.includes(ys[i])) ren[y] = ys[i]; else gone.push(y); });
  if (gone.length) { const u = await usedIn(s => gone.includes(s.year)); if (u.length) { rerender(); throw new Error(`لا يمكن حذف ${gone.join('، ')}: فيها محاضرات في ${u.join('، ')}.`); } }
  if (Object.keys(ren).length) for (const sm of S.sems) {
    const map = {};
    for (const [id, d] of Object.entries(await loadDepts(sm.id))) {
      if (![...(d.sessions || []).map(s => s.year), ...Object.keys(d.cohorts || {})].some(y => ren[y])) continue;
      map[id] = { sessions: (d.sessions || []).map(s => ({ ...s, year: ren[s.year] || s.year })), cohorts: Object.fromEntries(Object.entries(d.cohorts || {}).map(([y, c]) => [ren[y] || y, c])) };
    }
    if (Object.keys(map).length) await S.backend.writeDepts(sm.id, map, myName());
  }
  if (Object.keys(ren).length) for (const { e, d } of await examsData()) {
    const map = {}; for (const [id, x] of Object.entries(d)) if (x.items.some(i => ren[i.year])) map[id] = { ...x, items: x.items.map(i => ({ ...i, year: ren[i.year] || i.year })) };
    if (Object.keys(map).length) await S.backend.writeExamDepts(e.id, map, myName());
  }
  await S.backend.saveCollege({ ...S.college, years: ys });
}, 'تم حفظ السنوات');
ON.deptF = el => { const ds = S.college.departments.map(d => ({ ...d })); const v = el.value.trim(); if (!v) { toast('لا يمكن ترك الحقل فارغاً', true); rerender(); return; } ds[+el.dataset.i][el.dataset.k] = v; saveCol({ departments: ds }); };
ACT.deptAdd = () => { const ds = [...S.college.departments, { id: 'd' + Date.now().toString(36), name: 'قسم جديد', short: 'جديد', color: '#475569' }]; saveCol({ departments: ds }, 'أُضيف قسم جديد، عدّل اسمه'); };
ACT.deptDel = async el => { const d = S.college.departments[+el.dataset.i]; const u = await run(() => usedIn(s => s.deptId === d.id)); if (u.length) { toast(`لا يمكن حذف القسم: فيه محاضرات في ${u.join('، ')}`, true); return; } if (!await confirmBox('حذف القسم', `حذف قسم «${esc(d.name)}»؟`, 'حذف')) return; saveCol({ departments: S.college.departments.filter(x => x.id !== d.id) }, 'تم حذف القسم'); };

/* =================== القاعات والمخابر =================== */
export function viewRoomCfg() {
  const bs = S.college.buildings || DEFAULT_BUILDINGS;
  const usage = {}; flatten(S.depts).forEach(s => { if (s.room) usage[s.room] = (usage[s.room] || 0) + 1; });
  return `<div class="page-head"><div><h1>القاعات والمخابر</h1><p>${S.rooms.length} مكاناً • حدّد سعة كل قاعة ليُنبّهك النظام عند تجاوزها ويقترح القاعة المناسبة.</p></div><button class="btn primary" data-act="roomAdd">+ قاعة أو مخبر</button></div>
    <div class="card" style="margin-bottom:14px"><div class="row" style="align-items:flex-end;gap:10px"><b>تعديل جماعي للسعة:</b>
      <label class="field"><span>المجموعة</span><select class="in" id="bulkGroup">${roomGroups().flatMap(g => g.parts.map(p => `<option value="${esc(p.key)}">${esc(g.title)} - ${esc(p.title)}</option>`)).join('')}</select></label>
      <label class="field"><span>السعة</span><input class="in num" type="number" min="0" id="bulkCap" style="max-width:110px"></label><button class="btn" data-act="bulkCap">تطبيق</button></div></div>
    ${roomGroups().map(g => `<div class="card" style="margin-bottom:14px"><h2 style="margin-bottom:8px">${esc(g.title)}</h2><div class="scroll"><table class="data"><thead><tr><th>الاسم</th><th>النوع</th><th>البناء</th><th>الطابق</th><th>السعة</th><th>الاستخدام</th><th></th></tr></thead><tbody>
      ${g.parts.flatMap(p => p.items).map(r => { const i = S.rooms.indexOf(r); return `<tr><td><input class="in" value="${esc(r.name)}" data-on="roomF" data-i="${i}" data-k="name"></td>
        <td><select class="in" data-on="roomF" data-i="${i}" data-k="type"><option value="room"${r.type === 'room' ? ' selected' : ''}>قاعة</option><option value="lab"${r.type === 'lab' ? ' selected' : ''}>مخبر / مرسم</option></select></td>
        <td><select class="in" data-on="roomF" data-i="${i}" data-k="building">${opts(bs, r.building, b => b.name, b => b.id)}</select></td>
        <td><select class="in" data-on="roomF" data-i="${i}" data-k="floor"${r.type === 'lab' ? ' disabled' : ''}>${opts([1, 2, 3, 4], r.floor || 1, floorName)}</select></td>
        <td><input class="in num" type="number" min="0" style="max-width:100px" value="${r.capacity || ''}" data-on="roomF" data-i="${i}" data-k="capacity"></td>
        <td class="small muted">${usage[r.id] || 0} محاضرة</td><td>${usage[r.id] ? '' : `<button class="btn sm danger" data-act="roomDel" data-i="${i}">حذف</button>`}</td></tr>`; }).join('')}
    </tbody></table></div></div>`).join('')}`;
}
const saveRooms = (rooms, msg = 'تم الحفظ') => run(() => S.backend.saveRooms(rooms), msg);
ON.roomF = el => { const rooms = S.rooms.map(r => ({ ...r })), r = rooms[+el.dataset.i], k = el.dataset.k; let v = el.value.trim(); if (k === 'name' && !v) { toast('اكتب اسم القاعة', true); rerender(); return; } if (['building', 'floor', 'capacity'].includes(k)) v = +v || 0; r[k] = v; if (k === 'type') r.floor = v === 'lab' ? 0 : (r.floor || 1); saveRooms(rooms); };
ACT.roomAdd = () => { const rooms = [...S.rooms, { id: 'X' + Date.now().toString(36), name: 'قاعة جديدة', type: 'room', building: 1, floor: 1, capacity: 50 }]; saveRooms(rooms, 'أُضيفت قاعة جديدة في آخر البناء الأول، عدّل بياناتها'); };
ACT.roomDel = async el => { const r = S.rooms[+el.dataset.i]; const u = await run(() => usedIn(s => s.room === r.id)); if (u.length) { toast(`لا يمكن حذف ${r.name}: مستخدمة في ${u.join('، ')}`, true); return; } if (!await confirmBox('حذف المكان', `حذف «${esc(r.name)}»؟`, 'حذف')) return; saveRooms(S.rooms.filter(x => x.id !== r.id), 'تم الحذف'); };
ACT.bulkCap = () => { const key = $('bulkGroup').value, cap = +$('bulkCap').value; if (!cap) { toast('اكتب السعة', true); return; } const p = roomGroups().flatMap(g => g.parts).find(p => p.key === key); const ids = new Set(p.items.map(r => r.id)); saveRooms(S.rooms.map(r => ids.has(r.id) ? { ...r, capacity: cap } : r), `تم تعديل سعة ${ids.size} أماكن`); };

/* =================== الاستيراد والتصدير =================== */
let PREVIEW = null;
export function viewData() {
  const sm = sem(); if (!sm) return '<div class="card empty">أنشئ فصلاً أولاً.</div>';
  return `<div class="page-head"><div><h1>الاستيراد والتصدير</h1><p>الفصل المستهدف: <b>${esc(sm.name)}</b></p></div></div>
    <div class="stack lg">
    <div class="grid2">
      <div class="card stack"><h2>استيراد برنامج جاهز</h2><p class="small muted">${LEGACY_LABEL}: ${LEGACY_ROWS.length} حصة لكل الأقسام، تُدمج الحصص المتتالية للمادة نفسها في محاضرة واحدة، وتُستخرج الفئات (ف1، ف2…) تلقائياً.</p><button class="btn" data-act="impLegacy">معاينة البرنامج الجاهز</button></div>
      <div class="card stack" id="dropZone"><h2>استيراد من ملف</h2><p class="small muted">Excel أو CSV من التطبيق القديم أو من القالب، أو JSON مستخرج بالذكاء الاصطناعي. الأعمدة المعروفة: اليوم، المحاضرة، السنة، القسم، المادة، الفئات، النوع، المدرّس، القاعة، المدة، مشتركة.</p>
        <div class="row"><label class="btn primary">اختيار ملف<input type="file" accept=".xlsx,.xls,.csv,.json" data-on="impFile" hidden></label><button class="btn" data-act="impTemplate">تحميل قالب فارغ</button></div></div>
    </div>
    <div id="impPreview">${previewHTML()}</div>
    <div class="card stack"><h2>تصدير</h2><p class="small muted">ملف Excel واحد فيه: البرنامج الكامل، التضاربات، إشغال كل يوم، الدفعات والفئات، والقاعات.</p><div class="row"><button class="btn primary" data-act="expAll">تصدير الفصل إلى Excel</button></div></div>
    <div class="card stack"><h2>تحويل ملف PDF جديد بالذكاء الاصطناعي</h2><p class="small muted">انسخ الأمر، وارفعه مع ملف PDF في أي أداة ذكاء اصطناعي (Claude أو غيره)، ثم احفظ الناتج كملف .json واستورده هنا.</p><button class="btn" data-act="copyPrompt">نسخ الأمر الجاهز</button></div>
    </div>`;
}
function previewHTML() {
  if (!PREVIEW) return '';
  const P = PREVIEW, rep = P.report;
  const total = Object.values(rep.depts).reduce((a, d) => a + d.sessions.length, 0);
  return `<div class="card stack" style="border:2px solid var(--brand-2)"><div class="card-h"><h2>معاينة: ${esc(P.source)}</h2><button class="x" data-act="impCancel">✕</button></div>
    <p><b>${total}</b> محاضرة في <b>${Object.keys(rep.depts).length}</b> أقسام.</p>
    <div class="scroll"><table class="data"><thead><tr><th>القسم</th><th>المحاضرات</th><th>السنوات</th><th>الفئات المكتشفة</th><th>الموجود حالياً</th></tr></thead><tbody>${Object.entries(rep.depts).map(([id, d]) => `<tr><td><b>${esc(deptName(id))}</b></td><td class="n">${d.sessions.length}</td><td class="small">${Object.keys(d.cohorts).map(y => y.replace('السنة ', '')).join('، ')}</td><td class="small">${Object.entries(d.cohorts).map(([y, c]) => c.groups.length ? y.replace('السنة ', '') + ': ' + c.groups.map(g => g.name).join('/') : '').filter(Boolean).join(' • ') || '—'}</td><td class="n">${(S.depts[id]?.sessions || []).length}</td></tr>`).join('')}</tbody></table></div>
    ${rep.skipped.length ? `<div class="alert warn">تُجوهلت ${rep.skipped.length} صفوف ناقصة أو غير مفهومة (أرقامها: ${esc(rep.skipped.slice(0, 20).join('، '))}${rep.skipped.length > 20 ? '…' : ''}).</div>` : ''}
    ${rep.unknownDepts.length ? `<div class="alert warn">أقسام غير معروفة تُجوهلت: ${rep.unknownDepts.map(esc).join('، ')}. أضفها من صفحة الأقسام ثم أعد الاستيراد.</div>` : ''}
    ${rep.unknownRooms.length ? `<div class="alert warn">أماكن غير موجودة في قائمة القاعات (ستُستورد بلا قاعة مع ملاحظة): ${rep.unknownRooms.map(esc).join('، ')}</div>` : ''}
    <div class="field"><span>طريقة الاستيراد</span><select class="in" id="impMode"><option value="replace">استبدال برامج الأقسام الموجودة في الملف (الأقسام الأخرى لا تتغيّر)</option><option value="merge">إضافة المحاضرات إلى البرامج الحالية</option></select></div>
    <div class="row"><button class="btn primary" data-act="impApply">استيراد إلى «${esc(sem().name)}»</button></div></div>`;
}
function setPreview(rows, source) {
  const sm = sem();
  const report = buildFromRows(rows, { departments: depts(), years: years(), rooms: S.rooms, sem: sm });
  PREVIEW = { report, source };
  const el = $('impPreview'); if (el) { el.innerHTML = previewHTML(); el.scrollIntoView({ behavior: 'smooth' }); }
}
ACT.impLegacy = () => setPreview(rowsFromLegacy(LEGACY_ROWS, years()), LEGACY_LABEL);
ACT.impCancel = () => { PREVIEW = null; $('impPreview').innerHTML = ''; };
ON.impFile = el => { const f = el.files[0]; el.value = ''; if (f) readImport(f); };
function readImport(f) {
  const name = f.name.toLowerCase(), r = new FileReader();
  r.onload = e => {
    try {
      if (name.endsWith('.json')) {
        let t = String(e.target.result).trim().replace(/^```(json)?/i, '').replace(/```$/, '');
        const j = JSON.parse(t); const arr = Array.isArray(j) ? j : (j.rows || j.schedule || []);
        setPreview(arr.map(o => ({ day: o.day ?? o['اليوم'], period: o.period ?? o.slot ?? o['المحاضرة'], year: o.year ?? o['السنة'], dept: o.dept ?? o['القسم'], subject: o.subject ?? o['المادة'], location: o.location ?? o.room ?? o['القاعة'], teacher: o.teacher ?? o['المدرّس'] ?? '', groups: o.groups ?? o['الفئات'], kind: o.kind ?? o['النوع'], len: o.len ?? o['المدة'], joint: o.joint ?? o['مشتركة'] })), f.name); return;
      }
      if (!window.XLSX) throw new Error('مكتبة Excel لم تُحمَّل');
      const wb = name.endsWith('.csv') ? XLSX.read(e.target.result, { type: 'string' }) : XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
      const sn = wb.SheetNames.includes('البرنامج') ? 'البرنامج' : wb.SheetNames[0];
      const rows = rowsFromSheet(XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: '' }));
      if (!rows) throw new Error('لم أجد صف العناوين (يجب أن يحتوي عمود "اليوم").');
      setPreview(rows, `${f.name} (ورقة ${sn})`);
    } catch (err) { toast('تعذّرت قراءة الملف: ' + err.message, true); }
  };
  if (name.endsWith('.xlsx') || name.endsWith('.xls')) r.readAsArrayBuffer(f); else r.readAsText(f, 'UTF-8');
}
export function bindDrop() {
  const dz = $('dropZone'); if (!dz) return;
  dz.addEventListener('dragover', e => { e.preventDefault(); dz.style.outline = '2px dashed var(--brand-2)'; });
  dz.addEventListener('dragleave', () => dz.style.outline = '');
  dz.addEventListener('drop', e => { e.preventDefault(); dz.style.outline = ''; const f = e.dataTransfer.files[0]; if (f) readImport(f); });
}
ACT.impApply = async () => {
  const mode = $('impMode').value, rep = PREVIEW.report, map = {};
  for (const [id, d] of Object.entries(rep.depts)) {
    const cur = S.depts[id] || { sessions: [], cohorts: {} };
    const cohorts = { ...(cur.cohorts || {}) };
    for (const [y, c] of Object.entries(d.cohorts)) { const ex = cohorts[y] || { students: 0, groups: [] }; const gs = [...(ex.groups || [])]; c.groups.forEach(g => { if (!gs.some(x => x.name === g.name)) gs.push(g); }); cohorts[y] = { ...ex, groups: gs }; }
    map[id] = { cohorts, sessions: mode === 'merge' ? [...(cur.sessions || []), ...d.sessions] : d.sessions };
  }
  if (mode === 'replace' && !await confirmBox('تأكيد الاستيراد', `سيُستبدل برنامج ${Object.keys(map).length} أقسام في «${esc(sem().name)}».`, 'استيراد', false)) return;
  await run(() => S.backend.writeDepts(S.semId, map, myName()), 'تم الاستيراد بنجاح');
  PREVIEW = null; location.hash = '#dash';
};
ACT.impTemplate = () => exportSemesterXlsx(true);
ACT.expAll = () => exportSemesterXlsx(false);
ACT.copyPrompt = () => copyText(`حوّل جدول برنامج المحاضرات الجامعي في ملف PDF المرفق إلى مصفوفة JSON فقط بلا أي نص آخر. كل محاضرة عنصر بهذا الشكل:
{"day":"الأحد","period":1,"year":"السنة الأولى","dept":"اتصالات","subject":"الدارات الإلكترونية","groups":"ف1","kind":"نظري","teacher":"","location":"15","len":1}
القواعد:
1. day من: السبت، الأحد، الاثنين، الثلاثاء، الأربعاء، الخميس.
2. period رقم الفترة/المحاضرة (1، 2، 3…).
3. year: "السنة الأولى" أو "السنة الثانية" أو "السنة الثالثة" أو "السنة الرابعة" حسب عنوان الصفحة؛ الصفحة بلا عنوان تتمة للسابقة.
4. dept اسم عمود القسم كما هو مكتوب.
5. groups: الفئات المذكورة في الخلية مثل "ف1" أو "ف1+ف2"، واتركها فارغة "" إذا كانت لكامل الدفعة، واحذفها من اسم المادة.
6. kind: "عملي" إذا كانت في مخبر أو مكتوب عملي، وإلا "نظري".
7. teacher: اسم المدرّس إن ذُكر، وإلا "".
8. location: رقم القاعة فقط مثل "14"، أو اسم المخبر كما هو مكتوب، أو "مخبر" إذا كُتبت كلمة مخبر وحدها، أو "" إذا لم يُذكر مكان.
9. الخلية التي تحتوي أكثر من محاضرة: كل محاضرة عنصر مستقل. الخلية الممتدة على أكثر من فترة: اكتبها مرة واحدة مع len بعدد الفترات.
10. تجاهل "مشروع تخرج". إذا كان الناتج طويلاً أعطني سنة واحدة ثم انتظر كلمة "التالي".`, 'تم نسخ الأمر');
