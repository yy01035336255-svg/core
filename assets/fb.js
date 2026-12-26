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
    if (r.auth.currentUser) return r.auth.currentUser;
    /* لو رجعنا من إعادة توجيه جوجل، الجلسة بتتحل هنا */
    var redirected = await redirectResult();
    return redirected || r.auth.currentUser;
  }

  async function signIn() {
    var r = await init();
    var provider = new mods.auth.GoogleAuthProvider();
    try {
      var res = await r.auth.signInWithPopup(r.auth, provider);
      return res && res.user ? res.user : null;
    } catch (error) {
      /* المتصفح منع النافذة أو قفلها — نكمل بإعادة التوجيه */
      await mods.auth.signInWithRedirect(r.auth, provider);
      return null;
    }
  }

  /* نتيجة الدخول بعد إعادة التوجيه (بترجع المستخدم أول ما الصفحة تفتح تاني) */
  async function redirectResult() {
    try {
      var r = await init();
      var res = await mods.auth.getRedirectResult(r.auth);
      return res && res.user ? res.user : null;
    } catch (error) { return null; }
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

  /* بنحل نتيجة الدخول بعد إعادة التوجيه بدري — قبل أي راوتر يمسح عنوان الصفحة */
  (function earlyRedirect() {
    try {
      var here = String(location.href || "");
      var saved = "";
      try { saved = sessionStorage.getItem("core.fb.ret") || ""; } catch (e) {}
      if (here.indexOf("apiKey=") === -1 && here.indexOf("__/auth") === -1 && here.indexOf("authType=") === -1) {
        if (!saved) return;
        /* العنوان اتسمى قبل كده — بنرجّعه لحظة قراءة النتيجة وبعدها ننضّفه */
        try { history.replaceState(null, "", saved); } catch (e) { return; }
      }
      try { sessionStorage.removeItem("core.fb.ret"); } catch (e) {}
      init().then(function (r) {
        return mods.auth.getRedirectResult(r.auth);
      }).then(function (res) {
        if (res && res.user) {
          window.__fbUser = res.user;
          try { document.dispatchEvent(new CustomEvent("core:fb-user", { detail: { email: res.user.email, uid: res.user.uid } })); } catch (e) {}
        }
      }).catch(function () {});
    } catch (error) {}
  })();

  /* مرآة: بيكتب نفس الصف في Firestore جانب Supabase (dual write) من غير ما يعطّل حاجة */
  function mirror(collection, id, data) {
    try {
      if (((window.YC_CONFIG || {}).backend || "") !== "firebase") return;
      var docId = id ? String(id) : ("r" + hash(JSON.stringify(data || {})));
      docId = docId.replace(/[\/]/g, "_").slice(0, 200);
      setDoc(collection, docId, data || {}).catch(function () {});
    } catch (error) {}
  }

  /* محاولة ربط هادئة: نافذة جوجل بوقت محدود. لو فشلت أو اتقفلت، بترجع null من غير ما توقف أي حاجة */
  async function linkQuietly() {
    try {
      var r = await init();
      if (r.auth.currentUser) return r.auth.currentUser;
      var provider = new mods.auth.GoogleAuthProvider();
      var popup = mods.auth.signInWithPopup(r.auth, provider);
      var timeout = new Promise(function (resolve) { setTimeout(function () { resolve(null); }, 20000); });
      var res = await Promise.race([popup.then(function (x) { return x && x.user ? x.user : null; }).catch(function () { return null; }), timeout]);
      return res || null;
    } catch (error) { return null; }
  }

  window.YC = window.YC || {};
  window.YC.fb = {
    init: init,
    ready: ready,
    user: user,
    signIn: signIn,
    redirectResult: redirectResult,
    mirror: mirror,
    linkQuietly: linkQuietly,
    signOut: signOut,
    getDoc: getDoc,
    setDoc: setDoc,
    list: list,
    getSettings: getSettings,
    setSettings: setSettings,
    hash: hash
  };
})();
