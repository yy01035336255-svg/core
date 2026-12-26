/* ============================================================
   طبقة Firebase — قراءة وكتابة ودخول
   ------------------------------------------------------------
   بتتحمّل بس لما حد يستخدمها (مفيش تحميل على الفاضي).
   لو أي حاجة فشلت، بترجع خطأ والتطبيق بيرجع لـ Supabase (الخطة البديلة).
   ============================================================ */
(function () {
  var V = "10.12.2";
  var BASE = "https://www.gstatic.com/firebasejs/" + V + "/";
  var mods = null;
  var app = null;
  var auth = null;
  var db = null;

  function cfg() { return (window.YC_CONFIG || {}).firebase || null; }
  function ready() { return !!(app && auth && db); }

  async function load() {
    if (mods) return mods;
    var u = BASE + "firebase-app.js";
    var a = BASE + "firebase-auth.js";
    var f = BASE + "firebase-firestore.js";
    var got = await Promise.all([import(u), import(a), import(f)]);
    mods = { app: got[0], auth: got[1], fs: got[2] };
    return mods;
  }

  async function init() {
    if (ready()) return { app: app, auth: auth, db: db };
    var c = cfg();
    if (!c) throw new Error("مفيش إعداد Firebase في ملف الإعدادات.");
    var m = await load();
    app = m.app.initializeApp(c);
    auth = m.auth.getAuth(app);
    db = m.fs.getFirestore(app);
    return { app: app, auth: auth, db: db };
  }

  async function user() {
    var r = await init();
    return r.auth.currentUser;
  }

  async function signIn() {
    var r = await init();
    var provider = new r.auth.GoogleAuthProvider();
    var res = await r.auth.signInWithPopup(r.auth, provider);
    return res && res.user ? res.user : null;
  }

  async function signOut() {
    if (!ready()) return false;
    await mods.auth.signOut(auth);
    return true;
  }

  async function getDoc(col, id) {
    var r = await init();
    var ref = mods.fs.doc(r.db, col, id);
    var snap = await mods.fs.getDoc(ref);
    return snap.exists() ? snap.data() : null;
  }

  async function setDoc(col, id, data) {
    var r = await init();
    var ref = mods.fs.doc(r.db, col, id);
    await mods.fs.setDoc(ref, data, { merge: true });
    return true;
  }

  async function list(col, max) {
    var r = await init();
    var q = mods.fs.query(mods.fs.collection(r.db, col), mods.fs.limit(max || 200));
    var snap = await mods.fs.getDocs(q);
    var out = [];
    snap.forEach(function (d) { var row = d.data() || {}; row._id = d.id; out.push(row); });
    return out;
  }

  /* مستند الإعدادات: بنقرأ "owner"، ولو مش موجود بناخد نسخة النقل من Supabase كبذرة */
  async function getSettings(sbUserId) {
    var direct = await getDoc("settings", ((window.YC_CONFIG || {}).settingsDoc || "owner"));
    if (direct) return direct;
    if (sbUserId) {
      var legacy = await getDoc("settings", ((window.YC_CONFIG || {}).legacySettingsPrefix || "user_id_") + sbUserId);
      if (legacy) return legacy;
    }
    return null;
  }

  async function setSettings(data) {
    return setDoc("settings", ((window.YC_CONFIG || {}).settingsDoc || "owner"), data);
  }

  function hash(text) {
    var h = 0;
    for (var i = 0; i < text.length; i++) { h = ((h << 5) - h + text.charCodeAt(i)) | 0; }
    return "p" + Math.abs(h).toString(36);
  }

  window.YC = window.YC || {};
  window.YC.fb = {
    init: init,
    ready: ready,
    user: user,
    signIn: signIn,
    signOut: signOut,
    getDoc: getDoc,
    setDoc: setDoc,
    list: list,
    getSettings: getSettings,
    setSettings: setSettings,
    hash: hash
  };
})();
