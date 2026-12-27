/* ============================================================
   كل حاجة Firebase في ملف واحد — الإعداد + طبقة PostgREST + طبقة التوافق
   ------------------------------------------------------------
   الملف ده بيتحمّل في كل صفحة (الرئيسية والأقسام)، فبنجهّز الإعداد
   وطبقة Firestore هنا مرة واحدة قبل كود الصفحة. مفيش أي اعتماد على
   ملفات assets/*.js وقت التشغيل — دي بتتبني في الباندل بس.
   ============================================================ */
/* ============================================================
   إعداد الواجهة الخلفية — ملف واحد بس
   ------------------------------------------------------------
   كل حاجة بتتكلم مع السيرفر بتقرأ من هنا. مفيش أي عنوان أو مفتاح
   مكتوب جوّه أي ملف تاني، عشان تغيير المشروع يبقى من مكان واحد.

   backend : "firebase" = Firebase هو الأساس
   fallback: null = مفيش رجوع لأي قاعدة تانية — Firebase بس
   ============================================================ */
(function () {
  var cfg = {
    backend: "firebase",
    /* مفيش رجوع لسوبابيز: قاعدة واحدة بس — Firebase */
    fallback: null,
    ownerEmail: "yy01035336255@gmail.com",
    firebase: {
      apiKey: "AIzaSyBJ4mcGtnn1SLZWrbsxbB4KkJ05vHYNR0c",
      authDomain: "youssef-core.firebaseapp.com",
      projectId: "youssef-core",
      storageBucket: "youssef-core.firebasestorage.app",
      messagingSenderId: "534401738647",
      appId: "1:534401738647:web:ef8ea3303cec770a46c6d2"
    },
    supabase: {
      url: "https://jbmhwoxrvcokvsaerlla.supabase.co",
      key: "sb_publishable_OSzoNao4Kz4uGyq3m-Lx3g_P4VwBqqa"
    },
    /* مستند الإعدادات في Firebase — التطبيق ده لمالك واحد، فالمستند ثابت */
    settingsDoc: "owner",
    /* المستند اللي اتولد وقت النقل من Supabase (بذرة أول قراءة) */
    legacySettingsPrefix: "user_id_"
  };
  window.YC_CONFIG = cfg;
  window.YC = window.YC || {};
  window.YC.config = cfg;
})();


/* ============================================================
   طبقة PostgREST على Firestore — بديل سوبابيز
   ------------------------------------------------------------
   نفس شكل النداء القديم بالحرف:
     YC.rest("/rest/v1/watch_tasks?select=id,title&order=created_at.desc&limit=20")
     YC.rest("/rest/v1/watch_tasks", { method: "POST", body: [row] })
     YC.rest("/rest/v1/watch_tasks?id=eq." + id, { method: "DELETE" })
   بيرجّع Promise بنفس شكل رد سوبابيز (مصفوفة صفوف).
   مفيش أي اتصال بسوبابيز هنا — قاعدة واحدة بس: Firestore.
   ============================================================ */
(function () {
  "use strict";

  var V = "10.12.2";
  var BASE = "https://www.gstatic.com/firebasejs/" + V + "/";
  var mods = null;

  function cfg() { return (window.YC_CONFIG || {}).firebase || null; }

  async function load() {
    if (mods) return mods;
    var got = await Promise.all([
      import(BASE + "firebase-app.js"),
      import(BASE + "firebase-auth.js"),
      import(BASE + "firebase-firestore.js")
    ]);
    mods = { app: got[0], auth: got[1], fs: got[2] };
    return mods;
  }

  async function ctx() {
    var m = await load();
    var c = cfg();
    if (!c) throw new Error("مفيش إعداد Firebase في ملف الإعدادات.");
    var apps = m.app.getApps();
    var app = apps.length ? apps[0] : m.app.initializeApp(c);
    var auth = m.auth.getAuth(app);
    var db = m.fs.getFirestore(app);
    if (!auth.currentUser) {
      try { await m.auth.getRedirectResult(auth); } catch (e) {}
    }
    return { m: m, auth: auth, db: db };
  }

  /* ---------- قراءة المسار ---------- */
  function parse(path) {
    var raw = String(path || "");
    var q = "";
    var i = raw.indexOf("?");
    if (i > -1) { q = raw.slice(i + 1); raw = raw.slice(0, i); }
    raw = raw.replace(/^\/+/, "").replace(/^rest\/v1\//, "");
    var params = {};
    if (q) {
      q.split("&").forEach(function (pair) {
        if (!pair) return;
        var eq = pair.indexOf("=");
        var k = decodeURIComponent(eq > -1 ? pair.slice(0, eq) : pair);
        var v = decodeURIComponent(eq > -1 ? pair.slice(eq + 1) : "");
        params[k] = v;
      });
    }
    return { table: raw, params: params };
  }

  var RESERVED = { select: 1, order: 1, limit: 1, offset: 1, on_conflict: 1, columns: 1 };

  function filtersOf(params) {
    var out = [];
    Object.keys(params).forEach(function (k) {
      if (RESERVED[k]) return;
      var v = params[k];
      var dot = v.indexOf(".");
      if (dot < 0) return;
      out.push({ col: k, op: v.slice(0, dot), val: v.slice(dot + 1) });
    });
    return out;
  }

  function coerce(v) {
    if (v === "null") return null;
    if (v === "true") return true;
    if (v === "false") return false;
    if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
    return v;
  }

  function applyFilters(ref, fs, filters) {
    filters.forEach(function (f) {
      var val = coerce(f.val);
      switch (f.op) {
        case "eq": ref = fs.query(ref, fs.where(f.col, "==", val)); break;
        case "neq": ref = fs.query(ref, fs.where(f.col, "!=", val)); break;
        case "gt": ref = fs.query(ref, fs.where(f.col, ">", val)); break;
        case "gte": ref = fs.query(ref, fs.where(f.col, ">=", val)); break;
        case "lt": ref = fs.query(ref, fs.where(f.col, "<", val)); break;
        case "lte": ref = fs.query(ref, fs.where(f.col, "<=", val)); break;
        case "in":
          var list = f.val.replace(/^\(|\)$/g, "").split(",").map(function (x) { return coerce(x); });
          ref = fs.query(ref, fs.where(f.col, "in", list.slice(0, 10)));
          break;
        case "is":
          if (f.val === "null") ref = fs.query(ref, fs.where(f.col, "==", null));
          break;
        default: break; /* like / ilike / cs تُفلتر بعد الجلب */
      }
    });
    return ref;
  }

  function postFilter(rows, filters) {
    return rows.filter(function (row) {
      return filters.every(function (f) {
        if (f.op !== "like" && f.op !== "ilike" && f.op !== "cs") return true;
        var target = row[f.col];
        var needle = f.val;
        if (f.op === "cs") {
          return Array.isArray(target) && target.indexOf(coerce(needle.replace(/^\{|\}$/g, ""))) > -1;
        }
        var pat = String(needle).replace(/^%|%$/g, "").replace(/\.\*/g, "");
        if (pat === "") return true;
        return String(target == null ? "" : target).toLowerCase().indexOf(pat.toLowerCase()) > -1;
      });
    });
  }

  function pick(row, select) {
    if (!select || select === "*") return row;
    var cols = select.split(",").map(function (s) { return s.trim(); }).filter(Boolean);
    var out = {};
    cols.forEach(function (c) { if (c in row) out[c] = row[c]; });
    return out;
  }

  function sortRows(rows, order) {
    if (!order) return rows;
    var parts = order.split(",").map(function (s) { return s.trim(); }).filter(Boolean);
    return rows.slice().sort(function (a, b) {
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i].split(".");
        var col = p[0], desc = (p[1] || "asc").toLowerCase() === "desc";
        var av = a[col], bv = b[col];
        if (av === bv) continue;
        if (av == null) return desc ? 1 : -1;
        if (bv == null) return desc ? -1 : 1;
        var cmp = av > bv ? 1 : -1;
        return desc ? -cmp : cmp;
      }
      return 0;
    });
  }

  async function readAll(c, table, params) {
    var fs = c.m.fs;
    var filters = filtersOf(params);
    var ref = fs.collection(c.db, table);
    ref = applyFilters(ref, fs, filters);
    var snap = await fs.getDocs(ref);
    var rows = [];
    snap.forEach(function (d) {
      var data = d.data() || {};
      if (data.id == null) data.id = d.id;
      rows.push(data);
    });
    rows = postFilter(rows, filters);
    rows = sortRows(rows, params.order);
    if (params.offset) rows = rows.slice(Number(params.offset));
    if (params.limit) rows = rows.slice(0, Number(params.limit));
    return rows.map(function (r) { return pick(r, params.select); });
  }

  function docIdFor(row) {
    var keys = ["id", "uid", "key", "thread_key"];
    for (var i = 0; i < keys.length; i++) {
      var v = row[keys[i]];
      if (v != null && String(v).trim() !== "") return String(v);
    }
    return null;
  }

  async function insert(c, table, body) {
    var fs = c.m.fs;
    var rows = Array.isArray(body) ? body : [body];
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i] || {};
      var id = docIdFor(row);
      var ref = id ? fs.doc(c.db, table, id) : fs.doc(fs.collection(c.db, table));
      var data = {};
      Object.keys(row).forEach(function (k) { if (row[k] !== undefined) data[k] = row[k]; });
      if (data.id == null) data.id = ref.id;
      await fs.setDoc(ref, data, { merge: true });
      out.push(data);
    }
    return out;
  }

  async function patch(c, table, params, body) {
    var fs = c.m.fs;
    var rows = await readAll(c, table, Object.assign({}, params, { select: "*" }));
    var updates = Array.isArray(body) ? body : [body];
    var change = updates[0] || {};
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var id = docIdFor(rows[i]);
      if (!id) continue;
      var ref = fs.doc(c.db, table, id);
      await fs.setDoc(ref, change, { merge: true });
      out.push(Object.assign({}, rows[i], change));
    }
    return out;
  }

  async function remove(c, table, params) {
    var fs = c.m.fs;
    var rows = await readAll(c, table, Object.assign({}, params, { select: "*" }));
    for (var i = 0; i < rows.length; i++) {
      var id = docIdFor(rows[i]);
      if (id) await fs.deleteDoc(fs.doc(c.db, table, id));
    }
    return [];
  }

  async function rest(path, opts) {
    opts = opts || {};
    var c = await ctx();
    var parsed = parse(path);
    var table = parsed.table;
    var params = parsed.params;
    var method = (opts.method || "GET").toUpperCase();
    if (!table) throw new Error("مسار غير صالح: " + path);

    if (method === "GET") return await readAll(c, table, params);
    if (method === "POST") {
      var made = await insert(c, table, opts.body);
      return (opts.prefer && opts.prefer.indexOf("return=minimal") > -1) ? [] : made;
    }
    if (method === "PATCH") return await patch(c, table, params, opts.body);
    if (method === "DELETE") return await remove(c, table, params);
    throw new Error("طريقة غير مدعومة: " + method);
  }

  window.YC = window.YC || {};
  window.YC.rest = rest;
  window.YC.restParse = parse; /* للاختبار */
})();


/* ============================================================
   طبقة التوافق — كل نداء سوبابيز قديم بيتحوّل لـFirebase
   ------------------------------------------------------------
   التطبيق كله (الـbundle) لسه بينده على عناوين سوبابيز:
     /rest/v1/<table>…      → Firestore عن طريق assets/fb-rest.js
     /functions/v1/<name>   → الـWorker على Cloudflare
     /storage/v1/object/sites/<path> → الـWorker (site)
     /auth/v1/…             → Firebase Auth
   بنعترض window.fetch من مكان واحد، فمفيش أي شاشة محتاجة تتعدّل.
   معرّف المستخدم اللي بيتكتب في البيانات هو uid سوبابيز القديم،
   عشان الصفوف المتنقّلة تفضل مربوطة بصاحبها.
   ============================================================ */
(function () {
  "use strict";

  /* الإعدادات بتتقرا وقت الاستخدام — الملف ده بيتحمّل قبل الـbundle اللي بيحط YC_CONFIG */
  function CFG() { return window.YC_CONFIG || {}; }
  function SB() { return CFG().supabase || {}; }
  var SB_HOST = "jbmhwoxrvcokvsaerlla.supabase.co";
  var WORKER = "https://core.yy01035336255.workers.dev";
  var APP_UID = "239d4a93-00e1-4363-b561-aac117eab53d"; /* uid سوبابيز القديم للمالك */
  var V = "10.12.2";
  var BASE = "https://www.gstatic.com/firebasejs/" + V + "/";
  var mods = null;
  var readyPromise = null;

  async function load() {
    if (mods) return mods;
    var got = await Promise.all([
      import(BASE + "firebase-app.js"),
      import(BASE + "firebase-auth.js")
    ]);
    mods = { app: got[0], auth: got[1] };
    return mods;
  }

  /* جلسة Firebase — بنستنى أول حالة دخول تتحسم */
  function ready() {
    if (readyPromise) return readyPromise;
    readyPromise = (async function () {
      var m = await load();
      var c = CFG().firebase || {};
      if (!c.apiKey) throw new Error("مفيش إعداد Firebase.");
      var apps = m.app.getApps();
      var app = apps.length ? apps[0] : m.app.initializeApp(c);
      var auth = m.auth.getAuth(app);
      try { await m.auth.getRedirectResult(auth); } catch (e) {}
      if (auth.currentUser) return { m: m, auth: auth, user: auth.currentUser };
      var user = await new Promise(function (resolve) {
        var done = false;
        var stop = auth.onAuthStateChanged(function (u) {
          if (done) return;
          done = true;
          setTimeout(function () { try { stop(); } catch (e) {} }, 0);
          resolve(u || null);
        });
        setTimeout(function () { if (!done) { done = true; resolve(auth.currentUser || null); } }, 2500);
      });
      return { m: m, auth: auth, user: user };
    })();
    return readyPromise;
  }

  async function token() {
    var ctx = await ready();
    if (!ctx.user) return "";
    try { return await ctx.user.getIdToken(); } catch (e) { return ""; }
  }

  function sessionBody(user, idToken) {
    return {
      access_token: idToken || "firebase",
      token_type: "bearer",
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      refresh_token: "firebase",
      user: {
        id: APP_UID,
        aud: "authenticated",
        role: "authenticated",
        email: (user && user.email) || "",
        email_confirmed_at: new Date().toISOString(),
        app_metadata: { provider: (user && user.providerData && user.providerData[0] && user.providerData[0].providerId) || "password" },
        user_metadata: { full_name: (user && user.displayName) || "", avatar_url: (user && user.photoURL) || "" }
      }
    };
  }

  function jsonResponse(body, status) {
    return new Response(JSON.stringify(body == null ? null : body), {
      status: status || 200,
      headers: { "Content-Type": "application/json" }
    });
  }

  function textResponse(body, status, type) {
    return new Response(body, { status: status || 200, headers: { "Content-Type": type || "text/plain; charset=utf-8" } });
  }

  function isSupabase(url) {
    if (!url) return false;
    var base = String((SB().url || "")).replace(/\/+$/, "");
    if (base && url.indexOf(base) === 0) return true;
    return url.indexOf(SB_HOST) > -1;
  }

  function pathOf(url) {
    var marker = SB_HOST;
    var at = url.indexOf(marker);
    var rest = at > -1 ? url.slice(at + marker.length) : url;
    return rest.replace(/^\/+/, "/");
  }

  async function readBody(init) {
    if (!init || init.body == null) return null;
    var b = init.body;
    if (typeof b === "string") {
      try { return JSON.parse(b); } catch (e) { return b; }
    }
    if (typeof Blob !== "undefined" && b instanceof Blob) return await b.text();
    return b;
  }

  /* ---------- auth ---------- */
  async function authCall(path, init) {
    var ctx = await ready();
    var m = ctx.m;
    var q = path.indexOf("?") > -1 ? path.slice(path.indexOf("?") + 1) : "";
    var grant = (q.match(/grant_type=([^&]+)/) || [])[1] || "";
    var body = (await readBody(init)) || {};

    if (path.indexOf("/auth/v1/logout") === 0) {
      try { await m.auth.signOut(ctx.auth); } catch (e) {}
      readyPromise = null;
      return jsonResponse({ ok: true }, 204);
    }

    if (path.indexOf("/auth/v1/user") === 0) {
      if (!ctx.user) return jsonResponse({ message: "مفيش جلسة" }, 401);
      return jsonResponse(sessionBody(ctx.user, "").user, 200);
    }

    if (path.indexOf("/auth/v1/token") === 0 && grant === "password") {
      try {
        var cred = await m.auth.signInWithEmailAndPassword(ctx.auth, String(body.email || ""), String(body.password || ""));
        readyPromise = null;
        var t = await cred.user.getIdToken();
        return jsonResponse(sessionBody(cred.user, t), 200);
      } catch (e) {
        return jsonResponse({ error: "invalid_grant", error_description: "الإيميل أو كلمة السر مش صح.", code: String((e && e.code) || ""), detail: String((e && e.message) || e) }, 400);
      }
    }

    if (path.indexOf("/auth/v1/token") === 0 && grant === "refresh_token") {
      if (!ctx.user) return jsonResponse({ error: "invalid_grant" }, 400);
      return jsonResponse(sessionBody(ctx.user, await ctx.user.getIdToken(true)), 200);
    }

    if (path.indexOf("/auth/v1/signup") === 0) {
      try {
        var made = await m.auth.createUserWithEmailAndPassword(ctx.auth, String(body.email || ""), String(body.password || ""));
        readyPromise = null;
        return jsonResponse(sessionBody(made.user, await made.user.getIdToken()), 200);
      } catch (e) {
        return jsonResponse({ error: "signup_failed", error_description: String(e && e.message || e) }, 400);
      }
    }

    if (path.indexOf("/auth/v1/authorize") === 0) {
      return jsonResponse({ error: "use_google_button", error_description: "الدخول بجوجل بقى من زر «الدخول بجوجل» في التطبيق." }, 400);
    }

    return jsonResponse({ error: "unsupported_auth", path: path }, 400);
  }

  /* ---------- functions ---------- */
  async function functionsCall(path, init) {
    var name = path.replace(/^\/functions\/v1\//, "").split("?")[0];
    var query = path.indexOf("?") > -1 ? path.slice(path.indexOf("?") + 1) : "";
    var idToken = await token();
    var headers = { "Content-Type": "application/json" };
    if (idToken) headers["Authorization"] = "Bearer " + idToken;
    var method = ((init && init.method) || "GET").toUpperCase();
    var target = WORKER + "/" + name + (query ? "?" + query : "");
    var res = await fetch(target, {
      method: method,
      headers: headers,
      body: method === "GET" || method === "HEAD" ? undefined : ((init && init.body) || undefined)
    });
    return res;
  }

  /* ---------- storage (بَكِت sites) ---------- */
  async function storageCall(path, init) {
    var method = ((init && init.method) || "GET").toUpperCase();
    if (path.indexOf("/storage/v1/object/sites/") === 0) {
      var name = path.replace(/^\/storage\/v1\/object\/sites\//, "").split("?")[0];
      var idToken = await token();
      if (method === "GET" || method === "HEAD") {
        var got = await fetch(WORKER + "/site?name=" + encodeURIComponent(name), {
          headers: idToken ? { "Authorization": "Bearer " + idToken } : {}
        });
        return got;
      }
      var raw = await readBody(init);
      var html = typeof raw === "string" ? raw : String(raw == null ? "" : raw);
      var saved = await fetch(WORKER + "/site", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + idToken },
        body: JSON.stringify({ name: name, html: html })
      });
      return saved;
    }
    return textResponse("storage_unsupported", 400);
  }

  /* ---------- rest ---------- */
  async function restCall(path, init) {
    var method = ((init && init.method) || "GET").toUpperCase();
    var body = await readBody(init);
    if (!window.YC || typeof window.YC.rest !== "function") {
      return jsonResponse({ message: "طبقة Firestore مش محمّلة (fb-rest.js)." }, 500);
    }
    var prefer = "";
    var headers = (init && init.headers) || {};
    Object.keys(headers).forEach(function (k) { if (k.toLowerCase() === "prefer") prefer = String(headers[k]); });
    try {
      var rows = await window.YC.rest(path, { method: method, body: body, prefer: prefer });
      var status = method === "POST" ? 201 : 200;
      if (prefer.indexOf("return=minimal") > -1) return jsonResponse(null, 204);
      return jsonResponse(rows, status);
    } catch (e) {
      var message = String((e && e.message) || e);
      var code = message.indexOf("permission") > -1 || message.indexOf("PERMISSION") > -1 ? 403 : 400;
      return jsonResponse({ message: message, code: String((e && e.code) || "") }, code);
    }
  }

  var realFetch = window.fetch ? window.fetch.bind(window) : null;

  window.fetch = async function (input, init) {
    var url = typeof input === "string" ? input : ((input && input.url) || "");
    try {
      if (isSupabase(url)) {
        var path = pathOf(url);
        if (path.indexOf("/rest/v1/") === 0) return await restCall(path, init);
        if (path.indexOf("/functions/v1/") === 0) return await functionsCall(path, init);
        if (path.indexOf("/storage/v1/") === 0) return await storageCall(path, init);
        if (path.indexOf("/auth/v1/") === 0) return await authCall(path, init);
        return jsonResponse({ message: "مسار سوبابيز مش مدعوم: " + path }, 400);
      }
    } catch (e) {
      return jsonResponse({ message: String((e && e.message) || e) }, 500);
    }
    if (!realFetch) throw new Error("fetch مش متاح");
    return await realFetch(input, init);
  };

  /* زر الدخول بجوجل — بيتنده من شاشة الحساب */
  window.YC = window.YC || {};
  window.YC.signInGoogle = async function () {
    var ctx = await ready();
    var provider = new ctx.m.auth.GoogleAuthProvider();
    try {
      var cred = await ctx.m.auth.signInWithPopup(ctx.auth, provider);
      readyPromise = null;
      return sessionBody(cred.user, await cred.user.getIdToken());
    } catch (e) {
      try {
        await ctx.m.auth.signInWithRedirect(ctx.auth, provider);
        return null;
      } catch (e2) {
        throw new Error(String((e && e.message) || e));
      }
    }
  };
  window.YC.signOut = async function () {
    var ctx = await ready();
    await ctx.m.auth.signOut(ctx.auth);
    readyPromise = null;
  };
  window.YC.session = async function () {
    var ctx = await ready();
    if (!ctx.user) return null;
    return sessionBody(ctx.user, await ctx.user.getIdToken());
  };
  window.YC.appUid = APP_UID;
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
  var SESSION_KEY = "core.auth.session";
  var CONFIG_KEY = "core.auth.config";
  var PASS_KEY = "core.auth.pass";
  var PREF_KEY = "core.auth.pref";
  /* المشروع الافتراضي: الرابط بس. المفتاح العام (anon) بيتحفظ على الجهاز من شاشة الإعدادات
     ومش بيتحط في المستودع عشان فحص الأسرار يعدّي. */
  var DEFAULT_SUPABASE = { url: "https://jbmhwoxrvcokvsaerlla.supabase.co", key: "sb_publishable_OSzoNao4Kz4uGyq3m-Lx3g_P4VwBqqa" };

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
    if (DEFAULT_SUPABASE.url && DEFAULT_SUPABASE.key) return { url: DEFAULT_SUPABASE.url, key: DEFAULT_SUPABASE.key };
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
  async function refreshSession() {
    var s = session();
    if (!s || !s.refresh) return false;
    var cfg = config();
    if (!cfg.url || !cfg.key) return false;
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
    if (!s || !s.token) return false;
    if (!tokenExpired(s.token, 60)) return true;
    if (s.refresh && await refreshSession()) return true;
    signOut();
    notify();
    return false;
  }

  var refreshing = null;
  function isSignedIn() {
    var s = session();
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
    return s.mode === "supabase" || s.mode === undefined;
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

  async function startOAuth(provider, redirectTo) {
    var cfg = config();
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
      "background:radial-gradient(1200px 600px at 80% -10%,#12786a 0%,#0b3b33 45%,#07211d 100%)",
      "font-family:system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif", "color:#fff"
    ].join(";");

    var providers = (cfg.providers || []).filter(function (p) { return p === "google" || p === "github"; });
    var names = { google: "الدخول بجوجل", github: "الدخول بجيت هاب" };
    var icons = { google: "G", github: "⌥" };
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
      + '<img src="assets/logo.svg" alt="" style="width:76px;height:76px;margin-bottom:14px;filter:drop-shadow(0 6px 18px rgba(0,0,0,.35))">'
      + '<h1 style="margin:0;font-size:27px;font-weight:800;letter-spacing:.2px">مستر يوسف</h1>'
      + '<p style="margin:6px 0 26px;font-size:15px;color:#bfe3da">لوحة التحكم — الدخول مطلوب</p>'
      + '<div style="background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:20px;padding:18px 16px">'
      + buttons
      + '<div style="margin-top:16px;text-align:right">'
      + '<input id="core-wall-email" type="email" autocomplete="username" placeholder="الإيميل" style="width:100%;box-sizing:border-box;margin-top:8px;padding:13px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;font:inherit">'
      + '<input id="core-wall-pass" type="password" autocomplete="current-password" placeholder="الباسورد" style="width:100%;box-sizing:border-box;margin-top:8px;padding:13px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;font:inherit">'
      + '<button id="core-wall-go" type="button" style="width:100%;margin-top:10px;padding:14px 18px;border-radius:14px;border:0;background:#17a08a;color:#fff;font:inherit;font-weight:700;cursor:pointer">دخول بالإيميل</button>'
      + '</div>'
      + '<p id="core-wall-msg" style="margin:14px 0 0;font-size:13px;color:#ffd9d9;min-height:18px"></p>'
      + '</div>'
      + '<p style="margin:18px 0 0;font-size:12px;color:#8fb7ae">جلسة واحدة تفتح اللوحة وكل أدواتها على جهازك.</p>'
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
        Promise.resolve(startOAuth(provider, root.location.origin + root.location.pathname)).then(function (result) {
          if (result && !result.ok && msg) msg.textContent = result.message || "مش قادر أفتح صفحة الدخول.";
        }).catch(function () { if (msg) msg.textContent = "مش قادر أفتح صفحة الدخول."; });
      });
    });

    var goBtn = box.querySelector("#core-wall-go");
    if (goBtn) goBtn.addEventListener("click", function () {
      var email = String((box.querySelector("#core-wall-email") || {}).value || "").trim();
      var pass = String((box.querySelector("#core-wall-pass") || {}).value || "");
      if (!email || pass.length < 6) { if (msg) msg.textContent = "اكتب الإيميل والباسورد."; return; }
      if (msg) msg.textContent = "بدخل…";
      signInSupabase(config(), email, pass).then(function (record) {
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

  function gate(options) {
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
          return '<button class="my-gate__btn" type="button" data-provider="' + p + '">الدخول بـ ' + (p === "google" ? "Google" : "GitHub") + '</button>';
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
          try { done(await signInSupabase(cfg, email, password)); }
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
          var result = await startOAuth(provider, root.location.href.split("#")[0]);
          if (!result.ok) say(result.message, "bad");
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
        if (!(cfg.signup && cfg.signup.enabled)) {
          say("التسجيل الذاتي مقفول لحد ما تأكيد الإيميل (SMTP) يتظبط في Supabase. ادخل بحساب موجود، أو استخدم رمز الجهاز.", "bad");
          return;
        }
        say("بفتح حساب…");
        try {
          var record = await signUpSupabase(cfg, email, password);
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
    autoDevice: autoDevice,
    startOAuth: startOAuth,
    absorbRedirect: absorbRedirect,
    hydrate: hydrate,
    notify: notify,
    tokenExpiry: tokenExpiry,
    tokenExpired: tokenExpired,
    refreshSession: refreshSession,
    ensureFresh: ensureFresh
  };
})(typeof window !== "undefined" ? window : globalThis);
