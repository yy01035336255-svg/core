/* ============================================================
   ØªØ­ÙÙÙ Ø·Ø¨ÙØ© Firebase + Ø£Ø±ÙØ§Ù ÙØ§ØªÙÙÙØ© ÙØ¹ ÙÙ ØµÙØ­Ø©
   ------------------------------------------------------------
   Ø§ÙÙÙÙ Ø¯Ù Ø¨ÙØªØ­ÙÙÙ ÙÙ Ø§ÙØ±Ø¦ÙØ³ÙØ© ÙÙÙ Ø§ÙØ£ÙØ³Ø§ÙØ ÙØ¨ÙØ¶ÙÙ Ø§ÙÙÙÙØ§Øª Ø§ÙÙØ·ÙÙØ¨Ø©
   ÙØ¨ÙÙ ÙÙ ÙÙØ³ ÙÙØ§ÙÙ (document.write ÙÙØª Ø§ÙØªØ­ÙÙÙ Ø¨ÙØ­Ø§ÙØ¸ Ø¹ÙÙ Ø§ÙØªØ±ØªÙØ¨).
   ============================================================ */
(function () {
  try {
    var me = (document.currentScript && document.currentScript.src) || "";
    var base = me.replace(/shared\/auth\.js.*$/, "");
    if (!base) return;
    var srcs = ["assets/backend-config.js", "assets/fb-rest.js", "assets/sb-compat.js", "assets/latin-digits.js"];
    for (var i = 0; i < srcs.length; i++) {
      if (document.querySelector('script[data-fb-compat-boot="' + srcs[i] + '"]')) continue;
      document.write('<script data-fb-compat-boot="' + srcs[i] + '" src="' + base + srcs[i] + '"><\/script>');
    }
  } catch (e) {}
})();

/* ============================================================
   Ø§ÙØ¯Ø®ÙÙ Ø§ÙÙÙØ­ÙØ¯ â ÙØ³ØªØ± ÙÙØ³Ù
   ------------------------------------------------------------
   ÙÙ Ø§ÙØ£Ø¯ÙØ§Øª Ø¹ÙÙ ÙÙØ³ Ø§ÙØ£ØµÙ (ÙÙØ³ Ø§ÙØ¯ÙÙÙÙ)Ø ÙØ¬ÙØ³Ø© ÙØ§Ø­Ø¯Ø© ÙÙ
   localStorage Ø¨ØªÙØªØ­ ÙÙ Ø§ÙØ£Ø¯ÙØ§Øª.
   â¢ ÙÙ Ø¥Ø¹Ø¯Ø§Ø¯Ø§Øª Supabase ÙØªØ¸Ø¨Ø·Ø© (Ø±Ø§Ø¨Ø· + ÙÙØªØ§Ø­ anon): Ø¯Ø®ÙÙ Ø¨Ø§ÙØ¥ÙÙÙÙ ÙØ§ÙØ¨Ø§Ø³ÙØ±Ø¯.
   â¢ ÙÙ ÙØ´ ÙØªØ¸Ø¨Ø·Ø©: Ø±ÙØ² Ø¯Ø®ÙÙ ÙÙØ¬ÙØ§Ø² (ÙØªØ¹ÙÙ Ø£ÙÙ ÙØ±Ø©Ø ÙÙØªØ­ÙØ¸ ÙÙØ´ÙÙØ±).
   Ø£Ù Ø£Ø¯Ø§Ø© Ø¨ØªØ³ØªØ¯Ø¹Ù CoreAuth.gate() ÙØ¨Ù ÙØ§ ØªØ¹Ø±Ø¶ ÙØ­ØªÙØ§ÙØ§.
   ============================================================ */
(function (root) {
  "use strict";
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
  /* Ø§ÙÙØ´Ø±ÙØ¹ Ø§ÙØ§ÙØªØ±Ø§Ø¶Ù: Ø§ÙØ±Ø§Ø¨Ø· Ø¨Ø³. Ø§ÙÙÙØªØ§Ø­ Ø§ÙØ¹Ø§Ù (anon) Ø¨ÙØªØ­ÙØ¸ Ø¹ÙÙ Ø§ÙØ¬ÙØ§Ø² ÙÙ Ø´Ø§Ø´Ø© Ø§ÙØ¥Ø¹Ø¯Ø§Ø¯Ø§Øª
     ÙÙØ´ Ø¨ÙØªØ­Ø· ÙÙ Ø§ÙÙØ³ØªÙØ¯Ø¹ Ø¹Ø´Ø§Ù ÙØ­Øµ Ø§ÙØ£Ø³Ø±Ø§Ø± ÙØ¹Ø¯ÙÙ. */
  var DEFAULT_SUPABASE = { url: "https://jbmhwoxrvcokvsaerlla.supabase.co", key: "sb_publishable_OSzoNao4Kz4uGyq3m-Lx3g_P4VwBqqa" };

  /* ÙÙØ· Ø§ÙØªÙÙÙ ÙÙ Ø§ÙØ¹ÙÙØ§Ù ÙÙØ±ÙØ§ ÙÙØª ØªØ­ÙÙÙ Ø§ÙÙÙÙ - ÙØ¨Ù Ø£Ù ÙÙØ¯ ØªØ§ÙÙ
     (Ø²Ù account.js) ÙØ¹ÙÙ replaceState ÙÙÙØ³Ø­Ù. */
  function stashHash() {
    try {
      var h = String((root.location && root.location.hash) || "");
      if (h.indexOf("access_token=") === -1) return;
      root.sessionStorage.setItem("core.oauth.pending", h.replace(/^#/, ""));
    } catch (e) {}
  }
  stashHash();
  /* Ø£Ù Ø¬ÙØ³Ø© ÙØ¯ÙÙØ© (Ø¬ÙØ§Ø²/Ø¨Ø¯ÙÙ ØªÙÙÙ) ØªØªÙØ³Ø­ ÙÙØ±ÙØ§ â ÙÙÙØ´ Ø¯Ø®ÙÙ ÙÙ ØºÙØ± ØªÙÙÙ Ø­ÙÙÙÙ */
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
    // Ø¥Ø¹Ø¯Ø§Ø¯ ÙØ­ÙÙØ¸ ØµØ±ÙØ­Ø ÙØ¥ÙØ§ Ø§ÙÙÙÙØ© Ø§ÙØ§ÙØªØ±Ø§Ø¶ÙØ© Ø§ÙØ«Ø§Ø¨ØªØ©.
    // ÙÙÙØ´ Ø£Ù Ø§ÙØªÙØ§Ø· ØªÙÙØ§Ø¦Ù ÙÙ localStorage: Ø£Ù ÙÙÙØ© ÙÙÙÙØ«Ø© ÙØ§ÙØª ØªÙØ¯Ø±
    // ØªØ­ÙÙÙ ÙØµØ§Ø¯ÙØ© Ø§ÙØªØ·Ø¨ÙÙ ÙØ³ÙØ±ÙØ± ØªØ§ÙÙ (ÙØ±Ø§Ø¬Ø¹Ø© Ø£ÙÙÙØ© Ù¢Ù¦ Ø¯ÙØ³ÙØ¨Ø±).
    var saved = readJson(CONFIG_KEY) || {};
    if (saved.url && saved.key) return saved;
    if (DEFAULT_SUPABASE.url && DEFAULT_SUPABASE.key) return { url: DEFAULT_SUPABASE.url, key: DEFAULT_SUPABASE.key };
    return { url: "", key: "" };
  }

  /* ÙØ²ÙÙØ¯Ø§Øª Ø§ÙØ¯Ø®ÙÙ Ø§ÙÙÙØ­ÙØ¯: Ø¬ÙØ¬Ù ÙÙ Ø§ÙØ£Ø³Ø§Ø³ÙØ ÙØ¨ÙØ¸ÙØ± Ø²Ø±Ø§Ø± ÙÙ Ø¨ÙØ§Ø¨Ø© Ø§ÙØ¯Ø®ÙÙ. */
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

  /* ===== ØµÙØ§Ø­ÙØ© Ø§ÙØªÙÙÙ =====
     Ø¨ÙÙØ±Ø§ ØªØ§Ø±ÙØ® Ø§ÙØ§ÙØªÙØ§Ø¡ (exp) ÙÙ Ø§ÙØªÙÙÙ ÙÙØ³Ù ÙÙ ØºÙØ± Ø£Ù Ø·ÙØ¨ Ø´Ø¨ÙØ©Ø
     ÙÙØ¬Ø¯Ø¯Ù Ø¨Ø§ÙÙrefresh_token ÙØ¨Ù ÙØ§ ÙØ®ÙØµØ ÙÙÙØ³Ø­ Ø§ÙØ¬ÙØ³Ø© ÙÙ Ø§ÙØªØ¬Ø¯ÙØ¯ ÙØ´Ù. */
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
      /* Ø§ÙØªÙÙÙ Ø®ÙØµ: ÙÙ ÙÙÙ refresh_token Ø¨ÙØ¬Ø¯Ø¯Ù ÙÙ Ø§ÙØ®ÙÙÙØ© ÙÙ ØºÙØ± ÙØ§ ÙØ·Ø±Ø¯
         Ø§ÙÙØ³ØªØ®Ø¯Ù ÙØ´Ø§Ø´Ø© Ø§ÙØ¯Ø®ÙÙØ ÙÙÙ ÙÙÙØ´Ø Ø³Ø§Ø¹ØªÙØ§ Ø¨Ø³ ÙÙØ³Ø­ Ø§ÙØ¬ÙØ³Ø©. */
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
    // Ø§Ø­ØªÙØ§Ø·Ù ÙÙ Ø§ÙÙØªØµÙØ­ ÙØ§ÙÙÙÙØ´ SubtleCrypto (ÙÙØ³ Ø§ÙØ¬ÙØ§Ø² Ø¨Ø³)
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


  /* Firebase: Ø¯Ø®ÙÙ Ø§ÙØ¥ÙÙÙÙ ÙØ§ÙØ¨Ø§Ø³ÙØ±Ø¯ ÙØ¨Ø§Ø´Ø±Ø© Ø¹ÙÙ Identity Toolkit â Ø³ÙØ¨Ø§Ø¨ÙØ² Ø§ØªØ´Ø§ÙØª ÙÙ Ø§ÙÙØ³Ø§Ø± */
  async function signInFirebase(email, password) {
    var fb = firebaseConfig();
    if (!fb.apiKey) throw new Error("Firebase ÙØ´ ÙØªØ¸Ø¨Ø·");
    var res = await root.fetch("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=" + encodeURIComponent(fb.apiKey), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, password: password, returnSecureToken: true })
    });
    var body = await res.json().catch(function () { return {}; });
    if (!res.ok) {
      var m = (body.error && body.error.message) || ("HTTP " + res.status);
      if (/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND|INVALID_EMAIL/.test(m)) m = "Ø§ÙØ¥ÙÙÙÙ Ø£Ù Ø§ÙØ¨Ø§Ø³ÙØ±Ø¯ ØºÙØ·";
      throw new Error(m);
    }
    try { root.localStorage.removeItem(PREF_KEY); } catch (e) {}
    return { mode: "firebase", email: email, uid: body.localId || "", token: body.idToken || "", refresh: body.refreshToken || "", at: new Date().toISOString() };
  }

  async function signInWithBest(cfg, email, password) {
    var fb = firebaseConfig();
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
    return null; // ÙØ­ØªØ§Ø¬ ØªØ£ÙÙØ¯ Ø¥ÙÙÙÙ
  }

  // Ø¨Ø¹Ø¯ Ø§ÙØ±Ø¬ÙØ¹ ÙÙ Google/GitHub Ø¨ÙÙØ¬Ù Ø§ÙØªÙÙÙ ÙÙ Ø§ÙÙ hash â Ø¨ÙØ­ÙÙÙÙ ÙØ¬ÙØ³Ø© ÙÙÙØ¶ÙÙ Ø§ÙØ¹ÙÙØ§Ù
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

  /* Ø¨Ø¹Ø¯ Ø§ÙØ±Ø¬ÙØ¹ ÙÙ Ø¬ÙØ¬Ù: Ø§ÙØªÙÙÙ ÙÙØ­Ø¯Ù ÙØ´ ÙÙØ§ÙØ© â Ø¨ÙØ¬ÙØ¨ Ø§ÙÙØ³ØªØ®Ø¯Ù ÙÙ Ø§ÙØ³ÙØ±ÙØ±
     Ø¹Ø´Ø§Ù Ø§ÙÙØ¹Ø±ÙÙ (uid) ÙØªØ­ÙØ¸Ø ÙÙÙ ØµÙ ÙÙ Ø§ÙÙØ§Ø¹Ø¯Ø© ÙØªÙØªØ¨ Ø¹ÙÙ ØµØ§Ø­Ø¨Ù Ø§ÙØµØ­. */
  /* Ø¥Ø´Ø§Ø±Ø© ÙØ§Ø­Ø¯Ø© ÙÙÙØ§Ø¬ÙØ© Ø¥Ù Ø§ÙØ¬ÙØ³Ø© Ø§ØªØºÙØ±Øª. */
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
    /* Firebase: Ø¬ÙØª ÙØ§Ø¨ Ø¨Ø±Ø¶Ù ÙØ¨Ø§Ø´Ø± â ÙÙÙØ´ Ø³ÙØ¨Ø§Ø¨ÙØ² ÙÙ Ø§ÙÙØµ */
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
    /* Firebase: Ø§ÙØ¯Ø®ÙÙ Ø¨Ø¬ÙØ¬Ù Ø¨ÙÙ ÙØ¨Ø§Ø´Ø± â ÙÙÙØ´ Ø³ÙØ¨Ø§Ø¨ÙØ² ÙÙ Ø§ÙÙØµ */
    if (provider === "google" && root.YC && typeof root.YC.signInGoogle === "function") {
      try {
        var fb = await root.YC.signInGoogle();
        if (!fb) return { ok: true }; /* Ø§ØªØ­ÙÙÙ ÙØµÙØ­Ø© Ø¬ÙØ¬Ù */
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
    if (!cfg.url || !cfg.key) return { ok: false, message: "Ø§ÙØ¯Ø®ÙÙ Ø§ÙØ§Ø¬ØªÙØ§Ø¹Ù ÙØ­ØªØ§Ø¬ Ø¥Ø¹Ø¯Ø§Ø¯ Supabase Ø§ÙØ£ÙÙ." };
    var target = cfg.url + "/auth/v1/authorize?provider=" + encodeURIComponent(provider) + "&redirect_to=" + encodeURIComponent(redirectTo);
    try {
      var probe = await root.fetch(target, { method: "GET", redirect: "manual" });
      if (probe && probe.status >= 400) {
        var body = await probe.json().catch(function () { return {}; });
        var text = body.msg || body.error_description || body.error || ("HTTP " + probe.status);
        return { ok: false, message: /not enabled|Unsupported provider/i.test(text) ? "Ø§ÙÙØ²ÙÙØ¯ Ø¯Ù ÙØ³Ù ÙØ´ ÙØªØ¸Ø¨Ø· ÙÙ ÙØ´Ø±ÙØ¹ Supabase." : text };
      }
      root.location.assign(target);
      return { ok: true };
    } catch (error) {
      // Ø§ÙØ±Ø¯ Ø§ÙØ£ÙØ¨ÙÙ (ØªØ­ÙÙÙ ÙÙÙØ²ÙÙØ¯) Ø¨ÙØ±ÙÙ ÙÙ Ø¨Ø¹Ø¶ Ø§ÙÙØªØµÙØ­Ø§Øª â ÙØ¹ÙØ§ÙØ§ Ø¥Ù Ø§ÙÙØ²ÙÙØ¯ ÙØªØ¸Ø¨Ø·
      root.location.assign(target);
      return { ok: true };
    }
  }


  /* ØªØ£ÙÙØ¯ Ø­ÙÙÙÙ: Ø§ÙØªÙÙÙ ÙØ§Ø²Ù ÙÙØ¨ÙÙ /auth/v1/user ÙØ¥ÙØ§ Ø§ÙØ¬ÙØ³Ø© ØªØªÙØ³Ø­ */
  function verify() {
    var s = session();
    if (!s || !s.token) return Promise.resolve(false);
    var cfg = config();
    if (!cfg.url || !cfg.key) return Promise.resolve(false);
    return root.fetch(cfg.url + "/auth/v1/user", {
      headers: { apikey: cfg.key, Authorization: "Bearer " + s.token }, cache: "no-store"
    }).then(function (r) {
      /* 401 ÙØ¹ÙÙ Ø§ÙØªÙÙÙ Ø®ÙØµ Ø£Ù Ø§ØªØ±ÙØ¶: ÙØ­Ø§ÙÙØ© ØªØ¬Ø¯ÙØ¯ ÙØ§Ø­Ø¯Ø© ÙØ¨Ù ÙØ³Ø­ Ø§ÙØ¬ÙØ³Ø© */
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

  /* ===== Ø¨ÙØ§Ø¨Ø© Ø§ÙØ¯Ø®ÙÙ Ø§ÙÙØ§ÙÙØ© =====
     Ø¨ØªØºØ·Ù Ø§ÙØ´Ø§Ø´Ø© ÙÙÙØ§ ÙØ¨Ù Ø£Ù ÙØ­ØªÙÙ: ÙÙÙØ´ Ø£ÙØ³Ø§Ù ÙÙØ§ Ø¨ÙØ§ÙØ§Øª ØºÙØ± Ø¨Ø¹Ø¯ Ø§ÙØ¯Ø®ÙÙ. */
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
    var names = { google: "Ø§ÙØ¯Ø®ÙÙ Ø¨Ø¬ÙØ¬Ù", github: "Ø§ÙØ¯Ø®ÙÙ Ø¨Ø¬ÙØª ÙØ§Ø¨" };
    var icons = { google: "G", github: "â¥" };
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
      + '<h1 style="margin:0;font-size:27px;font-weight:800;letter-spacing:.2px">ÙØ³ØªØ± ÙÙØ³Ù</h1>'
      + '<p style="margin:6px 0 26px;font-size:15px;color:#bfe3da">ÙÙØ­Ø© Ø§ÙØªØ­ÙÙ â Ø§ÙØ¯Ø®ÙÙ ÙØ·ÙÙØ¨</p>'
      + '<div style="background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:20px;padding:18px 16px">'
      + buttons
      + '<div style="margin-top:16px;text-align:right">'
      + '<input id="core-wall-email" type="email" autocomplete="username" placeholder="Ø§ÙØ¥ÙÙÙÙ" style="width:100%;box-sizing:border-box;margin-top:8px;padding:13px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;font:inherit">'
      + '<input id="core-wall-pass" type="password" autocomplete="current-password" placeholder="Ø§ÙØ¨Ø§Ø³ÙØ±Ø¯" style="width:100%;box-sizing:border-box;margin-top:8px;padding:13px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;font:inherit">'
      + '<button id="core-wall-go" type="button" style="width:100%;margin-top:10px;padding:14px 18px;border-radius:14px;border:0;background:#17a08a;color:#fff;font:inherit;font-weight:700;cursor:pointer">Ø¯Ø®ÙÙ Ø¨Ø§ÙØ¥ÙÙÙÙ</button>'
      + '</div>'
      + '<p id="core-wall-msg" style="margin:14px 0 0;font-size:13px;color:#ffd9d9;min-height:18px"></p>'
      + '</div>'
      + '<p style="margin:18px 0 0;font-size:12px;color:#8fb7ae">Ø¬ÙØ³Ø© ÙØ§Ø­Ø¯Ø© ØªÙØªØ­ Ø§ÙÙÙØ­Ø© ÙÙÙ Ø£Ø¯ÙØ§ØªÙØ§ Ø¹ÙÙ Ø¬ÙØ§Ø²Ù.</p>'
      + '</div>';

    /* ÙÙ ÙÙÙ Ø¨ÙØ§Ø¨Ø© ÙØ¯ÙÙØ© Ø¹ÙÙ Ø§ÙØµÙØ­Ø©Ø Ø§ØªØ´Ø§Ù â Ø§ÙØ¨ÙØ§Ø¨Ø© Ø§ÙØ¬Ø¯ÙØ¯Ø© ÙÙ Ø§ÙÙÙ ØªØ¨Ø§Ù */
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
        if (msg) msg.textContent = "Ø¨ÙØªØ­ " + (provider === "google" ? "Ø¬ÙØ¬Ù" : "Ø¬ÙØª ÙØ§Ø¨") + "â¦";
        Promise.resolve(startOAuth(provider, root.location.origin + root.location.pathname)).then(function (result) {
          if (result && !result.ok && msg) msg.textContent = result.message || "ÙØ´ ÙØ§Ø¯Ø± Ø£ÙØªØ­ ØµÙØ­Ø© Ø§ÙØ¯Ø®ÙÙ.";
        }).catch(function () { if (msg) msg.textContent = "ÙØ´ ÙØ§Ø¯Ø± Ø£ÙØªØ­ ØµÙØ­Ø© Ø§ÙØ¯Ø®ÙÙ."; });
      });
    });

    var goBtn = box.querySelector("#core-wall-go");
    if (goBtn) goBtn.addEventListener("click", function () {
      var email = String((box.querySelector("#core-wall-email") || {}).value || "").trim();
      var pass = String((box.querySelector("#core-wall-pass") || {}).value || "");
      if (!email || pass.length < 6) { if (msg) msg.textContent = "Ø§ÙØªØ¨ Ø§ÙØ¥ÙÙÙÙ ÙØ§ÙØ¨Ø§Ø³ÙØ±Ø¯."; return; }
      if (msg) msg.textContent = "Ø¨Ø¯Ø®Ùâ¦";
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
    var appName = options.appName || "ÙØ³ØªØ± ÙÙØ³Ù";
    absorbRedirect();
    if (isSignedIn()) {
      /* Ø§ÙØ¯ÙØ± ÙÙ Ø§ÙØ³ÙØ±ÙØ± ÙØ¨Ù ÙØ§ Ø§ÙØµÙØ­Ø© ØªØ±Ø³Ù: Ø£Ù ØªØºÙÙØ± ÙÙ Ø§ÙÙØ§Ø¹Ø¯Ø© ÙØ¨Ø§Ù Ø¹ÙÙ Ø·ÙÙ */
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
        '<h1 class="my-gate__title">' + (accountMode ? "ØªØ³Ø¬ÙÙ Ø§ÙØ¯Ø®ÙÙ" : (pass ? "Ø§Ø¯Ø®Ù Ø±ÙØ² Ø§ÙØ¬ÙØ§Ø²" : "Ø§Ø¹ÙÙ Ø±ÙØ² Ø¯Ø®ÙÙ ÙÙØ¬ÙØ§Ø²")) + '</h1>',
        '<p class="my-gate__app">' + appName + '</p>',
        '<div class="my-gate__social my-gate__social--top">' + (cfg.providers || []).map(function (p) {
          return '<button class="my-gate__btn" type="button" data-provider="' + p + '">Ø§ÙØ¯Ø®ÙÙ Ø¨Ù ' + (p === "google" ? "Google" : "GitHub") + '</button>';
        }).join("") + '</div>',
        accountMode
          ? '<div class="my-gate__field"><label class="my-gate__label" for="my-email">Ø§ÙØ¥ÙÙÙÙ</label><input class="my-gate__input" id="my-email" type="email" autocomplete="username" placeholder="you@example.com"></div>' +
            '<div class="my-gate__field"><label class="my-gate__label" for="my-pass">Ø§ÙØ¨Ø§Ø³ÙØ±Ø¯</label><input class="my-gate__input" id="my-pass" type="password" autocomplete="current-password" placeholder="â¢â¢â¢â¢â¢â¢â¢â¢"></div>' +
            '<button class="my-gate__btn" type="button" id="my-go">Ø¯Ø®ÙÙ</button>' +
            '<button class="my-gate__btn my-gate__btn--ghost" type="button" id="my-signup">Ø­Ø³Ø§Ø¨ Ø¬Ø¯ÙØ¯ (ÙØ³Ù ÙØ´ ÙÙØ¹ÙÙ)</button>' +
            '<button class="my-gate__btn my-gate__btn--ghost" type="button" id="my-device">Ø§ÙØ¯Ø®ÙÙ Ø¨Ø±ÙØ² Ø§ÙØ¬ÙØ§Ø² Ø¨Ø¯Ù Ø§ÙØ­Ø³Ø§Ø¨</button>'
          : '<div class="my-gate__field"><label class="my-gate__label" for="my-pass">Ø§ÙØ±ÙØ²</label><input class="my-gate__input" id="my-pass" type="password" autocomplete="current-password" placeholder="Ù¦ Ø­Ø±ÙÙ Ø£Ù Ø£Ø±ÙØ§Ù Ø¹ÙÙ Ø§ÙØ£ÙÙ"></div>' +
            (pass ? '' : '<div class="my-gate__field"><label class="my-gate__label" for="my-pass2">ØªØ£ÙÙØ¯ Ø§ÙØ±ÙØ²</label><input class="my-gate__input" id="my-pass2" type="password" placeholder="Ø§ÙØªØ¨Ù ØªØ§ÙÙ"></div>') +
            '<button class="my-gate__btn" type="button" id="my-go">' + (pass ? "Ø¯Ø®ÙÙ" : "Ø§Ø¹ÙÙ Ø§ÙØ±ÙØ² ÙØ§Ø¯Ø®Ù") + '</button>' +
            (pass ? '<button class="my-gate__btn my-gate__btn--ghost" type="button" id="my-reset">ÙØ³ÙØª Ø§ÙØ±ÙØ²Ø</button>' : '') +
            (hasSupabase ? '<button class="my-gate__btn my-gate__btn--ghost" type="button" id="my-account">Ø§ÙØ¯Ø®ÙÙ Ø¨Ø­Ø³Ø§Ø¨ (Ø¥ÙÙÙÙ ÙØ¨Ø§Ø³ÙØ±Ø¯)</button>' : ''),
        '<p class="my-gate__msg" id="my-msg"></p>',
        '<p class="my-gate__hint">' + (accountMode
          ? "Ø§ÙØ¯Ø®ÙÙ Ø¨Ø­Ø³Ø§Ø¨Ù ÙÙ Supabase â ÙÙØ³ Ø§ÙØ­Ø³Ø§Ø¨ Ø¨ÙÙØªØ­ ÙÙ Ø£Ø¯ÙØ§Øª ÙØ³ØªØ± ÙÙØ³Ù."
          : "Ø±ÙØ² Ø§ÙØ¬ÙØ§Ø² Ø¨ÙØªØ­ÙØ¸ ÙÙØ´ÙÙØ± Ø¹ÙÙ Ø§ÙØ¬ÙØ§Ø² Ø¯Ù Ø¨Ø³Ø ÙØ¨ÙÙØªØ­ ÙÙ Ø£Ø¯ÙØ§Øª ÙØ³ØªØ± ÙÙØ³Ù Ø¹ÙÙÙ. ÙÙ Ø¸Ø¨ÙØ·Øª Supabase ÙÙ Ø§ÙØ¥Ø¹Ø¯Ø§Ø¯Ø§Øª ÙÙØ¨ÙÙ Ø¹ÙØ¯Ù Ø­Ø³Ø§Ø¨ Ø­ÙÙÙÙ.") + '</p>',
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
          if (!email || password.length < 6) { say("Ø§ÙØªØ¨ Ø§ÙØ¥ÙÙÙÙ ÙØ§ÙØ¨Ø§Ø³ÙØ±Ø¯.", "bad"); return; }
          say("Ø¨Ø¯Ø®ÙÙâ¦");
          try { done(await signInWithBest(cfg, email, password)); }
          catch (error) { say("ÙØ´ ÙØ§Ø¯Ø± Ø£Ø¯Ø®ÙÙÙ: " + (error.message || "Ø®Ø·Ø£"), "bad"); }
          return;
        }
        if (!pass) {
          var again = (host.querySelector("#my-pass2") || {}).value || "";
          if (password.length < 6) { say("Ø§ÙØ±ÙØ² ÙØ§Ø²Ù Ù¦ Ø­Ø±ÙÙ Ø£Ù Ø£Ø±ÙØ§Ù Ø¹ÙÙ Ø§ÙØ£ÙÙ.", "bad"); return; }
          if (password !== again) { say("Ø§ÙØ±ÙØ²ÙÙ ÙØ´ Ø²Ù Ø¨Ø¹Ø¶.", "bad"); return; }
          var hash = await digest(password);
          writeJson(PASS_KEY, { hash: hash, at: new Date().toISOString() });
          done({ mode: "device", email: "", at: new Date().toISOString() });
          return;
        }
        if (!password) { say("Ø§ÙØªØ¨ Ø§ÙØ±ÙØ².", "bad"); return; }
        var candidate = await digest(password);
        if (candidate !== pass.hash) { say("Ø§ÙØ±ÙØ² ØºÙØ·.", "bad"); return; }
        done({ mode: "device", email: "", at: new Date().toISOString() });
      }

      host.querySelectorAll("[data-provider]").forEach(function (button) {
        button.addEventListener("click", async function () {
          var provider = button.getAttribute("data-provider");
          say("Ø¨ÙØªØ­ ØµÙØ­Ø© " + provider + "â¦");
          var result = await startOAuth(provider, root.location.href.split("#")[0]);
          if (!result.ok) say(result.message, "bad");
        });
      });

      var reset = host.querySelector("#my-reset");
      if (reset) reset.addEventListener("click", function () {
        if (!root.confirm("Ø¯Ù ÙÙØ´ÙÙ Ø±ÙØ² Ø§ÙØ¬ÙØ§Ø² ÙÙ Ø§ÙÙØªØµÙØ­ Ø¯ÙØ ÙØªØ¹ÙÙ Ø±ÙØ² Ø¬Ø¯ÙØ¯. Ø§ÙØ­Ø§Ø¬Ø§Øª Ø§ÙÙØ­ÙÙØ¸Ø© ÙØ´ ÙØªØªÙØ³Ø­. ÙÙÙÙØ")) return;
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
        if (!email || password.length < 6) { say("Ø§ÙØªØ¨ Ø§ÙØ¥ÙÙÙÙ ÙØ¨Ø§Ø³ÙØ±Ø¯ Ù¦ Ø­Ø±ÙÙ Ø¹ÙÙ Ø§ÙØ£ÙÙ.", "bad"); return; }
        if (!(cfg.signup && cfg.signup.enabled)) {
          say("Ø§ÙØªØ³Ø¬ÙÙ Ø§ÙØ°Ø§ØªÙ ÙÙÙÙÙ ÙØ­Ø¯ ÙØ§ ØªØ£ÙÙØ¯ Ø§ÙØ¥ÙÙÙÙ (SMTP) ÙØªØ¸Ø¨Ø· ÙÙ Supabase. Ø§Ø¯Ø®Ù Ø¨Ø­Ø³Ø§Ø¨ ÙÙØ¬ÙØ¯Ø Ø£Ù Ø§Ø³ØªØ®Ø¯Ù Ø±ÙØ² Ø§ÙØ¬ÙØ§Ø².", "bad");
          return;
        }
        say("Ø¨ÙØªØ­ Ø­Ø³Ø§Ø¨â¦");
        try {
          var record = await signUpSupabase(cfg, email, password);
          if (record) done(record); else say("Ø§ØªØ¹ÙÙ Ø­Ø³Ø§Ø¨ â Ø£ÙÙØ¯ Ø§ÙØ¥ÙÙÙÙ Ø¨Ø¹Ø¯ÙÙ Ø§Ø¯Ø®Ù.", "ok");
        } catch (error) { say("ÙØ´ ÙØ§Ø¯Ø± Ø£ÙØªØ­ Ø­Ø³Ø§Ø¨: " + (error.message || "Ø®Ø·Ø£"), "bad"); }
      });
      var first = host.querySelector("#my-email") || host.querySelector("#my-pass");
      if (first && first.focus) first.focus();
    });
    return gatePromise;
  }

  /* ÙØªØ­ Ø§ÙØ¬ÙØ§Ø² ÙÙ ØºÙØ± ÙØ§ Ø§ÙÙØ³ØªØ®Ø¯Ù ÙÙØªØ¨ Ø±ÙØ²:
     ÙÙ ÙÙÙØ´ Ø±ÙØ² Ø¬ÙØ§Ø² ÙÙØ§ Ø­Ø³Ø§Ø¨ ÙØ±Ø¨ÙØ·Ø Ø¨ÙØ¹ÙÙ Ø±ÙØ² Ø¹Ø´ÙØ§Ø¦Ù ÙÙÙØªØ­ Ø¬ÙØ³Ø© Ø§ÙØ¬ÙØ§Ø².
     Ø§ÙÙØ³ØªØ®Ø¯Ù ÙØ´ Ø¨ÙØ­ØªØ§Ø¬ ÙØ¹Ø±Ù Ø§ÙØ±ÙØ² â Ø§ÙØ¬ÙØ³Ø© Ø¨ØªÙØ¶Ù ÙØ­ÙÙØ¸Ø© Ø¹ÙÙ Ø§ÙØ¬ÙØ§Ø². */
  async function autoDevice() {
    if (isSignedIn()) return user();
    var cfg2 = config();
    var pref = readJson(PREF_KEY) || {};
    /* Ø§ÙØ­Ø³Ø§Ø¨ Ø§Ø®ØªÙØ§Ø±Ù: Ø¬ÙØ³Ø© Ø§ÙØ¬ÙØ§Ø² Ø¨ØªØªÙØªØ­ Ø¯Ø§ÙÙÙØ§Ø ÙØ§ÙØ­Ø³Ø§Ø¨ Ø²Ø±Ø§Ø± ÙÙ Ø§ÙØ¥Ø¹Ø¯Ø§Ø¯Ø§Øª */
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
