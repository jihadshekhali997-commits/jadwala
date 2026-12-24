// الربط مع Firebase: الدخول (Authentication) وقاعدة البيانات (Firestore)
// بنية البيانات:
//   users/{uid}                       ملف المستخدم وصلاحيته
//   config/college , config/rooms     إعدادات الكلية والقاعات
//   semesters/{sid}                   الفصل
//   semesters/{sid}/depts/{deptId}    برنامج كل قسم في مستند واحد
//   exams/{eid}                       الدورة الامتحانية
//   exams/{eid}/depts/{deptId}        امتحانات كل قسم وحالة اعتمادها
import { initializeApp, deleteApp } from './vendor/firebase-app.js';
import * as A from './vendor/firebase-auth.js';
import * as F from './vendor/firebase-firestore.js';

/* البيانات القادمة من الخادم تُنظَّف قبل عرضها، حتى لا يستطيع حساب قسم حقن شيفرة في صفحة المدير */
const plain = v => String(v ?? '').replace(/[<>"'&`]/g, '');
const int = (v, d = 0) => Number.isFinite(+v) ? Math.trunc(+v) : d;
function cleanDept(d = {}) {
  return {
    ...d,
    sessions: (Array.isArray(d.sessions) ? d.sessions : []).map(s => ({
      ...s, id: plain(s.id), year: String(s.year ?? ''), day: plain(s.day), room: String(s.room ?? ''),
      slot: Math.max(0, int(s.slot)), len: Math.max(1, int(s.len, 1)), kind: s.kind === 'lab' ? 'lab' : 'theory', joint: !!s.joint,
      subject: String(s.subject ?? ''), teacher: String(s.teacher ?? ''), note: String(s.note ?? ''),
      groups: (Array.isArray(s.groups) ? s.groups : []).map(String)
    })),
    cohorts: Object.fromEntries(Object.entries(d.cohorts || {}).map(([y, c]) => [y, {
      students: Math.max(0, int(c?.students)),
      groups: (Array.isArray(c?.groups) ? c.groups : []).map(g => ({ name: String(g?.name ?? ''), size: Math.max(0, int(g?.size)) }))
    }]))
  };
}
const EX_ST = ['draft', 'submitted', 'approved', 'returned'];
function cleanExamDept(d = {}) {
  return { ...d, status: EX_ST.includes(d.status) ? d.status : 'draft', note: String(d.note ?? ''), items: (Array.isArray(d.items) ? d.items : []).map(i => ({
    id: plain(i?.id), subject: String(i?.subject ?? ''), year: String(i?.year ?? ''), note: String(i?.note ?? ''), students: Math.max(0, int(i?.students)), carry: Math.max(0, int(i?.carry)), carryOnly: !!i?.carryOnly, mixed: !!i?.mixed,
    date: /^\d{4}-\d\d-\d\d$/.test(i?.date) ? i.date : '', slot: i?.slot == null ? null : Math.max(0, int(i.slot)),
    rooms: (Array.isArray(i?.rooms) ? i.rooms : []).map(r => ({ id: String(r?.id ?? ''), seats: Math.max(0, int(r?.seats)), proctor: String(r?.proctor ?? '') })) })) };
}
const noUndef = x => JSON.parse(JSON.stringify(x)); // Firestore يرفض القيم undefined

export function createFirebaseBackend(config, { emulator } = {}) {
  const app = initializeApp(config);
  const auth = A.getAuth(app);
  auth.languageCode = 'ar';
  if (emulator) A.connectAuthEmulator(auth, emulator, { disableWarnings: true });
  // نسخة محلية من البيانات: فتح أسرع واستهلاك أقل للحصة المجانية مع الإنترنت الضعيف
  const db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });

  const collegeRef = F.doc(db, 'config', 'college'), roomsRef = F.doc(db, 'config', 'rooms');
  const semRef = sid => F.doc(db, 'semesters', sid);
  const deptRef = (sid, did) => F.doc(db, 'semesters', sid, 'depts', did);
  const examRef = id => F.doc(db, 'exams', id), exDeptRef = (id, did) => F.doc(db, 'exams', id, 'depts', did);
  const exDeptDoc = (d, who) => ({ items: noUndef(d.items || []), status: d.status || 'draft', note: String(d.note || ''), updatedAt: F.serverTimestamp(), updatedBy: String(who || '') });
  const exMap = l => Object.fromEntries(l.map(({ id, ...d }) => [id, cleanExamDept(d)]));
  const deptDoc = (d, who) => ({ sessions: noUndef(d.sessions || []), cohorts: noUndef(d.cohorts || {}), updatedAt: F.serverTimestamp(), updatedBy: String(who || '') });

  // نتيجة "فارغة" من النسخة المحلية وقت انقطاع الإنترنت ليست فراغاً حقيقياً: ننتظر جواب الخادم
  function watchDoc(ref, cb, onErr) {
    let last;
    return F.onSnapshot(ref, { includeMetadataChanges: true }, sn => {
      if (!sn.exists() && sn.metadata.fromCache) return;
      const data = sn.exists() ? sn.data() : null, key = JSON.stringify(data);
      if (key === last) return; last = key; cb(data);
    }, onErr);
  }
  function watchList(q, cb, onErr) {
    let first = true;
    return F.onSnapshot(q, { includeMetadataChanges: true }, sn => {
      if (sn.empty && sn.metadata.fromCache) return;
      if (!first && !sn.docChanges().length) return;
      first = false; cb(sn.docs.map(d => ({ id: d.id, ...d.data() })));
    }, onErr);
  }

  return {
    mode: 'firebase',
    onAuth: cb => A.onAuthStateChanged(auth, u => cb(u ? { uid: u.uid, email: (u.email || '').toLowerCase() } : null)),
    signIn: (email, pw) => A.signInWithEmailAndPassword(auth, email.trim(), pw),
    signOut: () => A.signOut(auth),
    signUpOwner: (email, pw) => A.createUserWithEmailAndPassword(auth, email.trim().toLowerCase(), pw),
    resetPassword: email => A.sendPasswordResetEmail(auth, email.trim()),
    // إنشاء حساب لغيرك عبر نسخة ثانية من التطبيق، حتى لا يخرج المدير من حسابه
    async createUser(email, pw) {
      const second = initializeApp(config, 'create-' + Date.now());
      try {
        const a2 = A.initializeAuth(second, { persistence: A.inMemoryPersistence });
        if (emulator) A.connectAuthEmulator(a2, emulator, { disableWarnings: true });
        const c = await A.createUserWithEmailAndPassword(a2, email.trim().toLowerCase(), pw);
        const uid = c.user.uid; await A.signOut(a2); return uid;
      } finally { await deleteApp(second); }
    },
    async getProfile(uid) { const s = await F.getDoc(F.doc(db, 'users', uid)); return s.exists() ? s.data() : null; },
    setProfile: (uid, data) => F.setDoc(F.doc(db, 'users', uid), noUndef(data), { merge: true }),
    async listUsers() { const s = await F.getDocs(F.collection(db, 'users')); return s.docs.map(d => ({ uid: d.id, ...d.data() })); },

    watchConfig(cb, onErr) {
      const st = {}; const fire = () => { if ('college' in st && 'rooms' in st) cb({ college: st.college, rooms: st.rooms }); };
      const a = watchDoc(collegeRef, d => { st.college = d; fire(); }, onErr);
      const b = watchDoc(roomsRef, d => { st.rooms = d?.items || []; fire(); }, onErr);
      return () => { a(); b(); };
    },
    saveCollege: data => F.setDoc(collegeRef, noUndef(data)),
    saveRooms: rooms => F.setDoc(roomsRef, { items: noUndef(rooms) }),

    watchSemesters: (cb, onErr) => watchList(F.collection(db, 'semesters'), cb, onErr),
    watchPublished: (cb, onErr) => watchList(F.query(F.collection(db, 'semesters'), F.where('published', '==', true)), cb, onErr),
    async saveSemester(id, data) { const ref = id ? semRef(id) : F.doc(F.collection(db, 'semesters')); await F.setDoc(ref, noUndef(data), { merge: true }); return ref.id; },
    async deleteSemester(id) {
      const ds = await F.getDocs(F.collection(db, 'semesters', id, 'depts')), b = F.writeBatch(db);
      ds.docs.forEach(d => b.delete(d.ref)); b.delete(semRef(id)); await b.commit();
    },

    watchDepts(sid, cb, onErr) {
      // فصل بلا برامج بعد: نتيجة فارغة مؤكدة من الخادم تمرّ، والفارغة من النسخة المحلية تُنتظر
      return watchList(F.collection(db, 'semesters', sid, 'depts'), l => cb(Object.fromEntries(l.map(({ id, ...d }) => [id, cleanDept(d)]))), onErr);
    },
    // قراءة مباشرة من الخادم، تُستخدم قبل النسخ والحذف وتغيير أسماء السنوات
    async getDepts(sid) { const s = await F.getDocsFromServer(F.collection(db, 'semesters', sid, 'depts')); return Object.fromEntries(s.docs.map(d => [d.id, cleanDept(d.data())])); },
    /* الحفظ داخل معاملة: تُقرأ برامج كل الأقسام، ويُعاد فحص التضارب، ثم يُكتب القسم.
       إذا حفظ قسم آخر في اللحظة نفسها يعيد Firestore المعاملة على البيانات الجديدة، فلا تُحجز القاعة مرتين. */
    updateDept(sid, deptId, deptIds, mutator, who) {
      const ids = [...new Set([...deptIds, deptId])];
      return F.runTransaction(db, async tx => {
        const [semSn, ...sns] = await Promise.all([tx.get(semRef(sid)), ...ids.map(i => tx.get(deptRef(sid, i)))]);
        if (!semSn.exists()) throw new Error('هذا الفصل لم يعد موجوداً.');
        const fresh = {}; sns.forEach((s, i) => { if (s.exists()) fresh[ids[i]] = cleanDept(s.data()); });
        const next = mutator(fresh, semSn.data());
        tx.set(deptRef(sid, deptId), deptDoc(next, who));
        return next;
      });
    },
    /* ---- الامتحانات: الطلاب يقرؤون المنشور والمعتمد فقط ---- */
    watchExams: (pub, cb, onErr) => watchList(pub ? F.query(F.collection(db, 'exams'), F.where('published', '==', true)) : F.collection(db, 'exams'), cb, onErr),
    async listExams() { const s = await F.getDocs(F.collection(db, 'exams')); return s.docs.map(d => ({ id: d.id, ...d.data() })); },
    async saveExam(id, data) { const ref = id ? examRef(id) : F.doc(F.collection(db, 'exams')); await F.setDoc(ref, noUndef(data), { merge: true }); return ref.id; },
    async deleteExam(id) { const ds = await F.getDocs(F.collection(db, 'exams', id, 'depts')), b = F.writeBatch(db); ds.docs.forEach(d => b.delete(d.ref)); b.delete(examRef(id)); await b.commit(); },
    watchExamDepts(id, pub, cb, onErr) { const c = F.collection(db, 'exams', id, 'depts'); return watchList(pub ? F.query(c, F.where('status', '==', 'approved')) : c, l => cb(exMap(l)), onErr); },
    async getExamDepts(id) { const s = await F.getDocsFromServer(F.collection(db, 'exams', id, 'depts')); return exMap(s.docs.map(d => ({ id: d.id, ...d.data() }))); },
    updateExamDept(id, deptId, deptIds, mutator, who) {
      const ids = [...new Set([...deptIds, deptId])];
      return F.runTransaction(db, async tx => {
        const [ex, ...sns] = await Promise.all([tx.get(examRef(id)), ...ids.map(i => tx.get(exDeptRef(id, i)))]);
        if (!ex.exists()) throw new Error('هذه الدورة لم تعد موجودة.');
        const fresh = {}; sns.forEach((s, i) => { if (s.exists()) fresh[ids[i]] = cleanExamDept(s.data()); });
        const next = mutator(fresh, ex.data()); tx.set(exDeptRef(id, deptId), exDeptDoc(next, who)); return next;
      });
    },
    async writeExamDepts(id, map, who) { const b = F.writeBatch(db); for (const [k, d] of Object.entries(map)) b.set(exDeptRef(id, k), exDeptDoc(d, who)); await b.commit(); },
    async writeDepts(sid, map, who) { const b = F.writeBatch(db); for (const [id, d] of Object.entries(map)) b.set(deptRef(sid, id), deptDoc(d, who)); await b.commit(); }
  };
}

const MSG = {
  'auth/invalid-credential': 'البريد أو كلمة المرور غير صحيحة.', 'auth/wrong-password': 'البريد أو كلمة المرور غير صحيحة.', 'auth/user-not-found': 'البريد أو كلمة المرور غير صحيحة.',
  'auth/invalid-email': 'صيغة البريد الإلكتروني غير صحيحة.', 'auth/email-already-in-use': 'هذا البريد مستخدم لحساب آخر.', 'auth/weak-password': 'كلمة المرور ضعيفة، استخدم 6 أحرف على الأقل.',
  'auth/too-many-requests': 'محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة.', 'auth/network-request-failed': 'لا يوجد اتصال بالإنترنت.', 'auth/user-disabled': 'هذا الحساب موقوف.',
  'auth/operation-not-allowed': 'فعّل "Email/Password" من Firebase > Authentication > Sign-in method.', 'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'قيمة apiKey في js/config.js غير صحيحة.',
  'permission-denied': 'ليست لديك صلاحية لهذه العملية. إن كنت المالك فتأكد من نشر firestore.rules ومن تطابق البريد فيه.', 'unavailable': 'تعذّر الوصول إلى الخادم. تحقق من الإنترنت ولم يُحفظ التغيير.',
  'resource-exhausted': 'انتهت الحصة المجانية لهذا اليوم. أعد المحاولة غداً.', 'aborted': 'حفظ قسم آخر في اللحظة نفسها. أعد المحاولة.', 'failed-precondition': 'تعذّر تنفيذ العملية. حدّث الصفحة وأعد المحاولة.', 'not-found': 'لم تُنشأ قاعدة بيانات Firestore في المشروع بعد.'
};
export const errText = e => MSG[e?.code] || e?.message || String(e);
