// منطق النظام: التضاربات، الفئات، الاستيراد، الترتيب التلقائي
import { LEGACY_LOC } from './seed.js';

export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
export const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
export const normName = s => String(s || '').trim().replace(/\s+/g, ' ').replace(/[أإآ]/g, 'ا').replace(/ة(?=\s|$)/g, 'ه').replace(/ى(?=\s|$)/g, 'ي');
/** اسم المدرّس بلا ألقاب: «أ.د. سامر» و«د سامر» و«الدكتور سامر» شخص واحد */
export const normTeacher = s => normName(s).replace(/^(?:(?:ا\.?\s?د|د|م|ا|(?:ال)?دكتور[ه]?|(?:ال)?مهندس[ه]?|(?:ال)?استاذ[ه]?)(?:\.\s*|\s+))+/, '');
const toLatinDigits = s => String(s ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));

/* ---------- أساسيات الجلسة ---------- */
export const covers = s => { const a = []; for (let i = 0; i < (s.len || 1); i++) a.push(s.slot + i); return a; };
export const overlap = (a, b) => a.day === b.day && a.slot < b.slot + (b.len || 1) && b.slot < a.slot + (a.len || 1);
export const groupsOverlap = (g1, g2) => !g1?.length || !g2?.length || g1.some(x => g2.includes(x));
export function cohortOf(dept, year) { return dept?.cohorts?.[year] || { students: 0, groups: [] }; }
export function sessionSize(dept, s) {
  const c = cohortOf(dept, s.year);
  if (!s.groups?.length) return c.students || c.groups.reduce((a, g) => a + (+g.size || 0), 0);
  return s.groups.reduce((a, gn) => a + (+(c.groups.find(g => g.name === gn)?.size) || 0), 0);
}
export const groupLabel = s => s.groups?.length ? s.groups.join(' + ') : 'كامل الدفعة';

/** كل الجلسات من كل الأقسام مع معرف القسم */
export function flatten(depts) {
  const out = [];
  for (const [deptId, d] of Object.entries(depts || {})) for (const s of (d.sessions || [])) out.push({ ...s, deptId });
  return out;
}

/** فحص جلسة قبل الحفظ: errors تمنع الحفظ، warnings للتنبيه */
export function checkSession(cand, deptId, depts, ctx) {
  const { rooms, sem, deptName } = ctx;
  const errors = [], warnings = [];
  const all = flatten(depts).filter(x => x.id !== cand.id);
  if (!cand.subject?.trim()) errors.push('اكتب اسم المادة.');
  if (!sem.days.includes(cand.day)) errors.push('اليوم غير موجود في أيام هذا الفصل.');
  if (cand.slot < 0 || cand.slot + (cand.len || 1) > sem.slots.length) errors.push('المحاضرة تتجاوز آخر فترة في اليوم.');
  const room = rooms.find(r => r.id === cand.room);
  if (cand.room && room) {
    for (const o of all) {
      if (o.room !== cand.room || !overlap(o, cand)) continue;
      if (cand.joint && o.joint) continue;
      errors.push(`${room.name} محجوزة في هذا الوقت لـ${deptName(o.deptId)} (${o.year}): ${o.subject}${o.joint ? ' — محاضرة مشتركة، فعّل خيار "مشتركة" إذا كانت نفسها' : ''}.`);
    }
  }
  for (const o of all) {
    if (o.deptId !== deptId || o.year !== cand.year || !overlap(o, cand)) continue;
    if (groupsOverlap(o.groups, cand.groups)) errors.push(`طلاب ${groupLabel(cand)} لديهم في هذا الوقت: ${o.subject} (${groupLabel(o)}).`);
  }
  if (cand.joint && room) for (const o of all) if (o.joint && o.room === cand.room && overlap(o, cand) && normName(o.subject) !== normName(cand.subject))
    warnings.push(`ستُدمج مع «${o.subject}» (${deptName(o.deptId)} - ${o.year}) كمحاضرة مشتركة. تأكد أنها المحاضرة نفسها.`);
  const t = normTeacher(cand.teacher);
  if (t) for (const o of all) if (normTeacher(o.teacher) === t && overlap(o, cand) && !(o.joint && cand.joint && o.room === cand.room))
    warnings.push(`المدرّس ${cand.teacher} لديه في الوقت نفسه: ${o.subject} (${deptName(o.deptId)} - ${o.year}).`);
  if (!cand.room) warnings.push('لم تُحدَّد قاعة لهذه المحاضرة بعد.');
  if (room) {
    const size = sessionSize(depts[deptId], cand);
    const shared = cand.joint ? all.filter(o => o.room === cand.room && overlap(o, cand)).reduce((a, o) => a + sessionSize(depts[o.deptId], o), 0) : 0;
    if (room.capacity && size + shared > room.capacity) warnings.push(`عدد الطلاب (${size + shared}) أكبر من سعة ${room.name} (${room.capacity}).`);
    if (cand.kind === 'lab' && room.type !== 'lab') warnings.push('محاضرة عملية في قاعة نظرية.');
    if (cand.kind !== 'lab' && room.type === 'lab') warnings.push('محاضرة نظرية في مخبر.');
  }
  return { errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
}

/** كل التضاربات في الفصل */
export function allConflicts(depts, rooms) {
  const all = flatten(depts);
  const room = [], student = [], teacher = [];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i], b = all[j];
    if (!overlap(a, b)) continue;
    if (a.room && a.room === b.room && !(a.joint && b.joint)) room.push([a, b]);
    if (a.deptId === b.deptId && a.year === b.year && groupsOverlap(a.groups, b.groups)) student.push([a, b]);
    const ta = normTeacher(a.teacher);
    if (ta && ta === normTeacher(b.teacher) && !(a.joint && b.joint && a.room === b.room)) teacher.push([a, b]);
  }
  const ids = { room: new Set(room.flat().map(x => x.id)), student: new Set(student.flat().map(x => x.id)), teacher: new Set(teacher.flat().map(x => x.id)) };
  return { room, student, teacher, ids };
}

/** محاضرات لا تظهر في الشبكة: يومها أو فترتها أو سنتها أو قاعتها لم تعد موجودة */
export function orphans(depts, { sem, years, rooms }) {
  const out = [], ids = new Set(rooms.map(r => r.id));
  for (const s of flatten(depts)) {
    const why = !years.includes(s.year) ? `سنتها «${s.year}» غير موجودة` : !sem.days.includes(s.day) ? `يوم ${s.day} ليس من أيام الدوام` :
      s.slot + (s.len || 1) > sem.slots.length ? 'تقع بعد آخر فترة في اليوم' : s.room && !ids.has(s.room) ? 'قاعتها حُذفت' : '';
    if (why) out.push({ s, why });
  }
  return out;
}

/** أفضل قاعات متاحة لجلسة: الأنسب سعة ونوعاً أولاً */
export function suggestRooms(cand, deptId, depts, rooms, limit = 8) {
  const all = flatten(depts).filter(x => x.id !== cand.id && x.room);
  const size = sessionSize(depts[deptId], cand);
  const busy = new Set(all.filter(o => overlap(o, cand) && !(o.joint && cand.joint)).map(o => o.room));
  const wantLab = cand.kind === 'lab';
  return rooms.filter(r => !busy.has(r.id)).map(r => {
    let score = 0;
    if ((r.type === 'lab') !== wantLab) score += 50;
    if (size && r.capacity && r.capacity < size) score += 100 + (size - r.capacity);
    if (size && r.capacity) score += Math.max(0, r.capacity - size) / 10;
    if (cand.room && r.id === cand.room) score -= 5;
    return { r, score };
  }).sort((a, b) => a.score - b.score).slice(0, limit).map(x => x.r);
}

/* ---------- الفئات ---------- */
export function splitCohort(students, n, prefix = 'ف') {
  n = Math.max(1, Math.min(20, n | 0)); students = Math.max(0, students | 0);
  const base = Math.floor(students / n), extra = students % n;
  return Array.from({ length: n }, (_, i) => ({ name: prefix + (i + 1), size: base + (i < extra ? 1 : 0) }));
}
export function suggestGroupCount(students, capacity) { return capacity > 0 ? Math.max(1, Math.ceil(students / capacity)) : 1; }

/* ---------- الاستيراد ---------- */
export function parseGroups(subject) {
  let t = toLatinDigits(subject);
  let groups = [];
  if (/فئتين|الفئتين|كل الفئات/.test(t)) { t = t.replace(/\(?\s*(فئتين|الفئتين|كل الفئات)\s*\)?/g, ''); }
  else {
    // «ف1» أو «ف1+ف2» أو «ف1+2» أو «(ف1، ف2)»، على أن تكون الفاء بداية كلمة (حتى لا تُقرأ «صف2» فئة)
    const re = /(^|[\s(+،,])\(?\s*ف\s*\d{1,2}(?!\d)(?:\s*[+،,]\s*ف?\s*\d{1,2}(?!\d))*\s*\)?/g;
    const m = (t.match(re) || []).flatMap(x => x.match(/\d+/g)).map(n => 'ف' + +n);
    if (m.length) { groups = [...new Set(m)]; t = t.replace(re, ' '); }
  }
  return { subject: t.replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').trim(), groups };
}
export function matchRoom(loc, rooms) {
  let s = toLatinDigits(loc).trim().replace(/\s+/g, ' ');
  if (!s || s === 'غير محدد') return { room: '', lab: false };
  if (s === 'مخبر' || s === 'مخبر غير محدد') return { room: '', lab: true };
  const m = s.match(/^(?:قاعة|القاعة|ق)?\s*(\d+)$/);
  if (m) { const r = rooms.find(x => x.type === 'room' && (x.name === 'قاعة ' + m[1] || x.id === 'R' + m[1])); if (r) return { room: r.id }; }
  const ml = s.match(/^مخبر\s*(?:الحاسوب|حاسوب)?\s*(\d+)$/);
  if (ml) s = 'مخبر حاسوب ' + ml[1];
  if (LEGACY_LOC[s]) { const r = rooms.find(x => x.id === LEGACY_LOC[s]); if (r) return { room: r.id }; }
  const r = rooms.find(x => x.id === s || x.name === s || normName(x.name) === normName(s));
  return r ? { room: r.id } : { room: '', unknown: s };
}
export function normDay(v, days) {
  const key = x => String(x ?? '').trim().replace(/^يوم\s+/, '').replace(/[أإآ]/g, 'ا').replace(/[ءى]/g, '').replace(/^ال/, '');
  const k = key(v); return k ? days.find(d => key(d) === k) || null : null;
}
export function normYear(v, years) {
  const s = toLatinDigits(v).trim(); const n = parseInt(s, 10);
  if (n >= 1 && n <= years.length) return years[n - 1];
  if (years.includes(s)) return s;
  const words = [['أولى', 'اولى', 'الأولى', 'الاولى'], ['ثانية', 'الثانية'], ['ثالثة', 'الثالثة'], ['رابعة', 'الرابعة'], ['خامسة', 'الخامسة']];
  const k = words.findIndex(w => w.some(x => s.includes(x)));
  return k >= 0 && years[k] ? years[k] : null;
}
export function matchDept(v, departments) {
  const key = x => normName(x).replace(/(^|\s)ال(?=\S)/g, '$1').replace(/^قسم\s+/, '');
  const s = key(v); if (!s) return null;
  const exact = departments.find(d => [d.id, d.name, d.short].some(x => key(x) === s)); if (exact) return exact;
  // تطابق جزئي: الاسم الأطول أولاً حتى لا تذهب «كيمياء حيوية» إلى قسم الكيمياء
  const hits = departments.flatMap(d => [d.name, d.short].map(key).filter(x => x && (x.includes(s) || s.includes(x))).map(x => ({ d, n: x.length })));
  return hits.sort((a, b) => b.n - a.n)[0]?.d || null;
}

/** يحوّل صفوفاً عامة إلى أقسام: {deptId: {sessions, cohorts}} مع تقرير */
export function buildFromRows(rows, ctx) {
  const { departments, years, rooms, sem } = ctx;
  const out = {}, skipped = [], unknownRooms = new Set(), unknownDepts = new Set();
  rows.forEach((r, i) => {
    const dept = matchDept(r.dept, departments); if (!dept) { unknownDepts.add(String(r.dept || '')); skipped.push(i + 2); return; }
    const day = normDay(r.day, sem.days); const year = normYear(r.year, years);
    const slot = parseInt(toLatinDigits(r.period), 10) - 1;
    if (!day || !year || !(slot >= 0 && slot < sem.slots.length) || !String(r.subject || '').trim()) { skipped.push(i + 2); return; }
    const pg = r.groups != null && String(r.groups).trim() !== '' ? { subject: String(r.subject).trim(), groups: String(r.groups).split(/[+،,]/).map(x => x.trim()).filter(x => x && x !== 'كامل الدفعة').map(x => /^\d+$/.test(x) ? 'ف' + x : x) } : parseGroups(r.subject);
    const loc = matchRoom(r.location, rooms); if (loc.unknown) unknownRooms.add(loc.unknown);
    const kindText = String(r.kind || '');
    const room = rooms.find(x => x.id === loc.room);
    const kind = /عملي|lab/i.test(kindText) ? 'lab' : /نظري|theory/i.test(kindText) ? 'theory' : (loc.lab || room?.type === 'lab') ? 'lab' : 'theory';
    const len = Math.max(1, Math.min(sem.slots.length - slot, parseInt(toLatinDigits(r.len), 10) || 1));
    const d = (out[dept.id] ||= { sessions: [], cohorts: {} });
    d.sessions.push({ id: uid(), year, groups: pg.groups, subject: pg.subject || String(r.subject).trim(), teacher: String(r.teacher || '').trim(), kind, day, slot, len, room: loc.room, joint: /^(نعم|1|true|yes|✓)$/i.test(String(r.joint ?? '').trim()), note: loc.unknown ? 'المكان في الملف: ' + loc.unknown : (loc.lab && !loc.room ? 'مخبر غير محدد في الملف' : '') });
  });
  // دمج الحصص المتتالية لنفس المادة والفئة والمكان في محاضرة واحدة أطول
  for (const d of Object.values(out)) {
    d.sessions.sort((a, b) => a.year.localeCompare(b.year) || a.subject.localeCompare(b.subject) || a.day.localeCompare(b.day) || a.slot - b.slot);
    const merged = [];
    for (const s of d.sessions) {
      const p = merged[merged.length - 1];
      if (p && p.year === s.year && p.subject === s.subject && p.day === s.day && p.room === s.room && p.slot + p.len === s.slot && p.groups.join() === s.groups.join() && p.joint === s.joint && p.teacher === s.teacher && (p.len < 3)) { p.len += s.len; continue; }
      merged.push(s);
    }
    d.sessions = merged;
    for (const s of d.sessions) {
      const c = (d.cohorts[s.year] ||= { students: 0, groups: [] });
      for (const g of s.groups) if (!c.groups.some(x => x.name === g)) c.groups.push({ name: g, size: 0 });
    }
    for (const c of Object.values(d.cohorts)) c.groups.sort((a, b) => a.name.localeCompare(b.name, 'ar', { numeric: true }));
  }
  return { depts: out, skipped, unknownRooms: [...unknownRooms], unknownDepts: [...unknownDepts].filter(Boolean) };
}
export function rowsFromLegacy(rows, years) {
  return rows.map(r => ({ day: r[0], period: r[1], year: years[r[2] - 1], dept: r[3], subject: r[4], location: r[5], joint: r[6] ? 'نعم' : '' }));
}
export function rowsFromSheet(aoa) {
  const hi = aoa.findIndex(r => r && r.some(c => /^(اليوم|day)$/i.test(String(c ?? '').trim())));
  if (hi < 0) return null;
  const h = aoa[hi].map(c => String(c ?? '').trim());
  const col = (...k) => h.findIndex(x => k.some(y => x === y || x.toLowerCase() === y));
  const c = { day: col('اليوم', 'day'), period: col('المحاضرة', 'الفترة', 'period'), year: col('السنة', 'year'), dept: col('القسم', 'dept'), subject: col('المادة والفئة', 'المادة', 'subject'), location: col('القاعة أو المخبر', 'القاعة', 'المكان', 'location'), joint: col('مشتركة', 'joint'), teacher: col('المدرّس', 'المدرس', 'teacher'), groups: col('الفئات', 'الفئة', 'groups'), kind: col('النوع', 'kind'), len: col('المدة', 'عدد الفترات', 'len') };
  return aoa.slice(hi + 1).filter(r => r && r.some(x => String(x ?? '').trim())).map(r => Object.fromEntries(Object.entries(c).map(([k, i]) => [k, i >= 0 ? r[i] : ''])));
}

/* ---------- الترتيب التلقائي لبرنامج قسم ---------- */
function rng(seed) { let a = seed >>> 0 || 1; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const newDetail = () => ({ offDay: 0, offRoom: 0, moved: 0, stu: 0, gaps: 0, holes: 0, over: 0, cap: 0, teacher: 0, room: 0, groups: [] });
/**
 * o: {deptId, years[], mode:'full'|'rooms', days:Set, consecutive, strict, avoidLast, maxPerDay, rooms:Set, fixed:Set, seed}
 * ctx: {depts, rooms, sem}
 */
export function autoArrange(o, ctx) {
  const { depts, rooms, sem } = ctx;
  const D = sem.days, NS = sem.slots.length, di = d => D.indexOf(d), K = (d, p, r) => d + '|' + p + '|' + r;
  const dept = depts[o.deptId];
  const scope = (dept.sessions || []).filter(s => o.years.includes(s.year));
  const scopeIds = new Set(scope.map(s => s.id));
  const occ = {}, tOcc = {};
  for (const s of flatten(depts)) {
    if (scopeIds.has(s.id)) continue;
    for (const p of covers(s)) {
      if (s.room) occ[K(s.day, p, s.room)] = (occ[K(s.day, p, s.room)] || 0) + 1;
      const t = normTeacher(s.teacher); if (t) tOcc[s.day + '|' + p + '|' + t] = 1;
    }
  }
  const roomById = Object.fromEntries(rooms.map(r => [r.id, r]));
  const units = scope.map(s => ({ s, len: s.len || 1, year: s.year, g: s.groups || [], size: sessionSize(dept, s), teacher: normTeacher(s.teacher), wantLab: s.kind === 'lab',
    origDay: s.day, origSlot: s.slot, origRoom: s.room || '', day: s.day, slot: s.slot, room: s.room || '' }));
  units.forEach(u => {
    const fixed = u.s.joint || o.fixed.has(u.s.subject);
    u.timeFixed = fixed || o.mode === 'rooms';
    u.roomFixed = fixed || (u.origRoom && roomById[u.origRoom]?.type === 'lab');
  });
  const movable = units.filter(u => !(u.timeFixed && u.roomFixed));
  const cohorts = {};
  for (const y of o.years) { const gs = (dept.cohorts?.[y]?.groups || []).map(g => g.name); const used = [...new Set(scope.filter(s => s.year === y).flatMap(s => s.groups || []))]; cohorts[y] = [...new Set([...gs, ...used])]; if (!cohorts[y].length) cohorts[y] = ['*']; }
  const sOcc = {};
  const put = (u, sg) => { if (!u.room || u.day == null) return; for (let p = u.slot; p < u.slot + u.len; p++) { const k = K(u.day, p, u.room); sOcc[k] = (sOcc[k] || 0) + sg; } };
  const free = (d, s, len, r) => { for (let p = s; p < s + len; p++) { const k = K(d, p, r); if ((occ[k] || 0) + (sOcc[k] || 0) > 0) return false; } return true; };
  const hit = (a, b) => !a.length || !b.length || a.some(x => b.includes(x));
  function score(Dt) {
    let pen = 0; const placed = units.filter(u => u.day != null);
    for (const u of placed) {
      if (o.days.size && !o.days.has(u.day)) { pen += 25 * u.len; if (Dt) Dt.offDay += u.len; }
      if (o.avoidLast && u.slot + u.len >= NS) pen += 3;
      if (u.room && !u.roomFixed && o.rooms.size && !o.rooms.has(u.room)) { pen += 6 * u.len; if (Dt) Dt.offRoom += u.len; }
      if (u.room && u.size && roomById[u.room]?.capacity < u.size) { pen += 40; if (Dt) Dt.cap++; }
      if (u.teacher) for (let p = u.slot; p < u.slot + u.len; p++) if (tOcc[u.day + '|' + p + '|' + u.teacher]) { pen += 60; if (Dt) Dt.teacher++; }
      if (u.day !== u.origDay || u.slot !== u.origSlot) { pen += u.len; if (Dt) Dt.moved += 1; } else if (u.room !== u.origRoom) { pen += 0.5; if (Dt) Dt.moved += 1; }
    }
    // تضارب القاعات: مع الأقسام الأخرى، وبين محاضرات القسم نفسه
    const rSlot = {};
    for (const u of placed) if (u.room && !u.s.joint) for (let p = u.slot; p < u.slot + u.len; p++) { const k = K(u.day, p, u.room); if (occ[k] || rSlot[k]) { pen += 500; if (Dt) Dt.room++; } rSlot[k] = 1; }
    const tSlot = {};
    for (const u of placed) if (u.teacher) for (let p = u.slot; p < u.slot + u.len; p++) { const k = u.day + '|' + p + '|' + u.teacher; if (tSlot[k]) { pen += 60; if (Dt) Dt.teacher++; } tSlot[k] = 1; }
    for (const y of o.years) {
      const us = placed.filter(u => u.year === y), slot = {};
      for (const u of us) for (let p = u.slot; p < u.slot + u.len; p++) (slot[u.day + '|' + p] ||= []).push(u);
      for (const k in slot) { const a = slot[k]; for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) if (hit(a[i].g, a[j].g)) { pen += 1000; if (Dt) Dt.stu++; } }
      for (const g of cohorts[y]) {
        const per = {};
        for (const u of us) if (g === '*' || !u.g.length || u.g.includes(g)) for (let p = u.slot; p < u.slot + u.len; p++) (per[u.day] ||= new Set()).add(p);
        const ds = Object.keys(per).map(di).sort((a, b) => a - b);
        pen += 10 * ds.length;
        if (o.consecutive && ds.length) { const gp = (ds[ds.length - 1] - ds[0] + 1) - ds.length; pen += 15 * gp; if (Dt) Dt.gaps += gp; }
        for (const d in per) { const ps = [...per[d]], n = ps.length, h = (Math.max(...ps) - Math.min(...ps) + 1) - n; pen += 4 * h; if (Dt) Dt.holes += h; if (n > o.maxPerDay) { pen += 20 * (n - o.maxPerDay); if (Dt) Dt.over += n - o.maxPerDay; } }
        if (Dt) Dt.groups.push({ y, g, days: ds.map(i => D[i]) });
      }
    }
    return pen;
  }
  const dayList = o.strict && o.days.size ? D.filter(d => o.days.has(d)) : D;
  function pickRoom(u, d, s) {
    if (u.roomFixed) return !u.origRoom || free(d, s, u.len, u.origRoom) ? u.origRoom : null;
    let best = null, bs = 1e9;
    for (const r of rooms) {
      if ((r.type === 'lab') !== u.wantLab || !free(d, s, u.len, r.id)) continue;
      const c = (o.rooms.size && !o.rooms.has(r.id) ? 6 : 0) + (r.id !== u.origRoom ? 0.5 : 0) + (u.size && r.capacity < u.size ? 40 : (r.capacity - u.size) / 200);
      if (c < bs) { bs = c; best = r.id; }
    }
    return best ?? (u.origRoom && free(d, s, u.len, u.origRoom) ? u.origRoom : null);
  }
  function bestMove(u) {
    put(u, -1); const keep = { day: u.day, slot: u.slot, room: u.room };
    let best = null, bsc = Infinity;
    if (keep.day != null && (!keep.room || free(keep.day, keep.slot, u.len, keep.room))) { bsc = score(); best = keep; }
    const cands = u.timeFixed ? [[u.origDay, u.origSlot]] : dayList.flatMap(d => Array.from({ length: NS - u.len + 1 }, (_, p) => [d, p]));
    for (const [d, s] of cands) { const r = pickRoom(u, d, s); if (r == null) continue; u.day = d; u.slot = s; u.room = r; const sc = score(); if (sc < bsc - 1e-9) { bsc = sc; best = { day: d, slot: s, room: r }; } }
    if (!best) best = keep.day != null ? keep : { day: u.origDay, slot: u.origSlot, room: u.origRoom };
    Object.assign(u, best); put(u, 1);
  }
  const snap = () => units.map(u => [u.day, u.slot, u.room]);
  const load = arr => { for (const k in sOcc) delete sOcc[k]; units.forEach((u, i) => { [u.day, u.slot, u.room] = arr[i]; }); units.forEach(u => put(u, 1)); };
  units.forEach(u => put(u, 1));
  const base = snap(), before = newDetail(); score(before);
  let bestArr = base, bestSc = score();
  const runs = o.mode === 'rooms' ? 2 : 6;
  for (let r = 0; r < runs; r++) {
    const R = rng(o.seed * 977 + r + 1);
    load(base);
    if (r > 0 && o.mode !== 'rooms') { for (const u of movable) if (!u.timeFixed) { put(u, -1); u.day = null; } for (const u of [...movable].sort((a, b) => b.len - a.len || R() - 0.5)) if (!u.timeFixed) bestMove(u); }
    for (let pass = 0; pass < 20; pass++) { const b0 = score(); for (const u of [...movable].sort(() => R() - 0.5)) bestMove(u); if (score() >= b0 - 1e-9) break; }
    const sc = score(); if (sc < bestSc - 1e-9) { bestSc = sc; bestArr = snap(); }
  }
  load(bestArr); const after = newDetail(); score(after);
  const changes = units.filter(u => u.day !== u.s.day || u.slot !== u.s.slot || u.room !== (u.s.room || '')).map(u => ({ id: u.s.id, day: u.day, slot: u.slot, room: u.room }));
  return { changes, before, after };
}
