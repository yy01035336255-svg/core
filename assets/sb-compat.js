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
      try { await m.auth.getRedirectResult(auth); } catch (e) { try { localStorage.setItem("core.fb.rdErr", String((e && e.code) || "") + " | " + String((e && e.message) || e)); } catch (e2) {} }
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
  /* الدخول بجوجل عبر Google Identity Services:
     بنجيب توكن من جوجل نفسها (نافذة مخصّصة مش بتعتمد على تخزين بين النطاقين)
     وبعدين بندخّل بيه Firebase. مفيش تحويل ولا signInWithPopup. */
  window.YC.googleClientId = function () {
    var c = window.CORE_CONFIG || window.YC_CONFIG || {};
    var v = c.googleClientId || c.google_client_id || c.googleOAuthClientId || '';
    if (!v) {
      try {
        var m = document.querySelector('meta[name="google-client-id"]');
        if (m) v = m.getAttribute('content') || '';
      } catch (e) {}
    }
    return String(v || '').trim();
  };
  window.YC.signInGoogle = function () {
    return new Promise(function (resolve, reject) {
      var clientId = window.YC.googleClientId();
      if (!clientId) {
        reject(new Error('الدخول بجوجل محتاج Google Client ID مضبوط في إعدادات المنصة — استخدم الإيميل والباسورد دلوقتي.'));
        return;
      }
      function run() {
        try {
          var client = google.accounts.oauth2.initTokenClient({
            client_id: clientId,
            scope: 'openid email profile',
            callback: async function (resp) {
              if (!resp || !resp.access_token) { reject(new Error('جوجل مرجّعش صلاحية دخول.')); return; }
              try {
                var ctx = await ready();
                var cred = ctx.m.auth.GoogleAuthProvider.credential(null, resp.access_token);
                var res = await ctx.m.auth.signInWithCredential(ctx.auth, cred);
                readyPromise = null;
                resolve(sessionBody(res.user, await res.user.getIdToken()));
              } catch (e) {
                reject(new Error('مش قادر أدخّلك بجوجل: ' + ((e && e.message) || e)));
              }
            },
            error_callback: function (err) {
              reject(new Error('اتلغى الدخول بجوجل' + (err && err.message ? ': ' + err.message : '.')));
            }
          });
          client.requestAccessToken();
        } catch (e) {
          reject(new Error('مش قادر أفتح نافذة جوجل: ' + ((e && e.message) || e)));
        }
      }
      if (window.google && google.accounts && google.accounts.oauth2) { run(); return; }
      var sc = document.createElement('script');
      sc.src = 'https://accounts.google.com/gsi/client';
      sc.async = true; sc.defer = true;
      sc.onload = run;
      sc.onerror = function () { reject(new Error('مش قادر أحمّل سكربت جوجل — اتأكد من النت وجرّب تاني.')); };
      document.head.appendChild(sc);
    });
  };
  window.YC.signInGithub = function () {
    /* التحويل لجيت هاب مش شغّال على النطاق بتاعنا (تخزين بين النطاقين مقفول في كروم)،
       فبنقولها صريحة بدل ما الزرار يفضل «بفتح…» للأبد. */
    return Promise.reject(new Error('الدخول بجيت هاب غير متاح دلوقتي — استخدم الإيميل والباسورد.'));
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
