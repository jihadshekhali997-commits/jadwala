// ⚙️ إعدادات الربط مع Firebase
// 1) الصق هنا إعدادات مشروعك من Firebase Console > Project settings > Your apps > Web app
// 2) اكتب بريد مالك النظام (أول مدير) — ويجب أن يطابق البريد في ملف firestore.rules
// إذا تُركت apiKey فارغة يعمل النظام في "وضع التجربة" ويحفظ في المتصفح فقط.
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSy...",
  authDomain: "jadwala-353a8.firebaseapp.com",
  projectId: "jadwala-353a8",
  storageBucket: "...",
  messagingSenderId: "...",
  appId: "..."
};
export const OWNER_EMAIL = 'jihad97shekh@gmail.com';