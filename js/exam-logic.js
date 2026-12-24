// منطق برامج الامتحانات: التواريخ، السعة، التضارب، توزيع القاعات، التوزيع التلقائي (بلا واجهة)
import { normName, normTeacher, uid } from './logic.js';

const WD = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const toUTC = d => { const [y, m, dd] = String(d).split('-').map(Number); return Date.UTC(y, m - 1, dd); };
export const dayName = d => WD[new Date(toUTC(d)).getUTCDay()] || '';
export const fmtDate = d => String(d || '').split('-').reverse().join('/');
export const dayGap = (a, b) => Math.abs(toUTC(a) - toUTC(b)) / 864e5;
/** أيام الامتحانات الفعلية بعد حذف العطل */
export function examDates(ex) {
  const out = []; if (!ex?.start || !ex?.end) return out;
  for (let t = toUTC(ex.start), e = toUTC(ex.end), n = 0; t <= e && n < 120; t += 864e5, n++) {
    const d = new Date(t).toISOString().slice(0, 10);
    if (!(ex.offDays || []).includes(dayName(d)) && !(ex.offDates || []).includes(d)) out.push(d);
  }
  return out;
}
/** عدد المتقدمين: النظاميون + الحملة، أو الحملة وحدها */
export const need = it => (it.carryOnly ? 0 : +it.students || 0) + (+it.carry || 0);
export const seatsOf = it => (it.rooms || []).reduce((a, r) => a + (+r.seats || 0), 0);
export const examCap = (room, ex) => Math.floor((+room?.capacity || 0) * (ex.seatPct || 100) / 100);
export const flatEx = depts => Object.entries(depts).flatMap(([deptId, d]) => (d.items || []).map(i => ({ ...i, deptId })));
export const examRooms = (ex, rooms) => rooms.filter(r => (ex.roomIds?.length ? ex.roomIds.includes(r.id) : r.type === 'room') && examCap(r, ex) > 0);
export const placed = it => !!it.date && it.slot != null && it.slot >= 0;
const sameTime = (a, b) => placed(a) && placed(b) && a.date === b.date && a.slot === b.slot;
const names = t => String(t || '').split(/[،,\/]| و(?=[أادم]\.)/).map(normTeacher).filter(Boolean);

/** علاقة امتحانين لقسم واحد في الوقت نفسه: 'block' للسنة نفسها، 'carry' لاحتمال وجود طالب حامل، أو '' */
export function studentClash(a, b, years) {
  if (a.year === b.year) return !a.carryOnly && !b.carryOnly ? 'block' : (+a.carry || a.carryOnly) && (+b.carry || b.carryOnly) ? 'carry' : '';
  const lower = years.indexOf(a.year) < years.indexOf(b.year) ? a : b;
  return lower.carryOnly || +lower.carry > 0 ? 'carry' : '';
}

export function checkExam(it, deptId, depts, { ex, rooms, years, deptName }) {
  const errors = [], warnings = [], all = flatEx(depts).filter(o => o.id !== it.id);
  if (!(it.subject || '').trim()) errors.push('اكتب اسم المادة.');
  if (all.some(o => o.deptId === deptId && o.year === it.year && !!o.carryOnly === !!it.carryOnly && normName(o.subject) === normName(it.subject))) warnings.push('المادة نفسها موجودة مرتين لهذه السنة.');
  if (!placed(it)) { warnings.push('لم يُحدَّد موعد الامتحان بعد.'); return { errors, warnings }; }
  if (!examDates(ex).includes(it.date)) errors.push(`${fmtDate(it.date)} ليس من أيام الامتحانات.`);
  if (it.slot >= ex.slots.length) errors.push('الفترة المختارة لم تعد موجودة.');
  for (const o of all) if (o.deptId === deptId) {
    if (sameTime(it, o)) {
      const k = studentClash(it, o, years);
      if (k === 'block') errors.push(`${it.year} لديها امتحان «${o.subject}» في الوقت نفسه.`);
      else if (k === 'carry') warnings.push(`قد يتعارض مع «${o.subject}» (${o.year}) لدى الطلاب الحاملين للمادة.`);
    } else if (placed(o) && o.date === it.date && o.year === it.year && !o.carryOnly && !it.carryOnly) warnings.push(`${it.year} لديها امتحان آخر في اليوم نفسه: «${o.subject}».`);
  }
  const n = need(it), seen = new Set();
  for (const r of it.rooms || []) {
    const room = rooms.find(x => x.id === r.id);
    if (!room) { errors.push('إحدى القاعات المختارة حُذفت من النظام.'); continue; }
    if (seen.has(r.id)) { errors.push(`${room.name} مكررة.`); continue; } seen.add(r.id);
    const here = all.filter(o => sameTime(it, o) && (o.rooms || []).some(x => x.id === r.id)), cap = examCap(room, ex);
    const other = here.find(o => !o.mixed || !it.mixed);
    if (other) errors.push(`${room.name} محجوزة لـ«${other.subject}» (${deptName(other.deptId)} - ${other.year}).` + (it.mixed ? ' وامتحانها غير محدد كقاعة مختلطة.' : ' للمشاركة فعّل «قاعة مختلطة» في الامتحانين.'));
    else {
      const used = here.reduce((a, o) => a + (+o.rooms.find(x => x.id === r.id).seats || 0), 0);
      if (used + (+r.seats || 0) > cap) errors.push(`${room.name}: ${used + (+r.seats || 0)} طالباً والسعة الامتحانية ${cap}${used ? ` (منها ${used} لامتحانات أخرى)` : ''}.`);
    }
    if (!+r.seats) warnings.push(`لم يُحدَّد عدد الطلاب في ${room.name}.`);
    for (const p of names(r.proctor)) {
      const c = all.find(o => sameTime(it, o) && (o.rooms || []).some(x => x.id !== r.id && names(x.proctor).includes(p)));
      if (c || it.rooms.some(x => x.id !== r.id && names(x.proctor).includes(p))) warnings.push(`المراقب «${p}» في قاعتين في الوقت نفسه.`);
    }
  }
  if (!(it.rooms || []).length) warnings.push('لم تُحدَّد قاعة بعد.');
  else if (n && seatsOf(it) < n) warnings.push(`المقاعد المخصصة ${seatsOf(it)} والمتقدمون ${n}: ينقص ${n - seatsOf(it)}.`);
  else if (n && seatsOf(it) > n) warnings.push(`المقاعد المخصصة ${seatsOf(it)} أكثر من المتقدمين ${n}.`);
  if (!n) warnings.push('لم يُدخل عدد المتقدمين.');
  return { errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
}

/** إشغال القاعات في موعد واحد: {roomId: {used, items, open}} و open تعني أن كل من فيها مختلط */
export function roomLoad(items, date, slot, skipId) {
  const m = {};
  for (const o of items) if (o.id !== skipId && o.date === date && o.slot === slot) for (const r of o.rooms || []) {
    const x = (m[r.id] ||= { used: 0, items: [], open: true }); x.used += +r.seats || 0; x.items.push(o); if (!o.mixed) x.open = false;
  }
  return m;
}
/** يختار أقل عدد من القاعات يكفي العدد، أو null */
export function allocRooms(n, mixed, load, list, ex) {
  if (n <= 0) return null;
  const free = list.filter(r => !load[r.id]).map(r => ({ r, c: examCap(r, ex) })).sort((a, b) => a.c - b.c);
  if (mixed) { // قاعة مختلطة مفتوحة أولاً، والأكثر امتلاءً قبل غيرها
    const sh = list.filter(r => load[r.id]?.open && examCap(r, ex) - load[r.id].used >= n).sort((a, b) => (examCap(a, ex) - load[a.id].used) - (examCap(b, ex) - load[b.id].used))[0];
    if (sh) return [{ id: sh.id, seats: n, proctor: '' }];
  }
  const one = free.find(x => x.c >= n); if (one) return [{ id: one.r.id, seats: n, proctor: '' }];
  // عدة قاعات: من بناء واحد إن أمكن
  const pick = pool => { const out = []; let left = n, p = [...pool].sort((a, b) => b.c - a.c); while (left > 0 && p.length) { const fit = p.reduce((m, x) => x.c >= left && (!m || x.c < m.c) ? x : m, null) || p[0]; p = p.filter(x => x !== fit); const s = Math.min(left, fit.c); out.push({ id: fit.r.id, seats: s, proctor: '' }); left -= s; } return left > 0 ? null : out; };
  const opts = [...new Set(free.map(x => x.r.building))].map(b => pick(free.filter(x => x.r.building === b))).filter(Boolean).sort((a, b) => a.length - b.length);
  const any = pick(free);
  return opts[0] && any && opts[0].length <= any.length + 1 ? opts[0] : any;
}

function rng(seed) { let a = seed * 2654435761 >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t ^= t + Math.imul(t ^ t >>> 7, 61 | t); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/** توزيع تلقائي لامتحانات قسم: يباعد بين امتحانات السنة، ويتجنب تعارض الحملة، ويختار القاعات */
export function autoExams({ deptId, scope = 'new', mixMax = 0, seed = 1, tries = 24 }, { depts, ex, rooms, years }) {
  const rnd = rng(seed), dates = examDates(ex), list = examRooms(ex, rooms), slots = ex.slots.map((_, i) => i);
  const others = flatEx(depts).filter(o => o.deptId !== deptId);
  const own = (depts[deptId]?.items || []).map(i => ({ ...i, rooms: (i.rooms || []).map(r => ({ ...r })), deptId }));
  const move = own.filter(i => scope === 'all' || !placed(i)), still = own.filter(i => !move.includes(i));
  const pair = (a, b) => { // كلفة وجود امتحانين معاً
    const k = a.date === b.date && a.slot === b.slot ? studentClash(a, b, years) : '';
    if (k === 'block') return 1e6; if (k === 'carry') return 60;
    if (a.year !== b.year || a.carryOnly || b.carryOnly) return 0;
    const g = dayGap(a.date, b.date); return g === 0 ? 300 : 40 / (g * g);
  };
  const cost = (it, set) => set.reduce((a, o) => a + (o !== it && placed(o) ? pair(it, o) : 0), 0);
  const total = set => { let t = 0; for (let i = 0; i < set.length; i++) for (let j = i + 1; j < set.length; j++) if (placed(set[i]) && placed(set[j])) t += pair(set[i], set[j]); return t; };
  const place = (it, set) => {
    const all = [...others, ...set.filter(o => o !== it)], n = need(it); let best = null;
    for (const date of dates) for (const slot of slots) {
      const c = cost({ ...it, date, slot }, set.filter(o => o !== it)); if (c >= 1e6) continue;
      let v = c + rnd() * .5; if (best && v - (it.mixed ? 15 : 0) >= best.v) continue;
      const load = n ? roomLoad(all, date, slot) : {}, rs = n ? allocRooms(n, it.mixed, load, list, ex) : []; if (!rs) continue;
      if (it.mixed && rs.some(r => load[r.id])) v -= 15; // نفضّل إكمال قاعة مختلطة مفتوحة على فتح قاعة جديدة
      if (best && v >= best.v) continue;
      best = { v, date, slot, rooms: rs };
    }
    return best;
  };
  let win = null;
  for (let k = 0; k < tries && move.length; k++) {
    const set = still.map(x => ({ ...x }));
    const todo = move.map(x => ({ ...x, date: '', slot: null, rooms: [], mixed: x.mixed || (mixMax > 0 && need(x) > 0 && need(x) <= mixMax) })).map(x => ({ x, o: need(x) * (.6 + rnd() * .8) })).sort((a, b) => b.o - a.o).map(o => o.x);
    let miss = 0; const mine = [];
    for (const it of todo) { const b = place(it, set); if (b) Object.assign(it, { date: b.date, slot: b.slot, rooms: b.rooms }); else miss++; set.push(it); mine.push(it); }
    for (let pass = 0, ch = true; pass < 3 && ch; pass++) { ch = false; for (const it of mine) { const cur = placed(it) ? cost(it, set) : Infinity; const b = place(it, set); if (b && b.v + .6 < cur) { if (!placed(it)) miss--; Object.assign(it, { date: b.date, slot: b.slot, rooms: b.rooms }); ch = true; } } }
    const t = miss * 1e7 + total(set); if (!win || t < win.t) win = { t, set, miss };
  }
  const items = (win ? win.set : own).map(({ deptId: _, ...x }) => x);
  const stat = set => { const p = set.filter(placed); let same = 0, carry = 0, min = Infinity; for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) { const a = p[i], b = p[j]; if (sameTime(a, b) && studentClash(a, b, years) === 'carry') carry++; if (a.year === b.year && !a.carryOnly && !b.carryOnly) { const g = dayGap(a.date, b.date); if (!g) same++; min = Math.min(min, g); } } return { placed: p.length, left: set.length - p.length, same, carry, gap: min === Infinity ? null : min }; };
  return { items, moved: move.map(m => m.id), before: stat(own), after: stat(items), noCount: move.filter(m => !need(m)).length };
}

/** مواد القسم كما في البرنامج الأسبوعي، مادة واحدة لكل سنة مهما تعددت محاضراتها */
export function subjectsFrom(dept, years) {
  const m = new Map();
  for (const s of dept?.sessions || []) { const k = s.year + '|' + normName(s.subject); const x = m.get(k) || { year: s.year, subject: s.subject.trim(), theory: false }; if (s.kind !== 'lab') x.theory = true; m.set(k, x); }
  const size = y => { const c = dept?.cohorts?.[y]; return +c?.students || (c?.groups || []).reduce((a, g) => a + (+g.size || 0), 0); };
  return [...m.values()].map(x => ({ ...x, students: size(x.year) })).sort((a, b) => years.indexOf(a.year) - years.indexOf(b.year) || b.theory - a.theory || a.subject.localeCompare(b.subject, 'ar'));
}
export const newExam = p => ({ id: uid(), subject: '', year: '', students: 0, carry: 0, carryOnly: false, mixed: false, date: '', slot: null, rooms: [], note: '', ...p });
