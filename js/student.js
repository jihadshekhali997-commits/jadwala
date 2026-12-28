// صفحة الطالب: محاضرات يوم واحد كقائمة تناسب الهاتف، مع حفظ القسم والسنة على جهازه
import { S, ACT, ON, esc, sem, depts, years, deptFull, deptColor, roomName, ltr, opts } from './core.js';
import { groupLabel } from './logic.js';
import { nowSlot, WD, mins } from './theme.js';
import { viewTables } from './pages.js';
const KEY = 'jadwala_me', U = () => S.ui, rerender = () => window.__render();
/** آخر قسم وسنة اختارهما الطالب، إلا إذا فتح رابطاً يحدد غيرهما */
export function loadMe() {
  if (S.meDone || !S.college) return; S.meDone = true; let m = null;
  try { m = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* لا شيء محفوظ */ }
  const u = U(); u.pubView ||= innerWidth <= 760 ? 'day' : 'week';
  if (!m || !depts().some(d => d.id === m.d)) return;
  if (!S.publicWant) { u.ttDept = m.d; u.ttYear = m.y || ''; u.ttGroup = m.g || ''; }
  if (!S.publicExWant) { u.exDept = m.d; u.exYear = m.y || ''; }
}
export function saveMe(d, y, g = '') { try { localStorage.setItem(KEY, JSON.stringify({ d, y, g })); } catch (e) { /* يعمل بلا حفظ */ } }

export function studentWeek(examsOn) {
  const u = U(), sm = sem();
  const note = examsOn ? '<div class="alert warn row between" style="margin-bottom:14px"><span>الامتحانات جارية، والمحاضرات الأسبوعية متوقفة.</span><button class="btn sm" data-act="pubTab" data-v="exams">عرض برنامج الامتحانات</button></div>' : '';
  const seg = `<div class="seg" style="margin-bottom:14px"><button class="${u.pubView === 'day' ? 'on' : ''}" data-act="pubView" data-v="day">يوم بيوم</button><button class="${u.pubView !== 'day' ? 'on' : ''}" data-act="pubView" data-v="week">الأسبوع كاملاً</button></div>`;
  if (u.pubView !== 'day') return note + seg + viewTables(true);
  const has = depts().filter(d => S.depts[d.id]?.sessions?.length); if (!has.length) return '<div class="card empty">لا توجد جداول منشورة حالياً.</div>';
  if (!has.some(d => d.id === u.ttDept)) u.ttDept = has[0].id;
  const all = S.depts[u.ttDept].sessions, ys = years().filter(y => all.some(s => s.year === y)); if (!ys.includes(u.ttYear)) u.ttYear = '';
  const gs = [...new Set(all.filter(s => s.year === u.ttYear).flatMap(s => s.groups || []))].sort((a, b) => a.localeCompare(b, 'ar', { numeric: true })); if (!gs.includes(u.ttGroup)) u.ttGroup = '';
  const now = nowSlot(sm), d = new Date(), today = WD[d.getDay()], tom = WD[(d.getDay() + 1) % 7], t = d.getHours() * 60 + d.getMinutes();
  if (!sm.days.includes(u.pubDay)) u.pubDay = now?.day || sm.days[0];
  const list = all.filter(s => s.year === u.ttYear && s.day === u.pubDay && s.slot < sm.slots.length && (!u.ttGroup || !s.groups?.length || s.groups.includes(u.ttGroup))).sort((a, b) => a.slot - b.slot);
  let prev = null;
  const rows = list.map(s => {
    const end = Math.min(s.slot + (s.len || 1), sm.slots.length) - 1, a = sm.slots[s.slot].start, b = sm.slots[end].end;
    const live = !examsOn && u.pubDay === today && mins(a) <= t && t < mins(b), past = !examsOn && u.pubDay === today && t >= mins(b);
    const gap = prev !== null && s.slot > prev + 1 ? `<div class="gap">فراغ ${s.slot - prev - 1 === 1 ? 'فترة واحدة' : s.slot - prev - 1 === 2 ? 'فترتين' : s.slot - prev - 1 + ' فترات'}</div>` : ''; prev = Math.max(prev ?? -1, end);
    return `${gap}<div class="lec${live ? ' live' : past ? ' past' : ''}" style="--c:${esc(deptColor(u.ttDept))}"><div class="lec-t"><b>${ltr(a)}</b><span>${ltr(b)}</span></div><div class="lec-b"><b>${esc(s.subject)}</b><span class="lec-r">${esc(s.room ? roomName(s.room) : 'لم تُحدَّد القاعة')}</span><span class="small muted">${[s.kind === 'lab' ? 'عملي' : '', esc(groupLabel(s)), esc(s.teacher || ''), esc(s.note || '')].filter(Boolean).join('، ')}</span></div>${live ? '<span class="pill brand">الآن</span>' : ''}</div>`;
  }).join('');
  return `${note}${seg}<div class="page-head" style="margin-bottom:12px"><div><h1>${u.pubDay === today ? 'محاضرات اليوم' : u.pubDay === tom ? 'محاضرات الغد' : 'محاضرات ' + esc(u.pubDay)}</h1><p>قسم ${esc(deptFull(u.ttDept))}${u.ttYear ? '، ' + esc(u.ttYear) : ''}${u.ttGroup ? '، ' + esc(u.ttGroup) : ''}</p></div>${u.ttYear ? `<button class="btn sm" data-act="pubPick" aria-expanded="${!!u.pubPick}">${u.pubPick ? 'تم' : 'تغيير السنة أو الفئة'}</button>` : ''}</div>
    ${u.ttYear && !u.pubPick ? '' : `<div class="card" style="padding:14px;margin-bottom:12px"><div class="pick3"><label class="field"><span>القسم</span><select class="in" data-on="ttSel" data-k="ttDept">${opts(has, u.ttDept, x => x.name, x => x.id)}</select></label><label class="field"><span>السنة</span><select class="in" data-on="ttSel" data-k="ttYear"><option value="">اختر سنتك</option>${opts(ys, u.ttYear)}</select></label>${gs.length ? `<label class="field"><span>الفئة</span><select class="in" data-on="ttSel" data-k="ttGroup"><option value="">كل الفئات</option>${opts(gs, u.ttGroup)}</select></label>` : ''}</div></div>`}
    <div class="days" role="group" aria-label="اليوم">${sm.days.map(x => `<button class="${x === u.pubDay ? 'on' : ''}" aria-pressed="${x === u.pubDay}" data-act="pubDay" data-v="${esc(x)}">${esc(x)}<span>${x === today ? 'اليوم' : x === tom ? 'غداً' : '&nbsp;'}</span></button>`).join('')}</div>
    ${!u.ttYear ? '<div class="card empty">اختر سنتك لتظهر محاضراتك. سنتذكر اختيارك على هذا الجهاز.</div>' : rows ? `<div class="lecs">${rows}</div>` : `<div class="card empty">لا محاضرات يوم ${esc(u.pubDay)}.</div>`}`;
}
ACT.pubView = el => { U().pubView = el.dataset.v; rerender(); };
ACT.pubDay = el => { U().pubDay = el.dataset.v; rerender(); };
ACT.pubPick = () => { U().pubPick = !U().pubPick; rerender(); };
