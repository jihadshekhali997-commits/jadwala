// وضع التجربة: يعمل بلا Firebase ويحفظ في متصفحك فقط (لتجربة النظام قبل ربطه)
import { DEFAULT_DEPARTMENTS, DEFAULT_YEARS, DEFAULT_BUILDINGS, DEFAULT_DAYS, DEFAULT_SLOTS, defaultRooms, LEGACY_ROWS } from './seed.js';
import { buildFromRows, rowsFromLegacy } from './logic.js';

const KEY = 'qaat_demo_v2';
export const DEMO_USERS = [
  { email: 'admin@demo.edu', pw: 'demo1234', name: 'مدير النظام', role: 'admin', dept: '' },
  { email: 'affairs@demo.edu', pw: 'demo1234', name: 'مدير الشؤون العلمية', role: 'affairs', dept: '' },
  { email: 'telecom@demo.edu', pw: 'demo1234', name: 'مسؤول قسم الاتصالات', role: 'dept', dept: 'telecom' },
  { email: 'cs@demo.edu', pw: 'demo1234', name: 'مسؤول قسم الحاسوب', role: 'dept', dept: 'cs' }
];
const fail = (code, message) => { const e = new Error(message || code); e.code = code; throw e; };
const clone = x => JSON.parse(JSON.stringify(x));

function initialStore() {
  const rooms = defaultRooms();
  const college = { name: 'كلية العلوم الطبيعية والتكنولوجيا', departments: DEFAULT_DEPARTMENTS, years: DEFAULT_YEARS, buildings: DEFAULT_BUILDINGS, currentSemester: 'S-demo' };
  const sem = { name: 'الفصل الأول 2026-2027', status: 'open', published: true, days: DEFAULT_DAYS, slots: DEFAULT_SLOTS, createdAt: Date.now() };
  const built = buildFromRows(rowsFromLegacy(LEGACY_ROWS, DEFAULT_YEARS), { departments: DEFAULT_DEPARTMENTS, years: DEFAULT_YEARS, rooms, sem });
  // أعداد طلاب تقريبية للتجربة
  for (const d of Object.values(built.depts)) for (const c of Object.values(d.cohorts)) { c.groups.forEach(g => g.size = 30); c.students = c.groups.length ? c.groups.length * 30 : 45; }
  const users = {};
  DEMO_USERS.forEach((u, i) => { users['u' + i] = { email: u.email, pw: u.pw, profile: { email: u.email, name: u.name, role: u.role, dept: u.dept, active: true } }; });
  return { users, config: { college, rooms }, semesters: { 'S-demo': sem }, depts: { 'S-demo': built.depts }, session: null };
}

export function createDemoBackend() {
  let st;
  try { st = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { st = null; }
  if (!st) st = initialStore();
  st.exams ||= {}; st.examDepts ||= {};
  const subs = { auth: new Set(), config: new Set(), sems: new Set(), depts: new Set(), exams: new Set(), exd: new Set() };
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const fire = (k, ...a) => queueMicrotask(() => subs[k].forEach(f => f(...a)));
  const me = () => st.session && st.users[st.session] ? { uid: st.session, ...st.users[st.session].profile } : null;
  const isAdmin = () => me()?.role === 'admin' && me()?.active;
  const notifyAll = () => { fire('config'); fire('sems'); fire('depts'); fire('exams'); fire('exd'); };
  const coord = () => ['admin', 'affairs'].includes(me()?.role) && me()?.active;
  window.addEventListener('storage', e => { if (e.key === KEY) { try { st = JSON.parse(e.newValue); notifyAll(); } catch (_) {} } });
  const authUser = () => st.session ? { uid: st.session, email: st.users[st.session].email } : null;

  return {
    mode: 'demo',
    reset() { st = initialStore(); persist(); location.reload(); },
    onAuth(cb) { const f = () => cb(authUser()); subs.auth.add(f); queueMicrotask(f); return () => subs.auth.delete(f); },
    async signIn(email, pw) {
      const e = email.trim().toLowerCase();
      const id = Object.keys(st.users).find(k => st.users[k].email === e);
      if (!id || st.users[id].pw !== pw) fail('auth/invalid-credential');
      st.session = id; persist(); fire('auth');
    },
    async signOut() { st.session = null; persist(); fire('auth'); },
    async signUpOwner() { fail('demo', 'في وضع التجربة استخدم الحسابات الجاهزة.'); },
    async resetPassword() { fail('demo', 'في وضع التجربة لا تُرسل رسائل بريد.'); },
    async createUser(email, pw) {
      if (!isAdmin()) fail('permission-denied');
      const e = email.trim().toLowerCase();
      if (Object.values(st.users).some(u => u.email === e)) fail('auth/email-already-in-use');
      if ((pw || '').length < 6) fail('auth/weak-password');
      const id = 'u' + Date.now(); st.users[id] = { email: e, pw, profile: null }; persist(); return id;
    },
    async getProfile(uid) { return clone(st.users[uid]?.profile || null); },
    async setProfile(uid, data) { if (!isAdmin()) fail('permission-denied'); st.users[uid].profile = { ...(st.users[uid].profile || {}), ...clone(data) }; persist(); },
    async listUsers() { if (!isAdmin()) fail('permission-denied'); return Object.entries(st.users).filter(([, u]) => u.profile).map(([uid, u]) => ({ uid, ...clone(u.profile) })); },

    watchConfig(cb) { const f = () => cb(clone({ college: st.config.college, rooms: st.config.rooms })); subs.config.add(f); queueMicrotask(f); return () => subs.config.delete(f); },
    async saveCollege(data) { if (!isAdmin()) fail('permission-denied'); st.config.college = clone(data); persist(); fire('config'); },
    async saveRooms(rooms) { if (!isAdmin()) fail('permission-denied'); st.config.rooms = clone(rooms); persist(); fire('config'); },

    watchSemesters(cb) { const f = () => cb(Object.entries(st.semesters).map(([id, s]) => ({ id, ...clone(s) }))); subs.sems.add(f); queueMicrotask(f); return () => subs.sems.delete(f); },
    watchPublished(cb) { const f = () => cb(Object.entries(st.semesters).filter(([, s]) => s.published).map(([id, s]) => ({ id, ...clone(s) }))); subs.sems.add(f); queueMicrotask(f); return () => subs.sems.delete(f); },
    async saveSemester(id, data) { if (!isAdmin()) fail('permission-denied'); const sid = id || ('S' + Date.now().toString(36)); st.semesters[sid] = { ...(st.semesters[sid] || {}), ...clone(data) }; st.depts[sid] ||= {}; persist(); fire('sems'); return sid; },
    async deleteSemester(id) { if (!isAdmin()) fail('permission-denied'); delete st.semesters[id]; delete st.depts[id]; persist(); fire('sems'); fire('depts'); },

    async getDepts(semId) { return clone(st.depts[semId] || {}); },
    watchDepts(semId, cb) { const f = () => cb(clone(st.depts[semId] || {})); subs.depts.add(f); queueMicrotask(f); return () => subs.depts.delete(f); },
    async updateDept(semId, deptId, deptIds, mutator, who) {
      const u = me(); const sem = st.semesters[semId];
      if (!u?.active || !(u.role === 'admin' || (u.role === 'dept' && u.dept === deptId && sem?.status === 'open'))) fail('permission-denied');
      const next = mutator(clone(st.depts[semId] || {}), clone(sem));
      (st.depts[semId] ||= {})[deptId] = { ...clone(next), updatedAt: Date.now(), updatedBy: who };
      persist(); fire('depts'); return next;
    },
    watchExams(pub, cb) { const f = () => cb(Object.entries(st.exams).filter(([, e]) => !pub || e.published).map(([id, e]) => ({ id, ...clone(e) }))); subs.exams.add(f); queueMicrotask(f); return () => subs.exams.delete(f); },
    async listExams() { return Object.entries(st.exams).map(([id, e]) => ({ id, ...clone(e) })); },
    async saveExam(id, data) { if (!coord()) fail('permission-denied'); const eid = id || ('E' + Date.now().toString(36)); st.exams[eid] = { ...(st.exams[eid] || {}), ...clone(data) }; st.examDepts[eid] ||= {}; persist(); fire('exams'); return eid; },
    async deleteExam(id) { if (!coord()) fail('permission-denied'); delete st.exams[id]; delete st.examDepts[id]; persist(); fire('exams'); },
    watchExamDepts(id, pub, cb) { const f = () => cb(clone(Object.fromEntries(Object.entries(st.examDepts[id] || {}).filter(([, d]) => !pub || d.status === 'approved')))); subs.exd.add(f); queueMicrotask(f); return () => subs.exd.delete(f); },
    async getExamDepts(id) { return clone(st.examDepts[id] || {}); },
    async updateExamDept(id, deptId, deptIds, mutator, who) {
      const u = me(); if (!coord() && !(u?.active && u.role === 'dept' && u.dept === deptId && st.exams[id]?.status === 'open')) fail('permission-denied');
      const next = mutator(clone(st.examDepts[id] || {}), clone(st.exams[id])); st.examDepts[id][deptId] = { ...clone(next), updatedAt: Date.now(), updatedBy: who }; persist(); fire('exd'); return next;
    },
    async writeExamDepts(id, map, who) { if (!coord()) fail('permission-denied'); for (const [k, d] of Object.entries(map)) st.examDepts[id][k] = { ...clone(d), updatedAt: Date.now(), updatedBy: who }; persist(); fire('exd'); },
    async writeDepts(semId, map, who) {
      if (!isAdmin()) fail('permission-denied');
      st.depts[semId] ||= {};
      for (const [id, d] of Object.entries(map)) st.depts[semId][id] = { ...clone(d), updatedAt: Date.now(), updatedBy: who };
      persist(); fire('depts');
    }
  };
}
export const demoErrText = e => ({ 'auth/invalid-credential': 'البريد أو كلمة المرور غير صحيحة.', 'auth/email-already-in-use': 'هذا البريد مستخدم لحساب آخر.', 'auth/weak-password': 'كلمة المرور ضعيفة، استخدم 6 أحرف على الأقل.', 'permission-denied': 'ليست لديك صلاحية لهذه العملية.' }[e?.code] || e?.message || String(e));
