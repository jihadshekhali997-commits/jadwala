// الثيم الفاتح/الغامق، والانتقالات، وتمييز اليوم والفترة الحالية في الجداول
import { ACT } from './core.js';
const root = document.documentElement, KEY = 'jadwala_theme', sys = matchMedia('(prefers-color-scheme: dark)');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const saved = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
function apply(t) {
  root.dataset.theme = t;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'dark' ? '#0b1a17' : '#083a33');
  document.querySelectorAll('.theme-btn').forEach(b => b.setAttribute('aria-label', label()));
}
const label = () => root.dataset.theme === 'dark' ? 'التبديل إلى الثيم الفاتح' : 'التبديل إلى الثيم الغامق';
apply(saved() || (sys.matches ? 'dark' : 'light'));
sys.addEventListener('change', e => { if (!saved()) apply(e.matches ? 'dark' : 'light'); });

export const themeBtn = () => `<button type="button" class="theme-btn" data-act="theme" aria-label="${label()}" title="الثيم الفاتح أو الغامق"><svg class="i-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg><svg class="i-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg></button>`;

/** ينفّذ التغيير داخل انتقال مرئي إن كان المتصفح يدعمه */
export function transition(fn, cls = '') {
  if (!document.startViewTransition || calm.matches || document.hidden) { fn(); return null; }
  if (cls) root.classList.add(cls);
  const t = document.startViewTransition(fn), end = () => cls && root.classList.remove(cls);
  t.ready.catch(() => {}); t.finished.then(end, end); return t;
}
ACT.theme = el => {
  const next = root.dataset.theme === 'dark' ? 'light' : 'dark', b = el.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
  try { localStorage.setItem(KEY, next); } catch (e) { /* التصفح الخاص: يبقى الاختيار لهذه الزيارة */ }
  root.style.setProperty('--tx', x + 'px'); root.style.setProperty('--ty', y + 'px');
  root.style.setProperty('--tr', Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 'px');
  transition(() => apply(next), 'theming');
};

/* ---------- الوقت الحالي ---------- */
export const WD = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const mins = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
/** الفترة الجارية، أو أقرب فترة قادمة: {day, slot, live} */
export function nowSlot(sm, d = new Date()) {
  if (!sm?.slots?.length || !sm.days?.length) return null;
  const t = d.getHours() * 60 + d.getMinutes(), today = WD[d.getDay()];
  if (sm.days.includes(today)) {
    const live = sm.slots.findIndex(s => mins(s.start) <= t && t < mins(s.end)); if (live >= 0) return { day: today, slot: live, live: true, today: true };
    const next = sm.slots.findIndex(s => mins(s.start) > t); if (next >= 0) return { day: today, slot: next, live: false, today: true };
  }
  for (let i = 1; i <= 7; i++) { const x = WD[(d.getDay() + i) % 7]; if (sm.days.includes(x)) return { day: x, slot: 0, live: false, today: false }; }
  return null;
}
/** يميّز صف اليوم وخانة الفترة الجارية في الجداول الأسبوعية وجداول الامتحانات */
export function markNow() {
  const d = new Date(), t = d.getHours() * 60 + d.getMinutes(), today = WD[d.getDay()];
  const date = [String(d.getDate()).padStart(2, '0'), String(d.getMonth() + 1).padStart(2, '0'), d.getFullYear()].join('/');
  document.querySelectorAll('.tt').forEach(tb => {
    const cols = [...tb.querySelectorAll('thead th')].map(h => { const m = (h.querySelector('small')?.textContent || '').match(/(\d{1,2}:\d\d)\s*–\s*(\d{1,2}:\d\d)/); return !!m && mins(m[1]) <= t && t < mins(m[2]); });
    tb.querySelectorAll('tbody tr').forEach(tr => {
      const c = tr.cells[0]; if (!c?.classList.contains('day')) return;
      const x = c.textContent.trim(), dt = x.match(/\d\d\/\d\d\/\d{4}/), on = dt ? dt[0] === date : x === today;
      tr.classList.toggle('today', on); [...tr.cells].forEach((k, i) => k.classList.toggle('now-cell', on && i > 0 && cols[i] && tr.cells.length === cols.length));
    });
  });
}
