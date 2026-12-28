// الحالة المشتركة والأدوات العامة
import { esc } from './logic.js';

export const S = {
  backend: null, errText: e => e?.message || String(e),
  authUser: null, profile: null, authReady: false,
  college: null, rooms: [], configReady: false,
  sems: [], semId: null, depts: {}, deptsReady: false,
  route: 'dash', publicMode: false,
  ui: { deptId: null, year: null, group: '', progView: 'grid', day: null, slot: 0, roomView: 'map', ttMode: 'dept', ttYear: '', ttGroup: '', ttTeacher: '', ttRoom: '', ttDept: null },
  unsub: {}
};
export const ACT = {};    // معالجات النقر: data-act="name"
export const ON = {};     // معالجات التغيير: data-on="name"
export const $ = id => document.getElementById(id);
export { esc };

/* ---------- مساعدات البيانات ---------- */
/** قراءة برامج فصل مرة واحدة */
export const loadDepts = sid => S.backend.getDepts(sid);
/** كل من ليس مسؤول قسم يتصفح برامج كل الأقسام */
export const seesAll = () => !!S.profile && S.profile.role !== 'dept';
export const ROLES = { admin: 'مدير النظام', affairs: 'مدير الشؤون العلمية', dept: 'رئيس قسم' };
/** النائب يحمل دور القسم نفسه في قواعد الحماية، ويتميّز باللقب فقط، فصلاحياته مطابقة دائماً لرئيس القسم */
export const isDeputy = u => u?.role === 'dept' && u.title === 'deputy';
export const roleName = u => isDeputy(u) ? 'نائب رئيس قسم' : ROLES[u?.role] || '';
export const isAdmin = () => S.profile?.role === 'admin';
export const sem = () => S.sems.find(s => s.id === S.semId) || null;
export const depts = () => S.college?.departments || [];
export const years = () => S.college?.years || [];
export const deptById = id => depts().find(d => d.id === id);
export const deptName = id => deptById(id)?.short || deptById(id)?.name || id;
export const deptFull = id => deptById(id)?.name || deptName(id);
export const deptColor = id => deptById(id)?.color || '#0d5249';
export const roomById = id => S.rooms.find(r => r.id === id);
export const roomName = id => id ? (roomById(id)?.name || 'قاعة محذوفة') : 'بلا قاعة';
export const buildingName = b => (S.college?.buildings || []).find(x => x.id === b)?.name || (b ? 'البناء ' + b : 'مرافق أخرى');
export const floorName = f => ['المخابر', 'الطابق الأول', 'الطابق الثاني', 'الطابق الثالث', 'الطابق الرابع'][f] || 'الطابق ' + f;
export const ltr = t => '\u2066' + t + '\u2069';
export const slotLabel = (i, withTime = true) => { const sl = sem()?.slots?.[i]; return 'الفترة ' + (i + 1) + (withTime && sl ? ` (${ltr(sl.start + '–' + sl.end)})` : ''); };
export const slotTime = i => { const sl = sem()?.slots?.[i]; return sl ? ltr(`${sl.start}–${sl.end}`) : ''; };
export const STATUS = { draft: ['مسودة (للمدير فقط)', 'pill'], open: ['مفتوح لتعديل الأقسام', 'pill ok'], locked: ['مقفل للتعديل', 'pill warn'] };
export function canEditDept(deptId) {
  if (!S.profile?.active || !sem()) return false;
  if (isAdmin()) return true;
  return S.profile.role === 'dept' && S.profile.dept === deptId && sem().status === 'open';
}
export const myName = () => (S.profile?.name || S.authUser?.email || '') + (isDeputy(S.profile) ? ' (نائب)' : '');

/** مجموعات القاعات حسب البناء والطابق */
export function roomGroups() {
  const out = [];
  const bs = [...new Set(S.rooms.map(r => r.building))].sort((a, b) => (a || 99) - (b || 99));
  for (const b of bs) {
    const inB = S.rooms.filter(r => r.building === b);
    const parts = [];
    for (const f of [...new Set(inB.filter(r => r.type === 'room').map(r => r.floor))].sort()) parts.push({ key: b + '-' + f, title: floorName(f), items: inB.filter(r => r.type === 'room' && r.floor === f).sort(byRoom) });
    const labs = inB.filter(r => r.type === 'lab').sort(byRoom); if (labs.length) parts.push({ key: b + '-lab', title: 'المخابر', items: labs, lab: true });
    out.push({ b, title: buildingName(b), parts });
  }
  return out;
}
const byRoom = (a, b) => (parseInt(a.name.replace(/\D/g, '')) || 999) - (parseInt(b.name.replace(/\D/g, '')) || 999) || a.name.localeCompare(b.name, 'ar');

/* ---------- واجهة ---------- */
let toastT;
export function toast(msg, err = false, action = null) {
  const t = $('toast'); if (!t) return;
  t.textContent = msg; t.className = 'toast show' + (err ? ' err' : '');
  if (action) { const b = document.createElement('button'); b.className = 'toast-btn'; b.textContent = action.label; b.onclick = () => { t.className = 'toast'; action.fn(); }; t.append(b); }
  clearTimeout(toastT); toastT = setTimeout(() => t.className = 'toast', action ? 8000 : err ? 5200 : 3200);
}
export function openOverlay(html, { center = false, onClose } = {}) {
  const again = !!$('overlay'); closeOverlay(); // إعادة رسم نافذة مفتوحة لا تعيد حركة الفتح
  const o = document.createElement('div'); o.className = 'overlay' + (center ? ' center' : '') + (again ? '' : ' open'); o.id = 'overlay';
  o.innerHTML = html; document.body.appendChild(o);
  o.addEventListener('click', e => { if (e.target === o) closeOverlay(); });
  o._onClose = onClose;
  const f = o.querySelector('[autofocus]'); if (f) f.focus();
  return o;
}
export function closeOverlay() { const o = $('overlay'); if (o) { o._onClose?.(); o.remove(); } }
export function confirmBox(title, body, okLabel = 'تأكيد', danger = true) {
  return new Promise(res => {
    openOverlay(`<div class="modal" role="dialog" aria-modal="true"><h2>${esc(title)}</h2><p>${body}</p><div class="row end"><button class="btn" data-act="cfNo">إلغاء</button><button class="btn ${danger ? 'danger' : 'primary'}" data-act="cfYes" autofocus>${esc(okLabel)}</button></div></div>`, { center: true, onClose: () => res(false) });
    ACT.cfYes = () => { const o = $('overlay'); o._onClose = null; o.remove(); res(true); };
    ACT.cfNo = () => closeOverlay();
  });
}
export async function run(fn, okMsg) {
  try { const r = await fn(); if (okMsg) toast(okMsg); return r; }
  catch (e) { console.error(e); toast(S.errText(e), true); throw e; }
}
export const fmtTime = t => { if (!t) return ''; const d = t.toDate ? t.toDate() : new Date(t); return isNaN(d) ? '' : d.toLocaleString('ar', { dateStyle: 'medium', timeStyle: 'short' }); };

/* ---------- الملفات ---------- */
let downloadsCap = null;
if (window.claude && typeof window.claude.use === 'function') window.claude.use('downloads').then(x => downloadsCap = x).catch(() => {});
export async function saveFile(name, data) {
  if (downloadsCap) {
    try { await downloadsCap.save({ filename: name, data }); toast('تم حفظ الملف: ' + name); return; }
    catch (e) { if (e?.code === 'declined') return; }
  }
  const blob = data instanceof Blob ? data : new Blob([data]);
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast('تم تجهيز الملف: ' + name);
}
export async function copyText(t, msg = 'تم النسخ') {
  try { await navigator.clipboard.writeText(t); toast(msg); }
  catch (e) { const a = document.createElement('textarea'); a.value = t; a.style.position = 'fixed'; a.style.opacity = '0'; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); toast(msg); } catch (_) { toast('تعذّر النسخ', true); } a.remove(); }
}
export const opts = (arr, v, label = x => x, val = x => x) => arr.map(x => `<option value="${esc(val(x))}"${String(val(x)) === String(v) ? ' selected' : ''}>${esc(label(x))}</option>`).join('');
export const ICON = {
  exams: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 3h9l4 4v14H6z"/><path d="M9 12l2 2 4-4M9 18h6"/></svg>',
  dash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
  program: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 4v17M3 14h18"/></svg>',
  cohorts: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><circle cx="17.5" cy="9" r="2.5"/><path d="M16 14.6c2.6.1 4.6 1.8 5.4 4.9"/></svg>',
  rooms: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 21V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v16M2 21h20M9 7h1M14 7h1M9 11h1M14 11h1M10 21v-5h4v5"/></svg>',
  tables: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="7" rx="1"/></svg>',
  sems: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.2-6 8-6s7 2 8 6"/></svg>',
  depts: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10 12 4l9 6M5 10v9M19 10v9M9 10v9M15 10v9M3 21h18"/></svg>',
  roomcfg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></svg>',
  data: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>'
};
export const LOGO = '<svg class="logo" viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="10" fill="#127566"/><g fill="#e3f1ee"><rect x="8" y="8" width="7" height="7" rx="1.5"/><rect x="16.5" y="8" width="7" height="7" rx="1.5"/><rect x="25" y="8" width="7" height="7" rx="1.5"/><rect x="8" y="16.5" width="7" height="7" rx="1.5"/><rect x="25" y="16.5" width="7" height="7" rx="1.5"/><rect x="8" y="25" width="7" height="7" rx="1.5"/><rect x="16.5" y="25" width="7" height="7" rx="1.5"/><rect x="25" y="25" width="7" height="7" rx="1.5"/></g><rect x="16.5" y="16.5" width="7" height="7" rx="1.5" fill="#e0613f"/></svg>';
