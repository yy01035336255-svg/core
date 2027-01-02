/* ============================================================
   تحميل طبقة Firebase + أرقام لاتينية مع كل صفحة
   ------------------------------------------------------------
   الملف ده بيتحمّل في الرئيسية وكل الأقسام، فبنضيف الملفات المطلوبة
   قبله في نفس مكانه (document.write وقت التحليل بيحافظ على الترتيب).
   ============================================================ */
(function () {
  try {
    var me = (document.currentScript && document.currentScript.src) || "";
    var base = me.replace(/shared\/auth\.js.*$/, "");
    if (!base) return;
    /* رقم الإصدار بياخده من ?v= بتاع auth.js نفسه، عشان data-api.js يتحرك معاه
       وكل الصفحات تاخد أحدث نسخة. لو مفيش ?v=، بنستخدم المسار العادي (سلوك آمن). */
    var ver = "";
    try { var q = String(me).match(/[?&]v=([^&#]*)/); if (q && q[1]) ver = decodeURIComponent(q[1]); } catch (e1) { ver = ""; }
    var srcs = ["assets/backend-config.js", "assets/fb-rest.js", "assets/data-api.js" + (ver ? "?v=" + ver : ""), "assets/sb-compat.js", "assets/latin-digits.js"];
    for (var i = 0; i < srcs.length; i++) {
      if (document.querySelector('script[data-fb-compat-boot="' + srcs[i] + '"]')) continue;
      /* لو الصفحة حاطّة نفس الملف بنفسها قبلنا (بمسار نسبي أو بنسخة تانية)،
         منحطهاش تاني — كان بيتحمّل مرتين ويتنفّذ مرتين. */
      var bare = String(srcs[i]).replace(/\?.*$/, "");
      if (document.querySelector('script[src*="' + bare + '"]')) continue;
      document.write('<script data-fb-compat-boot="' + srcs[i] + '" src="' + base + srcs[i] + '"><\/script>');
    }
  } catch (e) {}
})();

/* ============================================================
   الدخول الموحّد — مستر يوسف
   ------------------------------------------------------------
   كل الأدوات على نفس الأصل (نفس الدومين)، فجلسة واحدة في
   localStorage بتفتح كل الأدوات.
   • لو إعدادات Supabase متظبطة (رابط + مفتاح anon): دخول بالإيميل والباسورد.
   • لو مش متظبطة: رمز دخول للجهاز (يتعمل أول مرة، ويتحفظ مُشفّر).
   أي أداة بتستدعي CoreAuth.gate() قبل ما تعرض محتواها.
   ============================================================ */
(function (root) {
  "use strict";
  /* مسار الأصل: الشعار بيتحسب من مكان auth.js نفسه، فيشتغل من أي عمق صفحة */
  var ASSET_BASE = (function () {
    try {
      var me = (document.currentScript && document.currentScript.src) || "";
      var hit = String(me).match(/^(.*\/)shared\/auth\.js/);
      if (hit) return hit[1];
    } catch (e) {}
    return "../";
  })();
  var SESSION_KEY = "core.auth.session";
  var CONFIG_KEY = "core.auth.config";
  var PASS_KEY = "core.auth.pass";
  /* إعداد Firebase الافتراضي — جوه الملف نفسه عشان أي صفحة تشتغل من غير backend-config.js */
  var DEFAULT_FIREBASE = {
    apiKey: "AIzaSyBJ4mcGtnn1SLZWrbsxbB4KkJ05vHYNR0c",
    authDomain: "youssef-core.firebaseapp.com",
    projectId: "youssef-core",
    storageBucket: "youssef-core.firebasestorage.app",
    messagingSenderId: "534401738647",
    appId: "1:534401738647:web:ef8ea3303cec770a46c6d2"
  };
  function firebaseConfig() {
    var fromPage = (root.YC_CONFIG || {}).firebase || {};
    return fromPage.apiKey ? fromPage : DEFAULT_FIREBASE;
  }
  var PREF_KEY = "core.auth.pref";
  /* سوبابيز اتشالت بالكامل بعد الترحيل لفايربيس (٢٧ ديسمبر ٢٠٢٦).
     مفيش أي إعداد افتراضي لمشروع سوبابيز هنا — الإعداد بيتقرا من الجهاز بس. */

  /* لقط التوكن من العنوان فورًا وقت تحميل الملف - قبل أي كود تاني
     (زي account.js) يعمل replaceState ويمسحه. */
  function stashHash() {
    try {
      var h = String((root.location && root.location.hash) || "");
      if (h.indexOf("access_token=") === -1) return;
      root.sessionStorage.setItem("core.oauth.pending", h.replace(/^#/, ""));
    } catch (e) {}
  }
  stashHash();
  /* أي جلسة قديمة (جهاز/بدون توكن) تتمسح فورًا — مفيش دخول من غير توكن حقيقي */
  (function purge() {
    try {
      var s = readJson(SESSION_KEY);
      if (s && (!s.token || s.mode === "device")) root.localStorage.removeItem(SESSION_KEY);
    } catch (e) {}
  })();

  function readJson(key) {
    try { return JSON.parse(root.localStorage.getItem(key) || "null"); } catch (e) { return null; }
  }
  function writeJson(key, value) {
    try { root.localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }

  function configRaw() {
    // إعداد محفوظ صريح، وإلا القيمة الافتراضية الثابتة.
    // مفيش أي التقاط تلقائي من localStorage: أي قيمة ملوّثة كانت تقدر
    // تحوّل مصادقة التطبيق لسيرفر تاني (مراجعة أمنية ٢٦ ديسمبر).
    var saved = readJson(CONFIG_KEY) || {};
    if (saved.url && saved.key) return saved;
    /* مفيش إعداد محفوظ؟ نرجع للإعداد الثابت اللي في الصفحة (backend-config.js)
       بدل عنوان فاضي — كان بيخلّي دخول الإيميل يبعت على نفس الصفحة ويرجع 405. */
    var fixed = (root.YC_CONFIG || {}).supabase || {};
    if (fixed.url && fixed.key) return { url: String(fixed.url), key: String(fixed.key) };
    return { url: "", key: "" };
  }

  /* مزوّدات الدخول الموحّد: جوجل هو الأساسي، وبيظهر زرار في بوابة الدخول. */
  var PROVIDERS = ["google", "github"];
  function config() {
    var cfg = configRaw();
    if (!cfg.providers || !cfg.providers.length) cfg.providers = PROVIDERS.slice();
    return cfg;
  }

  function setConfig(url, key) {
    return writeJson(CONFIG_KEY, { url: String(url || "").trim().replace(/\/+$/, ""), key: String(key || "").trim() });
  }

  function session() { return readJson(SESSION_KEY); }

  /* ===== صلاحية التوكن =====
     بنقرا تاريخ الانتهاء (exp) من التوكن نفسه من غير أي طلب شبكة،
     ونجدده بالـrefresh_token قبل ما يخلص، ونمسح الجلسة لو التجديد فشل. */
  function tokenExpiry(token) {
    try {
      var part = String(token || "").split(".")[1];
      if (!part) return 0;
      var pad = part.replace(/-/g, "+").replace(/_/g, "/");
      while (pad.length % 4) pad += "=";
      var json = JSON.parse(root.atob(pad));
      return (json && json.exp) ? Number(json.exp) : 0;
    } catch (e) { return 0; }
  }
  function tokenExpired(token, skew) {
    var exp = tokenExpiry(token);
    if (!exp) return false;
    return (Math.floor(Date.now() / 1000) + (skew || 0)) >= exp;
  }
  /* ===== تجديد الجلسة من فايربيس =====
     التوكن المخزّن في core.auth.session هو Firebase ID token وعمره ساعة.
     التجديد كان بيحاول على مسار سوبابيز اللي اتشال خالص، فكان بيفشل ويطرد
     المستخدم لشاشة الدخول كل ساعة — والحفظ والجدولة على السيرفر يقفوا.
     هنا بنجيب توكن جديد من مستخدم فايربيس المسجّل دخوله أصلاً. */
  var FB_SDK = "https://www.gstatic.com/firebasejs/10.12.2/";
  var fbAuthPromise = null;
  function firebaseAuth() {
    if (fbAuthPromise) return fbAuthPromise;
    fbAuthPromise = (async function () {
      try {
        var cfg = firebaseConfig();
        if (!cfg || !cfg.apiKey) return null;
        var got = await Promise.all([
          import(FB_SDK + "firebase-app.js"),
          import(FB_SDK + "firebase-auth.js")
        ]);
        var apps = got[0].getApps();
        var app = apps.length ? apps[0] : got[0].initializeApp(cfg);
        var auth = got[1].getAuth(app);
        if (auth.authStateReady) { try { await auth.authStateReady(); } catch (e) {} }
        return auth;
      } catch (e) { return null; }
    })();
    return fbAuthPromise;
  }
  /* نفس شرط قواعد فايرستور: الإيميل لازم يكون متأكَّد */
  async function mintFromFirebase(force) {
    try {
      var auth = await firebaseAuth();
      var u = auth && auth.currentUser;
      if (!u || !u.emailVerified) return null;
      var token = await u.getIdToken(!!force);
      if (!token) return null;
      var rec = {
        mode: "supabase",
        email: u.email || "",
        uid: u.uid || "",
        token: token,
        refresh: "firebase",
        at: new Date().toISOString()
      };
      writeJson(SESSION_KEY, rec);
      notify();
      return rec;
    } catch (e) { return null; }
  }
  /* استرجاع: لو الجلسة اتشالت/خلصت والمستخدم لسه مسجّل في فايربيس، نرجّعها
     من غير ما نطلب منه يدخل تاني. */
  async function restore() {
    var s = session();
    if (s && s.token && !tokenExpired(s.token, 0)) return s;
    var rec = await mintFromFirebase(false);
    return rec || session();
  }

  async function refreshSession() {
    var s = session();
    if (!s || !s.refresh) return false;
    /* جلسة فايربيس (دخول إيميل/باسورد من REST): التجديد على securetoken.googleapis.com.
       قبل كده كانت بتروح على مسار سوبابيز اللي اتشال، فالتجديد يفشل → الجلسة تتمسح
       → المستخدم يرجع لشاشة الدخول بعد ساعة. */
    if (s.mode === "firebase") {
      var fb = firebaseConfig();
      if (!fb || !fb.apiKey) return false;
      try {
        var fr = await root.fetch("https://securetoken.googleapis.com/v1/token?key=" + encodeURIComponent(fb.apiKey), {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: "grant_type=refresh_token&refresh_token=" + encodeURIComponent(s.refresh),
          cache: "no-store"
        });
        var fbBody = await fr.json().catch(function () { return {}; });
        if (fr.ok && fbBody && fbBody.id_token) {
          writeJson(SESSION_KEY, Object.assign({}, session() || s, {
            token: fbBody.id_token,
            refresh: fbBody.refresh_token || s.refresh,
            at: new Date().toISOString(),
            mode: "firebase"
          }));
          notify();
          return true;
        }
        /* ٤٠٠/٤٠١ = الريفريش مرفوض فعلاً (اتلغى/الجهاز اتغير) → نمسح الجلسة.
           أي فشل تاني (شبكة، 5xx) منمسحش: المستخدم يفضل داخل ويحاول تاني. */
        if (fr.status === 400 || fr.status === 401) { signOut(); notify(); return "denied"; }
        return false;
      } catch (e) { return false; }
    }
    var cfg = config();
    if (s.refresh === "firebase" || !cfg.url || !cfg.key) {
      return !!(await mintFromFirebase(true));
    }
    try {
      var r = await root.fetch(cfg.url + "/auth/v1/token?grant_type=refresh_token", {
        method: "POST",
        headers: { apikey: cfg.key, "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: s.refresh }),
        cache: "no-store"
      });
      if (!r.ok) { signOut(); notify(); return false; }
      var b = await r.json().catch(function () { return {}; });
      if (!b || !b.access_token) { signOut(); notify(); return false; }
      writeJson(SESSION_KEY, Object.assign({}, session() || s, {
        token: b.access_token,
        refresh: b.refresh_token || s.refresh,
        at: new Date().toISOString(),
        mode: "supabase"
      }));
      notify();
      return true;
    } catch (e) { return false; }
  }
  async function ensureFresh() {
    var s = session();
    if (!s || !s.token) return !!(await mintFromFirebase(false));
    if (!tokenExpired(s.token, 60)) return true;
    if (s.refresh) {
      var r = await refreshSession();
      if (r === true) return true;
      /* "denied" = الريفريش مرفوض فعلاً (الجلسة اتمسحت جوه refreshSession).
         أي فشل تاني (شبكة/5xx) مؤقت — منطردش المستخدم عشانه. */
      if (r === "denied") { signOut(); notify(); return false; }
      return false;
    }
    signOut();
    notify();
    return false;
  }

  /* ===== وضع التجربة =====
     جلسة محلية (localStorage) بدون إيميل وبدون أي توكن.
     بتفتح الأدوات والشاشات، ومقفول فيها: المفاتيح والمزودين والدفع والنشر والكتابة على بيانات حقيقية. */
  function isDemo() { var s = session(); return !!(s && s.mode === "demo"); }

  /* ===== توكن وضع التجربة =====
     الـworker بيدّي جلسة تجربة ٢٤ ساعة (dm_…) بأدوات مجانية بس وسقف يومي.
     التوكن موقّع على السيرفر — المتصفح بيشيله وبيبعته، ومفيش أي مفتاح هنا. */
  var DEMO_TOKEN_KEY = "core.demo.token";
  var DEMO_META_KEY = "core.demo.meta";
  var DEMO_WORKER = "https://core.yy01035336255.workers.dev";
  function demoToken() { try { return root.sessionStorage.getItem(DEMO_TOKEN_KEY) || ""; } catch (e) { return ""; } }
  function demoMeta() { try { return JSON.parse(root.sessionStorage.getItem(DEMO_META_KEY) || "null"); } catch (e) { return null; } }
  function setDemoLeft(left, limit) {
    try {
      var d = root.document; var el = d && d.getElementById("core-demo-left");
      if (el && typeof left === "number" && left >= 0) {
        el.textContent = "متبقي " + left + " من " + (limit || 20);
        el.hidden = false;
      }
    } catch (e) {}
  }
  function demoSession() {
    /* جلسة تجربة من السيرفر — لو الـworker مش منشور، الوضع المحلي بيفضل شغال */
    return fetch(DEMO_WORKER + "/api/demo-session", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
      .then(function (res) {
        if (res.status === 200 && res.body && res.body.token) {
          try {
            root.sessionStorage.setItem(DEMO_TOKEN_KEY, res.body.token);
            root.sessionStorage.setItem(DEMO_META_KEY, JSON.stringify({ exp: res.body.expires_at, quota: res.body.quota }));
          } catch (e) {}
          setDemoLeft((res.body.quota && res.body.quota.session) || 20, (res.body.quota && res.body.quota.session) || 20);
          return true;
        }
        demoMsg((res.body && res.body.message) || "أدوات السيرفر مش متاحة في وضع التجربة دلوقتي.", 8000);
        return false;
      })
      .catch(function () { demoMsg("أدوات السيرفر مش متاحة دلوقتي — الأدوات المحلية شغالة.", 6000); return false; });
  }
  function demoMsg(text, ms) {
    try {
      var bar = root.document.getElementById("core-demo-msg");
      if (bar) { bar.textContent = text; bar.hidden = false; setTimeout(function () { bar.hidden = true; }, ms || 5000); return; }
    } catch (e) {}
    try { if (root.alert) root.alert(text); } catch (e) {}
  }

  function startDemo() {
    writeJson(SESSION_KEY, { mode: "demo", email: "", at: new Date().toISOString() });
    try { root.document.dispatchEvent(new root.CustomEvent("core:auth-changed")); } catch (e) {}
    try { demoSession(); } catch (e) {}
    return true;
  }
  function endDemo() {
    if (isDemo()) { try { root.localStorage.removeItem(SESSION_KEY); } catch (e) {} }
    try { root.sessionStorage.removeItem(DEMO_TOKEN_KEY); root.sessionStorage.removeItem(DEMO_META_KEY); } catch (e) {}
    try { root.location.reload(); } catch (e) {}
  }
  var DEMO_BLOCK_MSG = "محتاج تسجيل دخول كامل — وضع التجربة مابيوصلش للمفاتيح ولا للدفع ولا للنشر.";
  function demoBlocked(url, method) {
    if (!isDemo()) return false;
    var u = String(url || "");
    var m = String(method || "GET").toUpperCase();
    /* الممنوع: المفاتيح والمزودين والدفع والنشر والإدارة — أي مسار تاني (أدوات/حساب) بيشتغل عادي */
    return /\/api\/(keys|secrets?|vault|oauth|payments?|billing|checkout|publish|deploy|admin|tokens?|permissions?|push|email|social)/i.test(u);
  }
  /* شبكة أمان: أي طلب محظور في وضع التجربة بيترفض محليًا برسالة عربية */
  try {
    if (root.fetch && !root.__coreDemoGuard) {
      root.__coreDemoGuard = true;
      var realFetch = root.fetch.bind(root);
      root.fetch = function (input, init) {
        try {
          var url = typeof input === "string" ? input : (input && input.url) || "";
          var method = (init && init.method) || (input && input.method) || "GET";
          if (demoBlocked(url, method)) {
            try {
              var bar = root.document.getElementById("core-demo-msg");
              if (bar) { bar.textContent = DEMO_BLOCK_MSG; bar.hidden = false; setTimeout(function () { bar.hidden = true; }, 5000); }
              else if (root.alert) root.alert(DEMO_BLOCK_MSG);
            } catch (e) {}
            return Promise.resolve(new Response(JSON.stringify({ error: "demo_mode", message: DEMO_BLOCK_MSG }), { status: 403, headers: { "content-type": "application/json" } }));
          }
        } catch (e) {}
        /* وضع التجربة: بنحمّل توكن الجلسة على طلبات السيرفر، وبنقرا عدّاد الطلبات */
        try {
          if (isDemo()) {
            var tk = demoToken();
            var uu = typeof input === "string" ? input : (input && input.url) || "";
            if (tk && uu.indexOf(DEMO_WORKER) === 0 && uu.indexOf("/api/demo-tools") === -1) {
              init = init || {};
              var hdrs = new root.Headers((init && init.headers) || (input && input.headers) || {});
              if (!hdrs.get("authorization")) hdrs.set("authorization", "Bearer " + tk);
              init = { method: init.method, headers: hdrs, body: init.body, mode: init.mode, credentials: init.credentials, cache: init.cache };
            }
          }
        } catch (e) {}
        return realFetch(input, init).then(function (res) {
          try {
            if (isDemo()) {
              var left = res.headers.get("X-Demo-Left");
              var lim = res.headers.get("X-Demo-Limit");
              if (left !== null) setDemoLeft(parseInt(left, 10), parseInt(lim, 10) || 20);
              if (res.status === 429 || res.status === 403 || res.status === 401) {
                res.clone().json().then(function (j) {
                  if (j && j.message) demoMsg(j.message, 7000);
                }).catch(function () {});
              }
            }
          } catch (e) {}
          return res;
        });
      };
    }
  } catch (e) {}

  /* لوحة أدوات وضع التجربة: المتاح شغّال، والمحتاج تسجيل دخول ظاهر معطّل برسالة */
  var DEMO_CAT = null;
  function demoToolsPanel() {
    try {
      var d = root.document;
      var old = d.getElementById("core-demo-panel");
      if (old) { old.remove(); return; }
      var panel = d.createElement("div");
      panel.id = "core-demo-panel";
      panel.setAttribute("dir", "rtl");
      panel.style.cssText = "position:fixed;top:46px;left:8px;right:8px;z-index:2147483001;max-height:70vh;overflow:auto;background:#fff;color:#111;border:1px solid #ddd;border-radius:14px;box-shadow:0 12px 30px rgba(0,0,0,.25);padding:12px;font:600 13px system-ui,Tahoma,sans-serif";
      panel.innerHTML = '<p style="margin:0 0 10px;font-weight:800">أدوات وضع التجربة</p><p id="core-demo-catline" style="margin:0 0 10px;color:#555">بحمّل القايمة…</p><div id="core-demo-list"></div>';
      d.body.appendChild(panel);
      function render(cat) {
        DEMO_CAT = cat;
        var line = d.getElementById("core-demo-catline");
        if (line) line.textContent = cat.available + " أداة شغالة من " + cat.total + " — الباقي محتاج تسجيل دخول كامل";
        var list = d.getElementById("core-demo-list");
        if (!list) return;
        list.innerHTML = (cat.tools || []).map(function (t) {
          var on = !!t.on;
          return '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;padding:8px 10px;margin-bottom:6px;border-radius:10px;border:1px solid ' + (on ? '#e6e2d6' : '#eee') + ';background:' + (on ? '#fff' : '#f7f7f7') + ';' + (on ? '' : 'opacity:.75;') + '">'
            + '<span style="font-weight:700' + (on ? '' : ';color:#666') + '">' + (t.name || '') + '</span>'
            + '<span style="font-size:12px;' + (on ? 'color:#0a7a3d;font-weight:800' : 'color:#8a8578') + '">' + (on ? 'شغالة' : (t.why || 'محتاج تسجيل دخول كامل')) + '</span>'
            + '</div>';
        }).join("");
      }
      fetch(DEMO_WORKER + "/api/demo-tools", { cache: "no-store" })
        .then(function (r) { return r.json(); })
        .then(render)
        .catch(function () {
          var line = d.getElementById("core-demo-catline");
          if (line) line.textContent = "قايمة الأدوات محتاجة نشر الـworker — جرّب تاني بعد شوية.";
        });
    } catch (e) {}
  }

  /* شريط وضع التجربة فوق كل الصفحات */
  function demoBar() {
    try {
      var d = root.document;
      if (!d || !isDemo() || d.getElementById("core-demo-bar")) return;
      var bar = d.createElement("div");
      bar.id = "core-demo-bar";
      bar.setAttribute("dir", "rtl");
      bar.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:2147483000;display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;justify-content:space-between;background:#111;color:#fff;font:700 12px system-ui,Tahoma,sans-serif;padding:6px 10px;box-sizing:border-box";
      bar.innerHTML = '<span style="flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">وضع تجربة — الدخول متوقف مؤقتًا</span>'
        + '<span id="core-demo-left" hidden style="padding:2px 8px;border-radius:8px;background:#fff;color:#111;font-weight:800"></span>'
        + '<button type="button" id="core-demo-tools" style="flex:0 0 auto;min-height:32px;padding:0 10px;border-radius:9px;border:1px solid #fff;background:transparent;color:#fff;font:inherit;font-weight:700;cursor:pointer;white-space:nowrap">الأدوات</button>'
        + '<span id="core-demo-msg" hidden style="flex:1 0 100%;order:9;text-align:center;color:#ffd7d2;font-weight:700;line-height:1.35"></span>'
        + '<button type="button" id="core-demo-exit" style="flex:0 0 auto;min-height:32px;padding:0 10px;border-radius:9px;border:1px solid #fff;background:#fff;color:#111;font:inherit;font-weight:800;cursor:pointer;white-space:nowrap">رجّع الدخول</button>';
      d.body.appendChild(bar);
      d.body.style.paddingTop = (parseInt(getComputedStyle(d.body).paddingTop, 10) || 0) + (bar.offsetHeight || 40) + 8 + "px";
      d.getElementById("core-demo-exit").addEventListener("click", function () { endDemo(); });
      var meta = demoMeta();
      if (demoToken() && meta) setDemoLeft(meta.quota ? meta.quota.session : 20, 20);
      else { try { demoSession(); } catch (e) {} }
      var toolsBtn = d.getElementById("core-demo-tools");
      if (toolsBtn) toolsBtn.addEventListener("click", function () { demoToolsPanel(); });
    } catch (e) {}
  }

  var refreshing = null;
  function isSignedIn() {
    var s = session();
    /* وضع التجربة: جلسة محلية بدون توكن — بتفتح الأدوات بس */
    if (s && s.mode === "demo") return true;
    if (!s || !s.at || !s.token) return false;
    if (tokenExpired(s.token, 0)) {
      /* التوكن خلص: لو فيه refresh_token بنجدده في الخلفية من غير ما نطرد
         المستخدم لشاشة الدخول؛ ولو مفيش، ساعتها بس نمسح الجلسة. */
      if (!s.refresh) { signOut(); notify(); return false; }
      if (!refreshing) {
        refreshing = ensureFresh().catch(function () { return false; }).then(function (ok) {
          refreshing = null;
          return ok;
        });
      }
    }
    /* فايربيس: طول ما فيه refresh_token الجلسة صالحة للتجديد — منطردش المستخدم
       لشاشة الدخول عشان التوكن عدّى ساعته. */
    return s.mode === "supabase" || s.mode === undefined || (s.mode === "firebase" && !!s.refresh);
  }
  function user() { var s = session(); return s ? { email: s.email || "", mode: s.mode, at: s.at } : null; }
  function signOut() {
    try { root.localStorage.removeItem(SESSION_KEY); } catch (e) {}
    return true;
  }

  async function digest(text) {
    var raw = String(text);
    var data;
    if (root.TextEncoder) {
      data = new root.TextEncoder().encode(raw);
    } else {
      data = new Uint8Array(raw.length);
      for (var k = 0; k < raw.length; k += 1) data[k] = raw.charCodeAt(k) & 0xff;
    }
    if (root.crypto && root.crypto.subtle) {
      var hash = await root.crypto.subtle.digest("SHA-256", data);
      return Array.prototype.map.call(new Uint8Array(hash), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
    }
    // احتياطي لو المتصفح مافيهوش SubtleCrypto (نفس الجهاز بس)
    var h = 0;
    for (var i = 0; i < data.length; i += 1) { h = (h * 31 + data[i]) >>> 0; }
    return "weak-" + h.toString(16);
  }

  async function signInSupabase(cfg, email, password) {
    var response = await root.fetch(cfg.url + "/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: { apikey: cfg.key, "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, password: password })
    });
    var body = await response.json().catch(function () { return {}; });
    if (!response.ok) {
      var message = body.error_description || body.msg || body.error || ("HTTP " + response.status);
      throw new Error(message);
    }
    try { root.localStorage.removeItem(PREF_KEY); } catch (e) {}
    return { mode: "supabase", email: email, uid: (body.user && body.user.id) || "", token: body.access_token || "", refresh: body.refresh_token || "", at: new Date().toISOString() };
  }


  /* Firebase: دخول الإيميل والباسورد مباشرة على Identity Toolkit — سوبابيز اتشالت من المسار */
  async function signInFirebase(email, password) {
    var fb = (root.YC_CONFIG || {}).firebase || {};
    if (!fb.apiKey) throw new Error("Firebase مش متظبط");
    var res = await root.fetch("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=" + encodeURIComponent(fb.apiKey), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, password: password, returnSecureToken: true })
    });
    var body = await res.json().catch(function () { return {}; });
    if (!res.ok) {
      var m = (body.error && body.error.message) || ("HTTP " + res.status);
      if (/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND|INVALID_EMAIL/.test(m)) m = "الإيميل أو الباسورد غلط";
      throw new Error(m);
    }
    try { root.localStorage.removeItem(PREF_KEY); } catch (e) {}
    return { mode: "firebase", email: email, uid: body.localId || "", token: body.idToken || "", refresh: body.refreshToken || "", at: new Date().toISOString() };
  }

  async function signInWithBest(cfg, email, password) {
    var fb = (root.YC_CONFIG || {}).firebase || {};
    if (fb.apiKey) return signInFirebase(email, password);
    return signInSupabase(cfg, email, password);
  }

  async function signUpSupabase(cfg, email, password) {
    var response = await root.fetch(cfg.url + "/auth/v1/signup", {
      method: "POST",
      headers: { apikey: cfg.key, "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, password: password })
    });
    var body = await response.json().catch(function () { return {}; });
    if (!response.ok) throw new Error(body.msg || body.error_description || ("HTTP " + response.status));
    if (body.access_token) return { mode: "supabase", email: email, token: body.access_token, at: new Date().toISOString() };
    return null; // محتاج تأكيد إيميل
  }

  /* Firebase: فتح حساب جديد مباشرة على Identity Toolkit — نفس مسار الدخول. */
  async function signUpFirebase(email, password) {
    var fb = (root.YC_CONFIG || {}).firebase || {};
    if (!fb.apiKey) throw new Error("Firebase مش متظبط");
    var res = await root.fetch("https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=" + encodeURIComponent(fb.apiKey), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, password: password, returnSecureToken: true })
    });
    var body = await res.json().catch(function () { return {}; });
    if (!res.ok) {
      var m = (body.error && body.error.message) || ("HTTP " + res.status);
      if (/EMAIL_EXISTS/.test(m)) m = "الإيميل ده متسجل قبل كده — ادخل بيه.";
      else if (/WEAK_PASSWORD/.test(m)) m = "الباسورد ضعيف — ٦ حروف على الأقل.";
      else if (/INVALID_EMAIL/.test(m)) m = "الإيميل مش صح.";
      throw new Error(m);
    }
    try { root.localStorage.removeItem(PREF_KEY); } catch (e) {}
    return { mode: "firebase", email: email, uid: body.localId || "", token: body.idToken || "", refresh: body.refreshToken || "", at: new Date().toISOString() };
  }

  async function signUpWithBest(cfg, email, password) {
    var fb = (root.YC_CONFIG || {}).firebase || {};
    if (fb.apiKey) return signUpFirebase(email, password);
    return signUpSupabase(cfg, email, password);
  }

  // بعد الرجوع من Google/GitHub بييجي التوكن في الـ hash — بنحوّله لجلسة وننضّف العنوان
  function absorbRedirect() {
    try {
      var hash = String(root.location.hash || "").replace(/^#/, "");
      if (!hash || hash.indexOf("access_token") === -1) {
        try { hash = String(root.sessionStorage.getItem("core.oauth.pending") || ""); } catch (e) { hash = ""; }
      }
      if (!hash || hash.indexOf("access_token") === -1) return false;
      var params = {};
      hash.split("&").forEach(function (pair) {
        var bits = pair.split("=");
        params[decodeURIComponent(bits[0])] = decodeURIComponent((bits[1] || "").replace(/\+/g, " "));
      });
      if (!params.access_token) return false;
      writeJson(SESSION_KEY, { mode: "supabase", email: "", token: params.access_token, refresh: params.refresh_token || "", at: new Date().toISOString() });
      try { root.sessionStorage.removeItem("core.oauth.pending"); } catch (e) {}
      notify();
      hydrate();
      try { root.history.replaceState(null, "", root.location.pathname + root.location.search); } catch (e) {}
      return true;
    } catch (e) { return false; }
  }

  /* بعد الرجوع من جوجل: التوكن لوحده مش كفاية — بنجيب المستخدم من السيرفر
     عشان المعرّف (uid) يتحفظ، وكل صف في القاعدة يتكتب على صاحبه الصح. */
  /* إشارة واحدة للواجهة إن الجلسة اتغيرت. */
  function notify() {
    try {
      if (root.document && root.document.dispatchEvent && root.CustomEvent) {
        root.document.dispatchEvent(new root.CustomEvent("core:auth-changed", { detail: { user: user() } }));
      }
    } catch (e) {}
  }

  function hydrate() {
    var s = session();
    if (!s || !s.token || s.uid) return Promise.resolve(s);
    var cfg = config();
    if (!cfg.url || !cfg.key) return Promise.resolve(s);
    return root.fetch(cfg.url + "/auth/v1/user", {
      headers: { apikey: cfg.key, Authorization: "Bearer " + s.token }, cache: "no-store"
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (u) {
      if (!u || !u.id) return s;
      var next = Object.assign({}, session() || s, { uid: u.id, email: u.email || "" });
      writeJson(SESSION_KEY, next);
      notify();
      return next;
    }).catch(function () { return s; });
  }

  function oauthTimeout(promise, ms) {
    return Promise.race([promise, new Promise(function (_, reject) {
      setTimeout(function () { reject(new Error("مش قادر أفتح صفحة الدخول — جرّب الإيميل والباسورد، أو أعد تحميل الصفحة.")); }, ms || 20000);
    })]);
  }

  async function startOAuth(provider, redirectTo) {
    var cfg = config();
    /* Firebase: جيت هاب برضه مباشر — مفيش سوبابيز في النص */
    if (provider === "github" && root.YC && typeof root.YC.signInGithub === "function") {
      try {
        var gh = await root.YC.signInGithub();
        if (!gh) return { ok: true };
        writeJson(SESSION_KEY, {
          mode: "supabase",
          email: (gh.user && gh.user.email) || "",
          uid: (gh.user && gh.user.id) || "",
          token: gh.access_token || "",
          refresh: "firebase",
          at: new Date().toISOString()
        });
        try { root.localStorage.setItem("core.sb.session", JSON.stringify(gh)); } catch (e) {}
        try { root.document.dispatchEvent(new root.CustomEvent("core:auth-changed")); } catch (e) {}
        return { ok: true };
      } catch (e) {
        return { ok: false, message: String((e && e.message) || e) };
      }
    }
    /* Firebase: الدخول بجوجل بقى مباشر — مفيش سوبابيز في النص */
    if (provider === "google" && root.YC && typeof root.YC.signInGoogle === "function") {
      try {
        var fb = await root.YC.signInGoogle();
        if (!fb) return { ok: true }; /* اتحوّل لصفحة جوجل */
        writeJson(SESSION_KEY, {
          mode: "supabase",
          email: (fb.user && fb.user.email) || "",
          uid: (fb.user && fb.user.id) || "",
          token: fb.access_token || "",
          refresh: "firebase",
          at: new Date().toISOString()
        });
        try { root.localStorage.setItem("core.sb.session", JSON.stringify(fb)); } catch (e) {}
        try { root.document.dispatchEvent(new root.CustomEvent("core:auth-changed")); } catch (e) {}
        return { ok: true };
      } catch (e) {
        return { ok: false, message: String((e && e.message) || e) };
      }
    }
    if (!cfg.url || !cfg.key) return { ok: false, message: "الدخول الاجتماعي محتاج إعداد Supabase الأول." };
    var target = cfg.url + "/auth/v1/authorize?provider=" + encodeURIComponent(provider) + "&redirect_to=" + encodeURIComponent(redirectTo);
    try {
      var probe = await root.fetch(target, { method: "GET", redirect: "manual" });
      if (probe && probe.status >= 400) {
        var body = await probe.json().catch(function () { return {}; });
        var text = body.msg || body.error_description || body.error || ("HTTP " + probe.status);
        return { ok: false, message: /not enabled|Unsupported provider/i.test(text) ? "المزوّد ده لسه مش متظبط في مشروع Supabase." : text };
      }
      root.location.assign(target);
      return { ok: true };
    } catch (error) {
      // الرد الأوبيك (تحويل للمزوّد) بيرمي في بعض المتصفحات — معناها إن المزوّد متظبط
      root.location.assign(target);
      return { ok: true };
    }
  }


  /* تأكيد حقيقي: التوكن لازم يقبله /auth/v1/user وإلا الجلسة تتمسح */
  function verify() {
    var s = session();
    if (!s || !s.token) return Promise.resolve(false);
    var cfg = config();
    if (!cfg.url || !cfg.key) return Promise.resolve(false);
    return root.fetch(cfg.url + "/auth/v1/user", {
      headers: { apikey: cfg.key, Authorization: "Bearer " + s.token }, cache: "no-store"
    }).then(function (r) {
      /* 401 يعني التوكن خلص أو اترفض: محاولة تجديد واحدة قبل مسح الجلسة */
      if (r.status === 401 && s.refresh) {
        return refreshSession().then(function (ok) {
          if (!ok) { signOut(); return false; }
          var nx = session() || {};
          return !!nx.token;
        });
      }
      if (!r.ok) { signOut(); return false; }
      return r.json().then(function (u) {
        if (!u || !u.id) { signOut(); return false; }
        var next = Object.assign({}, session() || s, { uid: u.id, email: u.email || "", mode: "supabase" });
        writeJson(SESSION_KEY, next);
        notify();
        return true;
      });
    }).catch(function () { return false; });
  }

  /* ===== بوابة الدخول الكاملة =====
     بتغطي الشاشة كلها قبل أي محتوى: مفيش أقسام ولا بيانات غير بعد الدخول. */
  function wall(options) {
    options = options || {};
    var doc = root.document;
    if (!doc || doc.getElementById("core-wall")) return Promise.resolve(user());
    if (isSignedIn()) return Promise.resolve(user());

    var cfg = config();
    var box = doc.createElement("div");
    box.id = "core-wall";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("dir", "rtl");
    box.style.cssText = [
      "position:fixed", "inset:0", "z-index:2147483000", "display:flex",
      "align-items:center", "justify-content:center", "padding:22px",
      "background:#fff",
      "font-family:system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif", "color:var(--ink, #1c1c1c)"
    ].join(";");

    /* جوجل بس — جيت هاب مش شغّال على النطاق ده، فمفيش زرار ليه خالص */
    var providers = (cfg.providers || []).filter(function (p) { return p === "google"; });
    var names = { google: "الدخول بجوجل" };
    var icons = { google: "G" };
    var buttons = providers.map(function (p) {
      var bg = p === "google" ? "#ffffff" : "#161b22";
      var fg = p === "google" ? "#1f1f1f" : "#ffffff";
      var bd = p === "google" ? "1px solid #e3e3e3" : "1px solid #30363d";
      return '<button type="button" data-provider="' + p + '" style="display:flex;align-items:center;justify-content:center;gap:10px;'
        + 'width:100%;padding:15px 18px;margin-top:12px;border-radius:14px;border:' + bd + ';background:' + bg + ';color:' + fg + ';'
        + 'font-size:17px;font-weight:700;cursor:pointer;font-family:inherit">'
        + '<span style="font-weight:900;font-size:18px">' + icons[p] + '</span>' + names[p] + '</button>';
    }).join("");

    box.innerHTML = '<div style="width:100%;max-width:420px;text-align:center">'
      + '<img src="' + ASSET_BASE + 'shared/logo.svg" alt="" style="width:76px;height:76px;margin-bottom:14px;filter:drop-shadow(0 6px 18px rgba(0,0,0,.35))">'
      + '<h1 style="margin:0;font-size:27px;font-weight:800;letter-spacing:.2px">مستر يوسف</h1>'
      + '<p style="margin:6px 0 26px;font-size:15px;color:var(--muted, #5a5850)">لوحة التحكم — الدخول مطلوب</p>'
      + '<div style="background:#fff;border:1px solid #f0e9d8;border-top:3px solid #111;border-radius:20px;padding:18px 16px">'
      + buttons
      + '<button id="core-wall-demo" type="button" style="width:100%;margin-top:12px;padding:14px 18px;border-radius:14px;border:1px dashed #111;background:#fff;color:#111;font:inherit;font-weight:800;cursor:pointer">دخول تجريبي</button>'
      + '<style>#core-wall-email::placeholder,#core-wall-pass::placeholder,#core-wall-dev::placeholder{color:#6f6a5c;opacity:1}</style>'
      + '<div style="margin-top:16px;text-align:right">'
      + '<input id="core-wall-email" type="email" autocomplete="username" placeholder="الإيميل" style="width:100%;box-sizing:border-box;margin-top:8px;padding:13px 14px;border-radius:12px;border:1px solid #e6e2d6;background:#ffffff;color:var(--ink, #1c1c1c);font:inherit;caret-color:var(--ink, #1c1c1c)">'
      + '<input id="core-wall-pass" type="password" autocomplete="current-password" placeholder="الباسورد" style="width:100%;box-sizing:border-box;margin-top:8px;padding:13px 14px;border-radius:12px;border:1px solid #e6e2d6;background:#ffffff;color:var(--ink, #1c1c1c);font:inherit;caret-color:var(--ink, #1c1c1c)">'
      + '<button id="core-wall-go" type="button" style="width:100%;margin-top:10px;padding:14px 18px;border-radius:14px;border:0;background:#111111;color:#fff;font:inherit;font-weight:700;cursor:pointer">دخول بالإيميل</button>'
      + '</div>'
      + '<button id="core-wall-device" type="button" style="width:100%;margin-top:10px;padding:12px 16px;border-radius:12px;border:1px solid #e6e2d6;background:#fff;color:#1c1c1c;font:inherit;font-weight:700;cursor:pointer">الدخول برمز الجهاز</button>'
      + '<div id="core-wall-devbox" hidden style="margin-top:10px;text-align:right">'
      + '<input id="core-wall-dev" type="password" autocomplete="off" placeholder="رمز الجهاز" style="width:100%;box-sizing:border-box;padding:13px 14px;border-radius:12px;border:1px solid #e6e2d6;background:#ffffff;color:var(--ink, #1c1c1c);font:inherit;caret-color:var(--ink, #1c1c1c)">'
      + '<input id="core-wall-dev2" type="password" autocomplete="off" placeholder="اكتبه تاني" style="width:100%;box-sizing:border-box;margin-top:8px;padding:13px 14px;border-radius:12px;border:1px solid #e6e2d6;background:#ffffff;color:var(--ink, #1c1c1c);font:inherit;caret-color:var(--ink, #1c1c1c)">'
      + '<button id="core-wall-devgo" type="button" style="width:100%;margin-top:8px;padding:13px 16px;border-radius:12px;border:0;background:#111;color:#fff;font:inherit;font-weight:800;cursor:pointer">اعمل الرمز وادخل</button>'
      + '</div>'
      + '<p id="core-wall-msg" style="margin:14px 0 0;font-size:13px;color:#a3271f;min-height:18px"></p>'
      + '</div>'
      + '<p style="margin:18px 0 0;font-size:12px;color:#5c5748">جلسة واحدة تفتح اللوحة وكل أدواتها على جهازك.</p>'
      + '</div>';

    /* لو فيه بوابة قديمة على الصفحة، اتشال — البوابة الجديدة هي اللي تبان */
    try { doc.querySelectorAll(".my-gate").forEach(function (n) { n.remove(); }); } catch (e) {}
    doc.body.appendChild(box);
    try {
      var sweeps = 0;
      var sweep = setInterval(function () {
        sweeps += 1;
        try { doc.querySelectorAll(".my-gate").forEach(function (n) { n.remove(); }); } catch (e) {}
        if (sweeps > 8) clearInterval(sweep);
      }, 400);
    } catch (e) {}
    try { doc.body.style.overflow = "hidden"; } catch (e) {}
    var hide = doc.createElement("style");
    hide.id = "core-wall-hide";
    hide.textContent = "body > *:not(#core-wall){visibility:hidden !important;}";
    (doc.head || doc.documentElement).appendChild(hide);

    var msg = box.querySelector("#core-wall-msg");
    box.querySelectorAll("[data-provider]").forEach(function (button) {
      button.addEventListener("click", function () {
        var provider = button.getAttribute("data-provider");
        if (msg) msg.textContent = "بفتح " + (provider === "google" ? "جوجل" : "جيت هاب") + "…";
        button.disabled = true;
        oauthTimeout(Promise.resolve(startOAuth(provider, root.location.origin + root.location.pathname)), 25000).then(function (result) {
          button.disabled = false;
          if (result && !result.ok && msg) msg.textContent = result.message || "مش قادر أفتح صفحة الدخول.";
        }).catch(function (e) {
          button.disabled = false;
          if (msg) msg.textContent = String((e && e.message) || "مش قادر أفتح صفحة الدخول.");
        });
      });
    });

    var demoBtn = box.querySelector("#core-wall-demo");
    if (demoBtn) demoBtn.addEventListener("click", function () {
      startDemo();
      try { box.remove(); } catch (e) {}
      try { var st = doc.getElementById("core-wall-hide"); if (st) st.remove(); } catch (e) {}
      try { doc.body.style.overflow = ""; } catch (e) {}
      demoBar();
      try { doc.dispatchEvent(new root.CustomEvent("core:auth-changed")); } catch (e) {}
    });

    /* رمز الجهاز: خطوة جوه نفس الشاشة — مفيش شاشة تانية */
    (function () {
      var devBtn = box.querySelector("#core-wall-device");
      var devBox = box.querySelector("#core-wall-devbox");
      var dev1 = box.querySelector("#core-wall-dev");
      var dev2 = box.querySelector("#core-wall-dev2");
      var devGo = box.querySelector("#core-wall-devgo");
      if (!devBtn || !devBox || !devGo) return;
      var savedPass = readJson(PASS_KEY);
      if (savedPass) { dev2.style.display = "none"; devGo.textContent = "دخول"; }
      devBtn.addEventListener("click", function () {
        var open = devBox.hidden;
        devBox.hidden = !open;
        devBtn.textContent = open ? "إخفاء رمز الجهاز" : "الدخول برمز الجهاز";
        if (open && dev1 && dev1.focus) dev1.focus();
      });
      function finishDevice() {
        try { box.remove(); } catch (e) {}
        try { var st = doc.getElementById("core-wall-hide"); if (st) st.remove(); } catch (e) {}
        try { doc.body.style.overflow = ""; } catch (e) {}
        demoBar && demoBar();
        try { doc.dispatchEvent(new root.CustomEvent("core:auth-changed")); } catch (e) {}
      }
      devGo.addEventListener("click", async function () {
        var value = String((dev1 && dev1.value) || "");
        if (!value) { if (msg) msg.textContent = "اكتب الرمز."; return; }
        try {
          if (!savedPass) {
            var again = String((dev2 && dev2.value) || "");
            if (value.length < 6) { if (msg) msg.textContent = "الرمز لازم ٦ حروف أو أرقام على الأقل."; return; }
            if (value !== again) { if (msg) msg.textContent = "الرمزين مش زي بعض."; return; }
            var hash = await digest(value);
            writeJson(PASS_KEY, { hash: hash, at: new Date().toISOString() });
          } else {
            var candidate = await digest(value);
            if (candidate !== savedPass.hash) { if (msg) msg.textContent = "الرمز غلط."; return; }
          }
          writeJson(SESSION_KEY, { mode: "device", email: "", at: new Date().toISOString() });
          finishDevice();
        } catch (e) {
          if (msg) msg.textContent = String((e && e.message) || "مش قادر أدخّلك بالرمز.");
        }
      });
    })();

    var goBtn = box.querySelector("#core-wall-go");
    if (goBtn) goBtn.addEventListener("click", function () {
      var email = String((box.querySelector("#core-wall-email") || {}).value || "").trim();
      var pass = String((box.querySelector("#core-wall-pass") || {}).value || "");
      if (!email || pass.length < 6) { if (msg) msg.textContent = "اكتب الإيميل والباسورد."; return; }
      if (msg) msg.textContent = "بدخل…";
      /* كان بينادي المسار القديم (سوبابيز) اللي اتشال — الزرار كان بيسيب «بدخل…» للأبد.
         signInWithBest بيفضّل Firebase لو مفتاحه متظبط، ويرجع لسوبابيز لو مش متظبط. */
      signInWithBest(config(), email, pass).then(function (record) {
        writeJson(SESSION_KEY, record);
        try { root.document.dispatchEvent(new root.CustomEvent("core:auth-changed")); } catch (e) {}
      }).catch(function (e) { if (msg) msg.textContent = String((e && e.message) || e); });
    });

    return new Promise(function (resolve) {
      function close() {
        try { box.remove(); } catch (e) {}
        try { doc.documentElement.classList.remove("core-locked"); } catch (e) {}
        try { var st = doc.getElementById("core-wall-hide"); if (st) st.remove(); } catch (e) {}
        try { doc.body.style.overflow = ""; } catch (e) {}
        resolve(user());
      }
      if (doc.addEventListener) {
        doc.addEventListener("core:auth-changed", function () { if (isSignedIn()) close(); });
      }
      if (isSignedIn()) close();
    });
  }

  var gatePromise = null;

  /* شاشة دخول واحدة لكل الصفحات: الجذر وagent وstudio وtokens */
  function gate(options) {
    return wall(options);
  }

  /* الشاشة القديمة — مش مستخدمة، سايبينها كمرجع لحد ما تتشال */
  function gateLegacy(options) {
    options = options || {};
    if (gatePromise) return gatePromise;
    var appName = options.appName || "مستر يوسف";
    absorbRedirect();
    if (isSignedIn()) {
      /* الدور من السيرفر قبل ما الصفحة ترسم: أي تغيير في القاعدة يبان على طول */
      var T0 = root.CoreTenant;
      var pulled = (T0 && T0.refreshRole) ? T0.refreshRole() : null;
      return Promise.resolve(pulled).catch(function () {}).then(function () {
        root.document.documentElement.classList.remove("my-pending");
        return user();
      });
    }

    var cfg = config();
    var hasSupabase = !!(cfg.url && cfg.key);
    var accountMode = hasSupabase && !!(readJson(PREF_KEY) || {}).account;
    var pass = readJson(PASS_KEY);

    gatePromise = new Promise(function (resolve) {
      var host = root.document.createElement("div");
      host.className = "my-gate";
      host.setAttribute("role", "dialog");
      host.setAttribute("aria-modal", "true");
      host.innerHTML = [
        '<div class="my-gate__box">',
        '<img class="my-gate__logo" src="' + (options.logo || "../shared/logo.svg") + '" alt="">',
        '<h1 class="my-gate__title">' + (accountMode ? "تسجيل الدخول" : (pass ? "ادخل رمز الجهاز" : "اعمل رمز دخول للجهاز")) + '</h1>',
        '<p class="my-gate__app">' + appName + '</p>',
        '<div class="my-gate__social my-gate__social--top">' + (cfg.providers || []).map(function (p) {
          if (p === "github") return '<div class="my-gate__btn" style="cursor:default;opacity:.9;border-style:dashed">الدخول بجيت هاب غير متاح دلوقتي</div>';
          return '<button class="my-gate__btn" type="button" data-provider="' + p + '">الدخول بـ Google</button>';
        }).join("") + '</div>',
        accountMode
          ? '<div class="my-gate__field"><label class="my-gate__label" for="my-email">الإيميل</label><input class="my-gate__input" id="my-email" type="email" autocomplete="username" placeholder="you@example.com"></div>' +
            '<div class="my-gate__field"><label class="my-gate__label" for="my-pass">الباسورد</label><input class="my-gate__input" id="my-pass" type="password" autocomplete="current-password" placeholder="••••••••"></div>' +
            '<button class="my-gate__btn" type="button" id="my-go">دخول</button>' +
            '<button class="my-gate__btn my-gate__btn--ghost" type="button" id="my-signup">حساب جديد (لسه مش مفعّل)</button>' +
            '<button class="my-gate__btn my-gate__btn--ghost" type="button" id="my-device">الدخول برمز الجهاز بدل الحساب</button>'
          : '<div class="my-gate__field"><label class="my-gate__label" for="my-pass">الرمز</label><input class="my-gate__input" id="my-pass" type="password" autocomplete="current-password" placeholder="٦ حروف أو أرقام على الأقل"></div>' +
            (pass ? '' : '<div class="my-gate__field"><label class="my-gate__label" for="my-pass2">تأكيد الرمز</label><input class="my-gate__input" id="my-pass2" type="password" placeholder="اكتبه تاني"></div>') +
            '<button class="my-gate__btn" type="button" id="my-go">' + (pass ? "دخول" : "اعمل الرمز وادخل") + '</button>' +
            (pass ? '<button class="my-gate__btn my-gate__btn--ghost" type="button" id="my-reset">نسيت الرمز؟</button>' : '') +
            (hasSupabase ? '<button class="my-gate__btn my-gate__btn--ghost" type="button" id="my-account">الدخول بحساب (إيميل وباسورد)</button>' : ''),
        '<p class="my-gate__msg" id="my-msg"></p>',
        '<p class="my-gate__hint">' + (accountMode
          ? "الدخول بحسابك في Supabase — نفس الحساب بيفتح كل أدوات مستر يوسف."
          : "رمز الجهاز بيتحفظ مُشفّر على الجهاز ده بس، وبيفتح كل أدوات مستر يوسف عليه. لو ظبّطت Supabase من الإعدادات هيبقى عندك حساب حقيقي.") + '</p>',
        '</div>'
      ].join("");

      root.document.body.appendChild(host);
      root.document.documentElement.classList.add("my-pending");

      var msg = host.querySelector("#my-msg");
      function say(text, tone) { msg.textContent = text || ""; msg.className = "my-gate__msg" + (tone ? " my-gate__msg--" + tone : ""); }
      function done(record) {
        writeJson(SESSION_KEY, record);
        gatePromise = null;
        host.remove();
        root.document.documentElement.classList.remove("my-pending");
        var T1 = root.CoreTenant;
        var pulled = (T1 && T1.refreshRole) ? T1.refreshRole() : null;
        Promise.resolve(pulled).catch(function () {}).then(function () { resolve(user()); });
      }

      async function submit() {
        var password = (host.querySelector("#my-pass") || {}).value || "";
        if (accountMode) {
          var email = ((host.querySelector("#my-email") || {}).value || "").trim();
          if (!email || password.length < 6) { say("اكتب الإيميل والباسورد.", "bad"); return; }
          say("بدخّل…");
          try { done(await signInWithBest(cfg, email, password)); }
          catch (error) { say("مش قادر أدخّلك: " + (error.message || "خطأ"), "bad"); }
          return;
        }
        if (!pass) {
          var again = (host.querySelector("#my-pass2") || {}).value || "";
          if (password.length < 6) { say("الرمز لازم ٦ حروف أو أرقام على الأقل.", "bad"); return; }
          if (password !== again) { say("الرمزين مش زي بعض.", "bad"); return; }
          var hash = await digest(password);
          writeJson(PASS_KEY, { hash: hash, at: new Date().toISOString() });
          done({ mode: "device", email: "", at: new Date().toISOString() });
          return;
        }
        if (!password) { say("اكتب الرمز.", "bad"); return; }
        var candidate = await digest(password);
        if (candidate !== pass.hash) { say("الرمز غلط.", "bad"); return; }
        done({ mode: "device", email: "", at: new Date().toISOString() });
      }

      host.querySelectorAll("[data-provider]").forEach(function (button) {
        button.addEventListener("click", async function () {
          var provider = button.getAttribute("data-provider");
          say("بفتح صفحة " + provider + "…");
          try {
            var result = await oauthTimeout(startOAuth(provider, root.location.href.split("#")[0]), 25000);
            if (result && !result.ok) say(result.message, "bad");
          } catch (e) { say(String((e && e.message) || "مش قادر أفتح صفحة الدخول."), "bad"); }
        });
      });

      var reset = host.querySelector("#my-reset");
      if (reset) reset.addEventListener("click", function () {
        if (!root.confirm("ده هيشيل رمز الجهاز من المتصفح ده، وتعمل رمز جديد. الحاجات المحفوظة مش هتتمسح. نكمل؟")) return;
        try { root.localStorage.removeItem(PASS_KEY); root.localStorage.removeItem(SESSION_KEY); } catch (e) {}
        root.location.reload();
      });
      var deviceBtn = host.querySelector("#my-device");
      if (deviceBtn) deviceBtn.addEventListener("click", function () {
        writeJson(PREF_KEY, { account: false, at: new Date().toISOString() });
        root.location.reload();
      });
      var accountBtn = host.querySelector("#my-account");
      if (accountBtn) accountBtn.addEventListener("click", function () {
        writeJson(PREF_KEY, { account: true, at: new Date().toISOString() });
        root.location.reload();
      });
      host.querySelector("#my-go").addEventListener("click", submit);
      host.addEventListener("keydown", function (event) { if (event.key === "Enter") submit(); });
      var signup = host.querySelector("#my-signup");
      if (signup) signup.addEventListener("click", async function () {
        var email = ((host.querySelector("#my-email") || {}).value || "").trim();
        var password = (host.querySelector("#my-pass") || {}).value || "";
        if (!email || password.length < 6) { say("اكتب الإيميل وباسورد ٦ حروف على الأقل.", "bad"); return; }
        var fbCfg = (root.YC_CONFIG || {}).firebase || {};
        if (!fbCfg.apiKey && !(cfg.signup && cfg.signup.enabled)) {
          say("التسجيل الذاتي مقفول لحد ما تأكيد الإيميل (SMTP) يتظبط في Supabase. ادخل بحساب موجود، أو استخدم رمز الجهاز.", "bad");
          return;
        }
        say("بفتح حساب…");
        try {
          var record = await signUpWithBest(cfg, email, password);
          if (record) done(record); else say("اتعمل حساب — أكّد الإيميل بعدين ادخل.", "ok");
        } catch (error) { say("مش قادر أفتح حساب: " + (error.message || "خطأ"), "bad"); }
      });
      var first = host.querySelector("#my-email") || host.querySelector("#my-pass");
      if (first && first.focus) first.focus();
    });
    return gatePromise;
  }

  /* فتح الجهاز من غير ما المستخدم يكتب رمز:
     لو مفيش رمز جهاز ولا حساب مربوط، بنعمل رمز عشوائي ونفتح جلسة الجهاز.
     المستخدم مش بيحتاج يعرف الرمز — الجلسة بتفضل محفوظة على الجهاز. */
  async function autoDevice() {
    if (isSignedIn()) return user();
    var cfg2 = config();
    var pref = readJson(PREF_KEY) || {};
    /* الحساب اختياري: جلسة الجهاز بتتفتح دايمًا، والحساب زرار في الإعدادات */
    var pass = readJson(PASS_KEY);
    if (!pass) {
      var rnd = "dev-" + Math.random().toString(36).slice(2) + "-" + Date.now().toString(36);
      var h = await digest(rnd);
      writeJson(PASS_KEY, { hash: h, at: new Date().toISOString(), auto: true });
    }
    writeJson(SESSION_KEY, { mode: "device", email: "", at: new Date().toISOString() });
    return user();
  }

  root.CoreAuth = {
    version: "1.0.0",
    config: config,
    setConfig: setConfig,
    session: session,
    user: user,
    isSignedIn: isSignedIn,
    verify: verify,
    signOut: signOut,
    gate: gate,
    wall: wall,
    isDemo: isDemo,
    startDemo: startDemo,
    endDemo: endDemo,
    demoSession: demoSession,
    autoDevice: autoDevice,
    startOAuth: startOAuth,
    absorbRedirect: absorbRedirect,
    hydrate: hydrate,
    notify: notify,
    tokenExpiry: tokenExpiry,
    tokenExpired: tokenExpired,
    refreshSession: refreshSession,
    ensureFresh: ensureFresh,
    restore: restore
  };
  /* مراقب الإصدار: لو الصفحة اتخدت من الكاش وإصدارها أقدم من version.json،
     بنعمل reload مرة واحدة برقم عشوائي عشان نجيب HTML جديد.
     ده بيعالج إن GitHub Pages بيدّي HTML كاش ومفيش تحكم في الهيدرز. */
  try {
    if (root.fetch && root.document) {
      var checkVersion = function () {
        var tag = root.document.querySelector('script[src*="?v="]') || root.document.querySelector('link[href*="?v="]');
        var mine = tag ? String(tag.src || tag.href || "") : "";
        var mm = mine.match(/[?&]v=(\d\.\d{8}\.\d+)/);
        var myv = mm ? mm[1] : "";
        if (!myv) return; /* مش إصدار بناء (ممكن يكون timestamp) — منقارنش */
        root.fetch(String(ASSET_BASE || "/") + "version.json?t=" + Date.now(), { cache: "no-store" })
          .then(function (r) { return r.json(); })
          .then(function (j) {
            var latest = j && j.version;
            if (!latest || latest === myv) return;
            var key = "core.reloaded." + latest;
            try { if (root.sessionStorage.getItem(key)) return; root.sessionStorage.setItem(key, "1"); } catch (e) {}
            var u = root.location.pathname + "?cb=" + Date.now() + (root.location.hash || "");
            root.location.replace(u);
          })
          .catch(function () {});
      };
      if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", checkVersion);
      else setTimeout(checkVersion, 300);
    }
  } catch (e) {}

  /* استرجاع هادئ أول ما الصفحة تفتح: مفيش نافذة دخول لو المستخدم لسه مسجّل في فايربيس */
  try {
    if (root.document) {
      var kick = function () { restore().catch(function () {}); demoBar(); };
      if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", kick);
      else kick();
    }
  } catch (e) {}
})(typeof window !== "undefined" ? window : globalThis);
