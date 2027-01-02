/* ============================================================
   الأكاديمية — الحساب والبيانات على السيرفر (v1.0)
   ------------------------------------------------------------
   الملف ده هو الطبقة الوحيدة اللي بتتكلم مع السيرفر:
     • تسجيل حساب جديد / دخول / خروج  (Firebase Auth — إيميل وكلمة سر)
     • إرسال واسترجاع التقدّم           (الـWorker: /academy/*)
     • الأدوار: student · teacher · owner
   والقاعدة: التقدّم بيتحفظ على الجهاز الأول (الأوفلاين زي ما هو)، وبعدين
   بيترفع للسيرفر لو فيه حساب. لو مفيش نت، الشغل بيكمل وبيترفع بعدين.

   مفيش أي سر في الملف ده — مفتاح Firebase العام معروف بطبيعته، والحماية
   الحقيقية في التوكن والـWorker مش في المفتاح.
   ============================================================ */
(function (root) {
  "use strict";

  var CFG = (root.YC_CONFIG && root.YC_CONFIG.firebase) || {};
  var KEY = CFG.apiKey || "AIzaSyBJ4mcGtnn1SLZWrbsxbB4KkJ05vHYNR0c";
  var BASE = "https://core.yy01035336255.workers.dev/api/academy";
  var SKEY = "academy.session.v1";
  var PKEY = "academy.server.progress.at";
  var V = "1.0";

  function store() { try { return root.localStorage; } catch (e) { return null; } }

  function read() {
    var s = store();
    if (!s) return null;
    var raw = null;
    try { raw = s.getItem(SKEY); } catch (e) { return null; }
    if (!raw) return null;
    var obj = null;
    try { obj = JSON.parse(raw); } catch (e) { return null; }
    if (!obj || !obj.idToken || !obj.uid) return null;
    return obj;
  }

  function write(obj) {
    var s = store();
    if (!s) return null;
    try { s.setItem(SKEY, JSON.stringify(obj)); } catch (e) {}
    return obj;
  }

  function clear() {
    var s = store();
    if (!s) return;
    try { s.removeItem(SKEY); s.removeItem(PKEY); } catch (e) {}
  }

  /* ---------- رسائل الأخطاء بالعربي ---------- */
  var MSG = {
    EMAIL_EXISTS: "الإيميل ده معمول عليه حساب بالفعل — جرّب تسجيل الدخول.",
    EMAIL_NOT_FOUND: "مفيش حساب بالإيميل ده. اعمل حساب جديد.",
    INVALID_LOGIN_CREDENTIALS: "الإيميل أو كلمة السر غلط — أو مفيش حساب بالإيميل ده.",
    INVALID_PASSWORD: "كلمة السر غلط.",
    INVALID_EMAIL: "الإيميل مش مظبوط — اكتبه بالشكل example@mail.com.",
    MISSING_PASSWORD: "اكتب كلمة السر.",
    WEAK_PASSWORD: "كلمة السر لازم ٦ حروف أو أكتر.",
    PASSWORD_DOES_NOT_MEET_REQUIREMENTS: "كلمة السر ضعيفة — ٦ حروف على الأقل.",
    TOO_MANY_ATTEMPTS_TRY_LATER: "محاولات كتير في وقت قصير — استنى شوية وجرّب تاني.",
    OPERATION_NOT_ALLOWED: "تسجيل الحسابات بالإيميل مش مفعّل في المشروع دلوقتي. بلّغ مستر يوسف.",
    ADMIN_ONLY_OPERATION: "تسجيل الحسابات بالإيميل مش مفعّل في المشروع دلوقتي. بلّغ مستر يوسف.",
    USER_DISABLED: "الحساب ده متوقف.",
    NETWORK: "مفيش اتصال بالنت — جرّب تاني لما الشبكة ترجع.",
    QUOTA: "خدمة الدخول مش متاحة دلوقتي (حد استخدام على المشروع) — جرّب بعد شوية.",
    Permission: "خدمة الدخول مش متاحة دلوقتي (حد استخدام على المشروع) — جرّب بعد شوية.",
    OPERATION_NOT_ALLOWED_QUOTA: "خدمة الدخول مش متاحة دلوقتي (حد استخدام على المشروع) — جرّب بعد شوية.",
    sign_in_required: "لازم تسجّل دخول الأول.",
    forbidden: "مالكش صلاحية للحاجة دي.",
    code_not_found: "الكود مش صح — خد الكود من مدرسك.",
    code_invalid: "الكود لازم ٤ حروف/أرقام على الأقل.",
    user_not_found: "المستخدم مش موجود.",
    state_too_large: "بيانات التقدّم أكبر من المسموح.",
  };

  function msg(code, fallback) {
    return MSG[code] || fallback || "حصلت مشكلة — جرّب تاني.";
  }

  function post(url, body, headers) {
    if (!root.fetch) return Promise.reject(new Error("NETWORK"));
    var h = { "Content-Type": "application/json" };
    if (headers) Object.keys(headers).forEach(function (k) { h[k] = headers[k]; });
    var p;
    try {
      p = root.fetch(url, { method: "POST", headers: h, body: JSON.stringify(body || {}) });
    } catch (e) {
      return Promise.reject(new Error(msg("NETWORK")));
    }
    return p.catch(function () { throw new Error(msg("NETWORK")); })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (data) {
          return { status: r.status, ok: r.ok, data: data || {} };
        });
      });
  }

  function authError(data, status) {
    var code = data && data.error && data.error.message ? String(data.error.message) : "";
    code = code.split(" ")[0];
    var e = new Error(msg(code, status === 403 ? MSG.OPERATION_NOT_ALLOWED : ""));
    e.code = code || "unknown";
    return e;
  }

  function authCall(path, body) {
    return post("https://identitytoolkit.googleapis.com/v1/accounts:" + path + "?key=" + KEY, body)
      .then(function (res) {
        if (!res.ok || !res.data.idToken) throw authError(res.data, res.status);
        return res.data;
      });
  }

  function absorb(data) {
    var prev = read() || {};
    var now = Date.now();
    var s = {
      uid: data.localId || data.userId || prev.uid,
      email: String(data.email || prev.email || "").toLowerCase(),
      name: prev.name || "",
      role: prev.role || "student",
      idToken: data.idToken,
      refreshToken: data.refreshToken || prev.refreshToken || "",
      expiresAt: now + (Number(data.expiresIn || 3600) * 1000),
      at: now,
    };
    write(s);
    return s;
  }

  /* ---------- الدخول والخروج ---------- */
  function signUp(email, password, name) {
    return authCall("signUp", { email: String(email || "").trim(), password: String(password || ""), returnSecureToken: true })
      .then(function (data) {
        var s = absorb(data);
        s.name = String(name || "").trim().slice(0, 60);
        write(s);
        return me().then(function () { return read(); }).catch(function () { return read(); });
      });
  }

  function signIn(email, password) {
    return authCall("signInWithPassword", { email: String(email || "").trim(), password: String(password || ""), returnSecureToken: true })
      .then(function (data) {
        absorb(data);
        return me().then(function () { return read(); }).catch(function () { return read(); });
      });
  }

  function signOut() { clear(); return true; }

  /* وقت انتهاء التوكن من التوكن نفسه (exp) — أدق من expiresAt المحسوب على الجهاز */
  function jwtExpMs(t) {
    try {
      var p = String(t || "").split(".")[1];
      if (!p) return 0;
      var pad = p.replace(/-/g, "+").replace(/_/g, "/");
      while (pad.length % 4) pad += "=";
      var j = JSON.parse(atob(pad));
      return j && j.exp ? Number(j.exp) * 1000 : 0;
    } catch (e) { return 0; }
  }

  /* بيجدد التوكن لو قرب يخلص (صالح ساعة). force=true معناها جرّب التجديد مهما كان */
  function token(force) {
    var s = read();
    if (!s) return Promise.reject(new Error("sign_in_required"));
    var expiresAt = jwtExpMs(s.idToken) || s.expiresAt || 0;
    if (!force && expiresAt && expiresAt - 60000 > Date.now()) return Promise.resolve(s.idToken);
    if (!s.refreshToken) { clear(); return Promise.reject(new Error("sign_in_required")); }
    return post("https://securetoken.googleapis.com/v1/token?key=" + KEY, { grant_type: "refresh_token", refresh_token: s.refreshToken })
      .then(function (res) {
        if (!res.ok || !res.data.id_token) {
          /* ٤٠٠/٤٠١ = الريفريش مرفوض فعلاً (اتلغى/اتغير) → نمسح الجلسة.
             أي فشل تاني (شبكة، 5xx) مؤقت — منمسحش، وإلا المستخدم بيتطرد بمجرد تقطيع نت. */
          if (res.status === 400 || res.status === 401) clear();
          throw new Error("sign_in_required");
        }
        return absorb({
          localId: res.data.user_id,
          idToken: res.data.id_token,
          refreshToken: res.data.refresh_token,
          expiresIn: res.data.expires_in,
          email: s.email,
        }).idToken;
      });
  }

  /* ---------- نداء الـWorker ---------- */
  function api(action, body) {
    var send = function (tok) { return post(BASE + "/" + action, body || {}, { Authorization: "Bearer " + tok }); };
    return token().then(send).then(function (res) {
      if (res.status !== 401) return res;
      /* 401 ممكن يكون التوكن خلص قبل ما نلاحظ (ساعة الجهاز، أو جلسة قديمة).
         بنجبر تجديد واحد ونحاول تاني قبل أي مسح — قبل كده كان أي 401 بيمسح الجلسة
         ويرجّع المستخدم لشاشة الدخول حتى لو الريفريش كان شغال. */
      return token(true).then(send).catch(function () { return res; });
    }).then(function (res) {
      if (res.status === 401) { clear(); throw new Error("sign_in_required"); }
      if (!res.ok) {
        var code = res.data && res.data.error ? String(res.data.error) : "";
        throw new Error(msg(code, ""));
      }
      return res.data;
    });
  }

  /* ---------- واجهة عالية ---------- */
  function me() {
    return api("me").then(function (data) {
      var s = read();
      if (s && data && data.user) {
        s.role = data.user.role || s.role || "student";
        s.name = data.user.name || s.name || "";
        s.email = data.user.email || s.email;
        s.teacherUid = data.user.teacherUid || "";
        s.code = data.user.code || "";
        s.stats = data.user.stats || s.stats || null;
        s.at = Date.now();
        write(s);
      }
      return data;
    });
  }

  function saveProgress(stateText, stats) {
    return api("save", { state: String(stateText || ""), stats: stats || {} }).then(function (data) {
      var s = read();
      if (s) { s.at = Date.now(); s.stats = stats || s.stats; write(s); }
      try { store().setItem(PKEY, data.at || new Date().toISOString()); } catch (e) {}
      return data;
    });
  }

  function pullProgress() { return api("progress"); }
  function join(code) { return api("join", { code: String(code || "") }); }
  function leave() { return api("leave", {}); }
  function students() { return api("students"); }
  function users() { return api("users"); }
  function setRole(uid, role) { return api("set-role", { uid: uid, role: role }); }
  function assign(studentUid, teacherUid) { return api("assign", { studentUid: studentUid, teacherUid: teacherUid || "" }); }
  function resetProgress(uid) { return api("reset-progress", { uid: uid }); }
  /* صورة البروفايل — بتترفع على حساب المستخدم نفسه */
  function saveAvatar(mime, data) { return api("avatar", { mime: String(mime || ""), data: String(data || "") }); }
  function absUrl(path) {
    var p = String(path || "");
    if (!p) return "";
    if (/^https?:/i.test(p)) return p;
    return BASE.replace(/\/api\/academy$/, "") + p;
  }
  function health() {
    if (!root.fetch) return Promise.resolve(null);
    return root.fetch(BASE + "/health").then(function (r) { return r.json(); }).catch(function () { return null; });
  }


  /* ============================================================
     محتوى الأكاديمية من لوحة التحكم
     ------------------------------------------------------------
     الشاشات بتقرا content/ui.json. الملف ده هو الافتراضي، واللي
     بيتحفظ من اللوحة بيوصل من الـWorker. هنا بنلفّ fetch بحيث أي طلب
     لـ content/ui.json يرجّع الملف مدموج بتعديلات اللوحة — فالتعديل
     بيوصل لكل المستخدمين من غير ما نلمس كود الشاشات.
     ============================================================ */
  var SITE_API = "https://core.yy01035336255.workers.dev/api/academy/site";
  var brandNow = null;

  function uiMerge(base, over) {
    if (over == null) return base;
    if (typeof over !== "object" || Array.isArray(over)) return over;
    var out = {};
    var src = (base && typeof base === "object" && !Array.isArray(base)) ? base : {};
    Object.keys(src).forEach(function (k) { out[k] = src[k]; });
    Object.keys(over).forEach(function (k) {
      var v = over[k];
      if (v === "" || v == null) return;
      out[k] = (typeof v === "object") ? uiMerge(out[k], v) : v;
    });
    return out;
  }

  function paintBrand(brand) {
    if (brand) brandNow = brand;
    if (!brandNow || typeof document === "undefined") return;
    var logo = document.querySelector(".topbar .logo");
    if (logo && brandNow.logo) logo.setAttribute("src", brandNow.logo);
    var name = document.querySelector(".topbar-title b");
    if (name && brandNow.name) name.textContent = brandNow.name;
    var tag = document.querySelector(".topbar-title span");
    if (tag && brandNow.tagline) tag.textContent = brandNow.tagline;
  }

  if (root.fetch && !root.__siteFetchWrapped) {
    root.__siteFetchWrapped = true;
    var realFetch = root.fetch.bind(root);
    var overPromise = null;
    function overrides() {
      if (!overPromise) {
        overPromise = realFetch(SITE_API, { cache: "no-store" })
          .then(function (r) { return r.json(); })
          .then(function (doc) { return (doc && doc.ui) || {}; })
          .catch(function () { return {}; });
      }
      return overPromise;
    }
    root.fetch = function (input, init) {
      var url = typeof input === "string" ? input : ((input && input.url) || "");
      if (!/content\/ui\.json(\?|$)/.test(url)) return realFetch(input, init);
      return Promise.all([realFetch(input, init), overrides()]).then(function (both) {
        var res = both[0], over = both[1];
        return res.json().then(function (file) {
          var merged = uiMerge(file || {}, over);
          if (merged && merged.brand) paintBrand(merged.brand);
          return new Response(JSON.stringify(merged), {
            status: 200,
            headers: { "Content-Type": "application/json; charset=utf-8" }
          });
        });
      });
    };
    if (typeof document !== "undefined" && document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", function () { paintBrand(); });
    } else {
      paintBrand();
    }
  }

  root.AcademyCloud = {
    version: V,
    base: BASE,
    key: function () { return KEY; },
    session: read,
    signIn: signIn,
    signUp: signUp,
    signOut: signOut,
    token: token,
    api: api,
    me: me,
    saveProgress: saveProgress,
    pullProgress: pullProgress,
    join: join,
    leave: leave,
    students: students,
    users: users,
    setRole: setRole,
    assign: assign,
    resetProgress: resetProgress,
    saveAvatar: saveAvatar,
    absUrl: absUrl,
    health: health,
    message: msg,
    serverSavedAt: function () { var s = store(); try { return s ? s.getItem(PKEY) : null; } catch (e) { return null; } },
  };
})(typeof window !== "undefined" ? window : this);
