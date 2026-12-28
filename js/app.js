// نقطة التشغيل: اختيار الخادم، الدخول، الهيكل، التنقل
import { FIREBASE_CONFIG, OWNER_EMAIL } from './config.js';
import { S, ACT, ON, $, esc, sem, isAdmin, deptName, STATUS, toast, openOverlay, closeOverlay, run, ICON, LOGO, opts, ROLES } from './core.js';
import { viewDash, viewProgram, viewCohorts, viewRooms, viewTables } from './pages.js';
import { themeBtn, transition, markNow, nowSlot } from './theme.js';
import { studentWeek, loadMe } from './student.js';
import { viewExams, publicExams, ensureExams, resetExams, examsNow, activeExams } from './exams.js';
import { viewSetup, viewSems, viewUsers, viewDepts, viewRoomCfg, viewData, bindDrop, resetUsersCache } from './admin.js';

const app = $('app');
const ROUTES = {
  dash: ['لوحة المتابعة', viewDash], program: ['برنامج القسم', viewProgram], cohorts: ['الدفعات والفئات', viewCohorts], rooms: ['إشغال القاعات', viewRooms], tables: ['الجداول والطباعة', viewTables], exams: ['الامتحانات', viewExams],
  sems: ['الفصول الدراسية', viewSems, 1], users: ['المستخدمون', viewUsers, 1], depts: ['الكلية والأقسام', viewDepts, 1], roomcfg: ['القاعات والمخابر', viewRoomCfg, 1], data: ['الاستيراد والتصدير', viewData, 1]
};

/* ---------- التشغيل ---------- */
async function boot() {
  if (FIREBASE_CONFIG.apiKey) {
    const m = await import('./backend-firebase.js');
    S.backend = m.createFirebaseBackend(FIREBASE_CONFIG); S.errText = m.errText;
  } else {
    const m = await import('./backend-demo.js');
    S.backend = m.createDemoBackend(); S.errText = m.demoErrText; S.demoUsers = m.DEMO_USERS;
    document.body.insertAdjacentHTML('afterbegin', `<div class="demo-banner">وضع التجربة: البيانات محفوظة في متصفحك فقط، ولم يُربط النظام بـ Firebase بعد. <button class="btn sm ghost" data-act="demoReset">إعادة بيانات التجربة</button></div>`);
  }
  S.backend.onAuth(onAuth);
  window.addEventListener('hashchange', () => { S.route = (location.hash.slice(1) || 'dash'); if (readPublicHash() && !S.authUser) { S.publicMode = true; switchSem(); } else transition(() => { render(true); scrollTo(0, 0); }); });
  S.route = location.hash.slice(1) || 'dash'; readPublicHash();
  render();
}
/** رابط الطلاب: #public/telecom/2 للأسبوعي، و #exams-public/telecom/2 للامتحانات */
function readPublicHash() {
  const [p, dept, y] = decodeURIComponent(location.hash.slice(1)).split('/'); if (p === 'exams-public') { S.pubTab = 'exams'; S.publicExWant = dept ? { dept, year: +y || 0 } : null; return true; }
  if (p !== 'public') return false; S.pubTab = 'week';
  S.publicWant = dept ? { dept, year: +y || 0 } : null; return true;
}
function applyPublicWant() {
  const w = S.publicWant; if (!w || !S.college || !S.deptsReady) return;
  S.ui.ttMode = 'dept'; S.ui.ttDept = w.dept; S.ui.ttYear = S.college.years[w.year - 1] || ''; S.ui.ttGroup = ''; S.publicWant = null;
}
ACT.demoReset = () => S.backend.reset();

async function onAuth(u) {
  Object.values(S.unsub).forEach(f => typeof f === 'function' && f()); S.unsub = {};
  S.authUser = u; S.profile = null; S.configReady = false; S.deptsReady = false; S.sems = []; S.depts = {}; S.meDone = false; resetUsersCache(); resetExams();
  if (!u) { S.authReady = true; S.publicMode = /^#(exams-)?public/.test(location.hash); startPublic(); render(); return; }
  try {
    let p = await S.backend.getProfile(u.uid);
    if (!p && u.email === OWNER_EMAIL.toLowerCase() && S.backend.mode === 'firebase') {
      p = { email: u.email, name: 'مالك النظام', role: 'admin', dept: '', active: true, createdAt: Date.now() };
      await S.backend.setProfile(u.uid, p);
    }
    S.profile = p;
  } catch (e) { console.error(e); toast(S.errText(e), true); }
  S.authReady = true;
  if (!S.profile || !S.profile.active) { render(); return; }
  S.unsub.config = S.backend.watchConfig(({ college, rooms }) => {
    S.college = college; S.rooms = rooms || []; S.configReady = true;
    pickDefaultSem(); switchSem();
  }, err);
  S.unsub.sems = S.backend.watchSemesters(list => {
    S.sems = isAdmin() ? list : list.filter(s => s.status !== 'draft');
    pickDefaultSem(); switchSem();
  }, err);
}
/** الفصل الحالي هو الافتراضي مهما كان ترتيب وصول البيانات، ما لم يختر المستخدم غيره */
function pickDefaultSem() {
  if (!S.sems.length || !S.college) return;
  if (S.semPicked && S.sems.some(s => s.id === S.semId)) return;
  const cur = S.sems.find(s => s.id === S.college.currentSemester);
  if (cur || !S.sems.some(s => s.id === S.semId)) S.semId = (cur || S.sems.find(s => s.status === 'open') || S.sems[0]).id;
}
const err = e => { console.error(e); toast(S.errText(e), true); };
function switchSem() {
  if (S.unsub.depts && S.unsub.deptsSem === S.semId) { render(); return; }
  S.unsub.depts?.(); S.depts = {}; S.deptsReady = false; S.unsub.deptsSem = S.semId;
  if (S.semId) S.unsub.depts = S.backend.watchDepts(S.semId, d => { S.depts = d; S.deptsReady = true; render(); }, err);
  else S.deptsReady = true;
  render();
}
window.__switchSem = switchSem;

/* ---------- العرض العام للطلاب (بلا تسجيل دخول) ---------- */
let PUB = { sems: [], ready: false };
function startPublic() {
  S.unsub.pubCfg = S.backend.watchConfig(({ college, rooms }) => { S.college = college; S.rooms = rooms || []; S.configReady = true; pickDefaultSem(); if (S.publicMode) switchSem(); else render(); }, () => { S.configReady = true; render(); });
  S.unsub.pub = S.backend.watchPublished(list => {
    PUB = { sems: list, ready: true };
    S.sems = list; pickDefaultSem(); if (S.publicMode) switchSem(); else render();
  }, () => { PUB.ready = true; render(); });
  ensureExams(true);
}
ACT.pubTab = el => { S.pubTab = el.dataset.v; history.replaceState(null, '', el.dataset.v === 'exams' ? '#exams-public' : '#public'); render(true); };
ACT.goPublic = () => { S.pubTab = PUB.sems.length && !activeExams().length ? 'week' : 'exams'; S.publicMode = true; history.replaceState(null, '', '#public'); switchSem(); };
ACT.goLogin = () => { S.publicMode = false; history.replaceState(null, '', location.pathname); render(); };

/* ---------- الرسم ---------- */
// التحديث الحي يعيد رسم الصفحة: نحفظ ما يكتبه المستخدم وموضع التمرير حتى لا يضيعا
const fieldKey = el => el.id ? '#' + CSS.escape(el.id) : el.dataset?.on ? `[data-on="${el.dataset.on}"]` + ['i', 'k', 'y'].filter(k => el.dataset[k] != null).map(k => `[data-${k}="${CSS.escape(el.dataset[k])}"]`).join('') : '';
function render(fresh = false) {
  if (S.dragging) { S.renderLater = true; return; } // لا نبدّل الشبكة تحت يد المستخدم
  const f = document.activeElement, inApp = !fresh && f && app.contains(f) && /^(INPUT|SELECT)$/.test(f.tagName);
  const keep = inApp ? { key: fieldKey(f), v: f.value, a: f.type === 'text' ? f.selectionStart : null } : null;
  const login = [$('lgEmail')?.value, $('lgPw')?.value], sx = [...app.querySelectorAll('.scroll')].map(x => x.scrollLeft), y = scrollY;
  const typed = keep && f.defaultValue !== undefined && f.type !== 'checkbox' && f.value !== f.defaultValue;
  if (typed) f.dataset.stale = '1';
  draw(); markNow(); entrance();
  if (fresh) return;
  if ($('lgEmail') && login[0]) $('lgEmail').value = login[0];
  if ($('lgPw') && login[1]) $('lgPw').value = login[1];
  app.querySelectorAll('.scroll').forEach((x, i) => { if (sx[i]) x.scrollLeft = sx[i]; });
  if (keep?.key) { const n = app.querySelector(keep.key); if (n && n.tagName === f.tagName) { if (typed) { n.value = keep.v; n.dataset.restored = '1'; } n.focus({ preventScroll: true }); if (keep.a != null) try { n.setSelectionRange(keep.a, keep.a); } catch (e) {} } }
  if (scrollY !== y) scrollTo(0, y);
}
// الشبكة تمتلئ يوماً بعد يوم عند فتح صفحة جديدة فقط، لا عند كل تحديث حي
let lastView = '', lastNow = '';
function entrance() {
  const m = app.querySelector('main'), v = [S.authUser?.uid, S.route, S.semId, S.ui.exTab, S.pubTab, S.publicMode].join('|');
  if (!m || m.querySelector('.loader') || v === lastView) return;
  lastView = v; m.classList.add('enter');
  m.querySelectorAll('.tt tbody').forEach(b => [...b.rows].forEach((r, i) => r.style.setProperty('--row', Math.min(i, 14))));
}
setInterval(() => { const k = JSON.stringify(nowSlot(sem())) + (S.authUser ? examsNow(false)?.key || '' : ''); if (k !== lastNow) { const first = !lastNow; lastNow = k; if (!first) render(); } markNow(); }, 30000);
function draw() {
  closeIfStale();
  if (!S.authReady) { app.innerHTML = '<div class="loader">جارٍ التحميل…</div>'; return; }
  if (!S.authUser) { app.innerHTML = S.publicMode ? publicView() : loginView(); return; }
  if (!S.profile || !S.profile.active) { app.innerHTML = blockedView(); return; }
  if (!S.configReady) { app.innerHTML = shell('<div class="loader">جارٍ تحميل البيانات…</div>'); return; }
  if (!S.college) { app.innerHTML = shell(isAdmin() ? viewSetup() : '<div class="card empty">لم يُعدّ المدير النظام بعد.</div>', true); return; }
  let r = ROUTES[S.route] ? S.route : 'dash';
  if (ROUTES[r][2] && !isAdmin()) r = 'dash';
  const needsDepts = !['exams', 'sems', 'users', 'depts', 'roomcfg'].includes(r);
  const body = needsDepts && S.semId && !S.deptsReady ? '<div class="loader">جارٍ تحميل البرامج…</div>' : ROUTES[r][1]();
  app.innerHTML = shell(body, false, r);
  document.title = ROUTES[r][0] + ' • ' + (S.college?.name || 'جدولة القاعات');
  if (r === 'data') bindDrop();
}
window.__render = () => render();
function closeIfStale() { /* تبقى النافذة المفتوحة كما هي أثناء التحديث الحي */ }

function shell(body, bare = false, route = '') {
  const p = S.profile, sm = sem();
  const nav = bare ? '' : `<nav class="nav" aria-label="التنقل">
    ${Object.entries(ROUTES).filter(([, v]) => !v[2]).map(([k, v]) => `<a href="#${k}" class="${route === k ? 'on' : ''}">${ICON[k]}<span>${k === 'program' && isAdmin() ? 'برامج الأقسام' : v[0]}</span></a>`).join('')}
    ${isAdmin() ? `<div class="sep"></div><div class="lbl">الإدارة</div>${Object.entries(ROUTES).filter(([, v]) => v[2]).map(([k, v]) => `<a href="#${k}" class="${route === k ? 'on' : ''}">${ICON[k]}<span>${v[0]}</span></a>`).join('')}` : ''}
  </nav>`;
  return `<header class="topbar"><div class="topbar-in">
    <a class="brand" href="#dash">${LOGO}<div><b>جدولة</b><span>${esc(S.college?.name || 'نظام إدارة القاعات والبرامج')}</span></div></a>
    <div class="spacer"></div>
    ${S.sems.length ? `<label class="sem-pick"><span class="tiny">الفصل</span><select data-on="pickSem" aria-label="الفصل الدراسي">${S.sems.map(s => `<option value="${s.id}"${s.id === S.semId ? ' selected' : ''}>${esc(s.name)}${s.status === 'draft' ? ' (مسودة)' : ''}</option>`).join('')}</select></label>` : ''}
    ${themeBtn()}
    <div class="user-chip"><div class="av">${esc((p.name || p.email || '؟').trim().charAt(0))}</div><div><b>${esc(p.name || '')}</b><div class="tiny" style="color:var(--bar-ink)">${p.role === 'dept' ? 'قسم ' + esc(deptName(p.dept)) : ROLES[p.role] || ''}</div></div>
      <button class="btn sm ghost" style="color:#fff" data-act="logout">خروج</button></div>
  </div></header>
  <div class="layout${bare ? '" style="grid-template-columns:minmax(0,1fr)' : ''}">${nav}<main id="main">${body}</main></div>`;
}
ON.pickSem = el => { S.semPicked = true; S.semId = el.value; switchSem(); };
ACT.logout = () => S.backend.signOut();

function blockedView() {
  return `<div class="auth-form" style="min-height:100vh"><div class="card"><h2>لا يمكن الدخول بعد</h2><p class="muted">${S.profile ? 'هذا الحساب موقوف. تواصل مع مدير النظام.' : 'حسابك موجود لكن لم يُربط بأي صلاحية. اطلب من مدير النظام إضافتك من صفحة "المستخدمون".'}</p><p class="small muted" dir="ltr" style="text-align:right">${esc(S.authUser.email)}</p><button class="btn" data-act="logout">تسجيل الخروج</button></div></div>`;
}

function loginView() {
  const demo = S.backend.mode === 'demo';
  return `<div class="auth-wrap">
    <section class="auth-art"><div class="row between"><div class="brand">${LOGO}<div><b>جدولة</b><span>${esc(S.college?.name || 'نظام إدارة القاعات والبرامج الدراسية')}</span></div></div>${themeBtn()}</div>
      <div><h1>برنامج الكلية كلّه في شبكة واحدة، بلا تضارب.</h1><p style="margin-top:10px">كل قسم يُدخل برنامجه الأسبوعي، والنظام يمنع حجز القاعة نفسها مرتين، ويمنع تعارض محاضرات الطلاب، وينبّه إلى انشغال المدرّس وسعة القاعة.</p></div>
      ${boardArt()}
      ${PUB.sems.length || S.exams?.length ? `<button class="btn" style="align-self:flex-start" data-act="goPublic">عرض الجداول المنشورة للطلاب</button>` : '<span></span>'}
    </section>
    <section class="auth-form"><form class="card" id="loginForm" data-act-submit="login">
      <h2>تسجيل الدخول</h2>
      <label class="field"><span>البريد الإلكتروني</span><input class="in" type="email" id="lgEmail" dir="ltr" autocomplete="username" required autofocus></label>
      <label class="field"><span>كلمة المرور</span><input class="in" type="password" id="lgPw" dir="ltr" autocomplete="current-password" required></label>
      <button class="btn primary" type="submit" id="lgBtn">دخول</button>
      ${demo ? `<div class="alert info small"><b>حسابات التجربة</b> (كلمة المرور demo1234):<div class="stack" style="gap:6px;margin-top:6px">${S.demoUsers.map(u => `<button type="button" class="btn sm" data-act="demoLogin" data-e="${u.email}">${esc(u.name)}</button>`).join('')}</div></div>`
        : `<div class="row between small"><button type="button" class="btn ghost sm" data-act="forgot">نسيت كلمة المرور؟</button>${S.configReady && !S.college ? '<button type="button" class="btn ghost sm" data-act="ownerSignup">مالك النظام: إنشاء الحساب الأول</button>' : ''}</div>${S.college ? '<p class="tiny muted">الحسابات ينشئها مدير النظام فقط. الطلاب لا يحتاجون إلى حساب.</p>' : ''}`}
    </form></section></div>`;
}
function boardArt() {
  const cols = ['#127566', '#e0613f', '#7c3aed', '#0891b2', '#d97706', '#65a30d'];
  let cells = '';
  for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) { const k = (r * 7 + c * 3) % 9; if (k < 5) cells += `<rect x="${62 + c * 96}" y="${44 + r * 58}" width="88" height="50" rx="8" fill="${cols[(r + c) % cols.length]}" opacity="${k === 0 ? 1 : .55}"/>${k === 0 ? `<rect x="${70 + c * 96}" y="${54 + r * 58}" width="54" height="6" rx="3" fill="#fff"/><rect x="${70 + c * 96}" y="${66 + r * 58}" width="36" height="5" rx="2.5" fill="#fff" opacity=".7"/>` : ''}`; }
  return `<svg class="board" viewBox="0 0 560 340" aria-hidden="true"><rect x="0" y="0" width="560" height="340" rx="18" fill="#0d4a42"/><rect x="0" y="0" width="560" height="34" rx="18" fill="#127566"/>${[0, 1, 2, 3, 4].map(i => `<rect x="${8}" y="${44 + i * 58}" width="46" height="50" rx="8" fill="#e3f1ee" opacity=".18"/>`).join('')}${cells}<circle cx="${62 + 2 * 96 + 80}" cy="${44 + 2 * 58 + 8}" r="12" fill="#fff"/><path d="M${62 + 2 * 96 + 74} ${44 + 2 * 58 + 8}l4 4 7-8" stroke="#13774a" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`;
}
ACT.demoLogin = el => { $('lgEmail').value = el.dataset.e; $('lgPw').value = 'demo1234'; doLogin(); };
async function doLogin() {
  const b = $('lgBtn'); b.disabled = true; b.textContent = 'جارٍ الدخول…';
  try { await S.backend.signIn($('lgEmail').value, $('lgPw').value); location.hash = '#dash'; }
  catch (e) { toast(S.errText(e), true); b.disabled = false; b.textContent = 'دخول'; }
}
ACT.forgot = async () => { const e = $('lgEmail').value.trim(); if (!e) { toast('اكتب بريدك الإلكتروني أولاً', true); return; } await run(() => S.backend.resetPassword(e), 'أُرسل رابط تعيين كلمة المرور إلى بريدك'); };
ACT.ownerSignup = () => !S.college && openOverlay(`<form class="modal" data-act-submit="ownerCreate"><h2>إنشاء حساب مالك النظام</h2><p class="small muted">هذا لأول مرة فقط، وبالبريد المكتوب في ملف الإعدادات. بعدها يضيف المالك باقي المستخدمين من داخل النظام.</p>
  <label class="field"><span>البريد</span><input class="in" id="owEmail" dir="ltr" value="${esc(OWNER_EMAIL)}" readonly></label>
  <label class="field"><span>كلمة المرور (8 أحرف على الأقل)</span><input class="in" type="password" id="owPw" dir="ltr" minlength="8" required autofocus></label>
  <div class="row end"><button type="button" class="btn" data-act="closeOv">إلغاء</button><button class="btn primary" type="submit">إنشاء</button></div></form>`, { center: true });
ACT.closeOv = () => closeOverlay();

function publicView() {
  loadMe(); applyPublicWant();
  const sm = sem();
  return `<header class="topbar"><div class="topbar-in"><a class="brand" href="#">${LOGO}<div><b>جدولة</b><span>${esc(S.college?.name || '')}</span></div></a><div class="spacer"></div>
    ${PUB.sems.length > 1 && S.pubTab !== 'exams' ? `<label class="sem-pick"><select data-on="pickSem">${opts(PUB.sems, S.semId, s => s.name, s => s.id)}</select></label>` : ''}
    ${themeBtn()}<button class="btn sm" data-act="goLogin">دخول الموظفين</button></div></header>
    <div class="layout" style="grid-template-columns:minmax(0,1fr)"><main>${S.exams?.length || S.pubTab === 'exams' ? `<div class="seg" style="margin-bottom:14px"><button class="${S.pubTab !== 'exams' ? 'on' : ''}" data-act="pubTab" data-v="week">البرنامج الأسبوعي</button><button class="${S.pubTab === 'exams' ? 'on' : ''}" data-act="pubTab" data-v="exams">الامتحانات</button></div>` : ''}${S.pubTab === 'exams' ? publicExams() : !sm ? '<div class="card empty">لا توجد جداول منشورة حالياً.</div>' : !S.deptsReady ? '<div class="loader">جارٍ التحميل…</div>' : studentWeek(activeExams().length > 0)}</main></div>`;
}

/* ---------- تفويض الأحداث ---------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el || el.tagName === 'FORM') return;
  const f = ACT[el.dataset.act]; if (!f) return;
  if (el.tagName === 'A') e.preventDefault();
  f(el, e);
});
document.addEventListener('change', e => { const el = e.target.closest('[data-on]'); if (el?.dataset.stale) return; if (el) delete el.dataset.restored; if (el && ON[el.dataset.on]) ON[el.dataset.on](el, e); });
// قيمة أُعيدت بعد تحديث حي: المتصفح لا يُطلق change وحده عند مغادرة الحقل
document.addEventListener('focusout', e => { const el = e.target; if (el.dataset?.restored && !el.dataset.stale && el.value !== el.defaultValue) el.dispatchEvent(new Event('change', { bubbles: true })); });
// محرر المحاضرة: الفحص وزر الحفظ يتحدثان أثناء الكتابة
document.addEventListener('input', e => { const el = e.target; if (['ed', 'ex', 'exR'].includes(el.dataset?.on) && el.tagName === 'INPUT' && el.type !== 'checkbox') ON[el.dataset.on](el, e); });
document.addEventListener('submit', e => {
  const f = e.target; e.preventDefault();
  if (f.id === 'loginForm') return doLogin();
  if (f.dataset.actSubmit === 'ownerCreate') {
    const pw = $('owPw').value;
    run(async () => { await S.backend.signUpOwner(OWNER_EMAIL, pw); closeOverlay(); }, 'تم إنشاء حساب المالك');
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeOverlay(); });

boot().catch(e => { console.error(e); app.innerHTML = `<div class="loader"><div class="alert err">تعذّر تشغيل النظام: ${esc(e.message)}</div></div>`; });
