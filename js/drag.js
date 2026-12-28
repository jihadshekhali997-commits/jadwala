// السحب والإفلات داخل الشبكات: يعمل بالفأرة مباشرة، وباللمس بعد ضغطة مطوّلة
import { S } from './core.js';
/* كل نوع يسجّل دالة: (البطاقة) => { label, test(td) => {st: 'ok'|'alt'|'no'|'same', why}, drop(td, نتيجة) } أو null */
export const DRAG = {};
let P = null, D = null, eatClick = false;
const HOLD = 320, MOVE = 6;

document.addEventListener('pointerdown', () => { eatClick = false; }, true);
document.addEventListener('keydown', () => { eatClick = false; }, true);
document.addEventListener('pointerdown', e => {
  if (D || P || e.button || !e.isPrimary) return;
  const card = e.target.closest('[data-drag]'); if (!card || !DRAG[card.dataset.drag]) return;
  P = { card, id: e.pointerId, x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch' };
  if (P.touch) P.t = setTimeout(() => P && begin(P.x, P.y), HOLD);
});
document.addEventListener('pointermove', e => {
  if (P && !D && e.pointerId === P.id) {
    const far = Math.hypot(e.clientX - P.x, e.clientY - P.y) > MOVE;
    if (far && P.touch) { clearTimeout(P.t); P = null; return; } // تمرير عادي للصفحة
    if (far) begin(e.clientX, e.clientY);
  }
  if (D && e.pointerId === D.id) { D.x = e.clientX; D.y = e.clientY; track(); }
});
document.addEventListener('pointerup', e => { if (D && e.pointerId === D.id) finish(true); else if (P) { clearTimeout(P.t); P = null; } });
document.addEventListener('pointercancel', () => { if (D) finish(false); else if (P) { clearTimeout(P.t); P = null; } });
document.addEventListener('touchmove', e => { if (D && e.cancelable) e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', e => { if (D || P?.touch) e.preventDefault(); });
document.addEventListener('dragstart', e => { if (e.target.closest?.('[data-drag]')) e.preventDefault(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && D) { e.stopImmediatePropagation(); finish(false); } }, true);
document.addEventListener('click', e => { if (eatClick) { eatClick = false; e.stopPropagation(); e.preventDefault(); } }, true);

function begin(x, y) {
  const { card, id, touch } = P; P = null;
  if (!card.isConnected) return;
  const job = DRAG[card.dataset.drag](card); if (!job) return;
  const b = card.getBoundingClientRect(), g = card.cloneNode(true);
  g.className += ' drag-ghost'; g.removeAttribute('data-act'); g.style.width = b.width + 'px';
  const hint = document.createElement('div'); hint.className = 'drag-hint'; hint.setAttribute('role', 'status');
  document.body.append(g, hint);
  D = { card, job, id, x, y, dx: x - b.left, dy: y - b.top, g, hint, cells: new Map(), over: null };
  S.dragging = true; document.body.classList.add('dragging'); card.classList.add('drag-src');
  document.querySelectorAll(`td[data-drop="${card.dataset.drag}"]`).forEach(td => { const r = job.test(td); D.cells.set(td, r); td.classList.add('dz-' + r.st); });
  if (touch) navigator.vibrate?.(15);
  track(); D.raf = requestAnimationFrame(autoScroll);
}
function track() {
  D.g.style.transform = `translate(${D.x - D.dx}px, ${D.y - D.dy}px)`;
  const td = document.elementFromPoint(D.x, D.y)?.closest('td[data-drop]'), r = td && D.cells.get(td);
  if (D.over !== td) { D.over?.classList.remove('dz-over'); D.over = r ? td : null; D.over?.classList.add('dz-over'); }
  D.hint.className = 'drag-hint ' + (r ? r.st : ''); D.hint.textContent = r ? r.why : 'اسحب إلى خانة خضراء';
  const w = D.hint.offsetWidth, h = D.hint.offsetHeight;
  D.hint.style.transform = `translate(${Math.min(Math.max(8, D.x - w / 2), innerWidth - w - 8)}px, ${D.y + 26 + h > innerHeight ? D.y - h - 26 : D.y + 26}px)`;
}
function autoScroll() {
  if (!D) return; const E = 60, sp = n => Math.min(14, Math.ceil(n / 4));
  const up = 70 + E - D.y, dn = D.y - (innerHeight - E); if (up > 0) scrollBy(0, -sp(up)); else if (dn > 0) scrollBy(0, sp(dn));
  const s = D.card.closest('.scroll') || D.over?.closest('.scroll') || document.querySelector('main .scroll:has(td[data-drop])');
  if (s) { const b = s.getBoundingClientRect(), l = Math.max(b.left, 0) + E - D.x, r = D.x - (Math.min(b.right, innerWidth) - E); if (l > 0) s.scrollLeft -= sp(l); else if (r > 0) s.scrollLeft += sp(r); if (up > 0 || dn > 0 || l > 0 || r > 0) track(); }
  D.raf = requestAnimationFrame(autoScroll);
}
function finish(drop) {
  const d = D; D = null; cancelAnimationFrame(d.raf);
  d.g.remove(); d.hint.remove(); d.card.classList.remove('drag-src'); document.body.classList.remove('dragging');
  d.cells.forEach((r, td) => td.classList.remove('dz-' + r.st, 'dz-over'));
  eatClick = true; // نتجاهل النقرة الناتجة عن الإفلات نفسه، وتُلغى مع أي ضغطة جديدة
  S.dragging = false;
  const r = d.over && d.cells.get(d.over);
  if (S.renderLater) { S.renderLater = false; window.__render(); }
  if (drop && r) d.job.drop(d.over, r);
}
