/* ربط صفحة الحساب بالخادم الحقيقي: Firebase Auth (cloud.js) + worker /api/academy.
   يُحمَّل بعد cloud.js وقبل adapter.js. لو cloud.js مش موجود، الصفحة تفضل على الوضع المحلي. */
(function () {
  var C = window.AcademyCloud;
  if (!C || typeof C.me !== "function") return;

  var PREFS = "academy_account_prefs";

  function norm(e) {
    var msg = (e && e.message) ? String(e.message) : String(e || "error");
    var out = new Error(msg);
    out.status = /sign_in_required|\b401\b/.test(msg) ? 401 : 0;
    return out;
  }
  function prefs() { try { return JSON.parse(localStorage.getItem(PREFS)) || {}; } catch (e) { return {}; } }
  function setPrefs(p) { try { localStorage.setItem(PREFS, JSON.stringify(p || {})); } catch (e) {} }
  function levelLabel(u) {
    var l = (u && u.level) || {};
    if (l.key === "gold") return "ذهبي";
    if (l.key === "silver") return "فضي";
    return "برونزي";
  }
  function toUser(d) {
    var u = (d && d.user) || {};
    var av = u.avatarUrl || "";
    return {
      name: u.name || "",
      username: u.code || "",
      email: u.email || "",
      role: u.role === "owner" ? "admin" : (u.role || "student"),
      level: levelLabel(u),
      joinedAt: u.createdAt || "",
      avatar: C.absUrl ? C.absUrl(av) : av,
      prefs: prefs()
    };
  }
  function dataUrl(s) {
    var m = /^data:([^;,]+);base64,(.*)$/.exec(String(s || ""));
    return m ? { mime: m[1], data: m[2] } : null;
  }


  /* ============================================================
     نداءات لوحة التحكم — نفس الـworker بنفس التوكن.
     موجودة هنا عشان أي ملف واجهة يقدر ينادي API.stats() / API.users()
     من غير ما يعرف حاجة عن الـendpoints.
     ============================================================ */
  function call(action, opts) {
    opts = opts || {};
    return C.token().then(function (tok) {
      var qs = "";
      if (opts.query) {
        var parts = [];
        for (var k in opts.query) {
          if (opts.query[k] === undefined || opts.query[k] === null || opts.query[k] === "") continue;
          parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(String(opts.query[k])));
        }
        if (parts.length) qs = "?" + parts.join("&");
      }
      var init = { method: opts.method || "GET", headers: { "Authorization": "Bearer " + tok } };
      if (opts.body) {
        init.headers["Content-Type"] = "application/json";
        init.body = JSON.stringify(opts.body);
      }
      return fetch(C.base + "/" + action + qs, init).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (data) {
          if (r.status === 401) {
            try { C.signOut(); } catch (e) {}
            var e401 = new Error("sign_in_required");
            e401.status = 401;
            throw e401;
          }
          if (!r.ok) {
            var err = new Error((data && data.error) || ("http_" + r.status));
            err.status = r.status;
            err.data = data;
            throw err;
          }
          return data;
        });
      });
    });
  }


  /* ============================================================
     الدخول بجوجل: Google Identity Services (زر جوجل الرسمي) → id_token
     → Firebase REST signInWithIdp. مفيش iframe ولا popup ولا redirect.
     ============================================================ */
  var SKEY = "academy.session.v1";
  var GIS_SRC = "https://accounts.google.com/gsi/client";
  var GIS_CLIENT = "534401738647-btu5gdl70ljap5qm9f5mnl8cnsb5rc64.apps.googleusercontent.com";

  function writeSession(data) {
    var prev = {};
    try { prev = JSON.parse(localStorage.getItem(SKEY)) || {}; } catch (e) { prev = {}; }
    var now = Date.now();
    var s = {
      uid: data.uid || prev.uid || "",
      email: String(data.email || prev.email || "").toLowerCase(),
      name: data.name || prev.name || "",
      role: prev.role || "student",
      idToken: data.idToken,
      refreshToken: data.refreshToken || "",
      expiresAt: now + (Number(data.expiresIn || 3600) * 1000),
      at: now
    };
    try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch (e) {}
    return s;
  }

  function loadGis() {
    if (window.google && window.google.accounts && window.google.accounts.id) return Promise.resolve();
    if (window.__gisPromise) return window.__gisPromise;
    window.__gisPromise = new Promise(function (resolve, reject) {
      var sc = document.createElement("script");
      sc.src = GIS_SRC;
      sc.async = true;
      sc.defer = true;
      sc.onload = function () { resolve(); };
      sc.onerror = function () { reject(new Error("gis_load_failed")); };
      document.head.appendChild(sc);
    });
    return window.__gisPromise;
  }

  /* ============================================================
     الدخول بجوجل — من غير Firebase SDK ومن غير أي مفتاح
     ------------------------------------------------------------
     جوجل بترجّع id_token (credential)، والـWorker هو اللي بيحوّله لجلسة
     Firebase. مفيش apiKey ولا SDK بيتحمّل في الصفحة.
     ============================================================ */
  var googleBusy = false;

  function afterGoogle() {
    try { location.hash = ""; } catch (e) {}
    location.reload();
    return true;
  }

  function onCredential(resp) {
    if (!resp || !resp.credential || googleBusy) return;
    googleBusy = true;
    C.google(resp.credential, location.origin).then(afterGoogle, function () {
      googleBusy = false;
      var t = document.getElementById("gmsg");
      if (t) t.textContent = "تعذر الدخول بجوجل — جرّب بالإيميل وكلمة السر.";
    });
  }

  /* زرار جوجل الرسمي — هو اللي بيرجّع الـid_token، مش أي كود من عندنا */
  function renderGoogle(box) {
    if (!box || !box.parentElement) return Promise.resolve(false);
    /* حارس متزامن: النداء بيتكرر من المؤقتات، فلازم نمنع أي نسخة تانية
       قبل ما الـawait يرجّع (من غير الحارس بطلع ٣ أزرار فوق بعض). */
    if (window.__gBusy || document.getElementById("gbox")) return Promise.resolve(false);
    window.__gBusy = true;
    return loadGis().then(function () {
      if (!window.google || !window.google.accounts || !window.google.accounts.id) return false;
      window.google.accounts.id.initialize({
        client_id: GIS_CLIENT,
        callback: onCredential,
        auto_select: false,
        cancel_on_tap_outside: true,
        ux_mode: "popup",
        locale: "ar"
      });
      var form = box.closest("form") || box.parentElement;
      var holder = document.createElement("div");
      holder.id = "gbox";
      holder.style.margin = "0 0 8px";
      form.insertBefore(holder, form.firstChild);
      window.google.accounts.id.renderButton(holder, {
        theme: "outline", size: "large", text: "continue_with", shape: "pill", locale: "ar", width: 300
      });
      var note = document.createElement("p");
      note.id = "gmsg";
      note.className = "muted";
      note.style.margin = "0 0 10px";
      form.insertBefore(note, holder.nextSibling);
      return true;
    }).catch(function () { window.__gBusy = false; return false; });
  }

  function loginWithGoogle() {
    var email = document.querySelector("#a-email");
    if (!email) return Promise.resolve(false);
    var box = email.closest("label") || email.parentElement;
    if (document.getElementById("gbox")) return Promise.resolve(true);
    return renderGoogle(box);
  }

  window.AcademyBackend = {
    local: false,
    links: { home: "../", sections: "../#/sections", favorites: "../#/fav", login: "../#/login", assistant: "" },
    getUser: function () {
      if (!C.session()) return Promise.resolve(null);
      return C.me().then(toUser, function (e) { throw norm(e); });
    },
    updateProfile: function (patch) {
      patch = patch || {};
      var jobs = [];
      if (typeof patch.name === "string") {
        jobs.push(C.api("me", { name: patch.name }).then(function () {}, function (e) { throw norm(e); }));
      }
      if (typeof patch.avatar === "string") {
        var d = dataUrl(patch.avatar);
        if (d) jobs.push(C.saveAvatar(d.mime, d.data).then(function () {}, function (e) { throw norm(e); }));
      }
      if (patch.prefs && typeof patch.prefs === "object") setPrefs(patch.prefs);
      return Promise.all(jobs).then(function () {});
    },
    logout: function () { try { C.signOut(); } catch (e) {} return Promise.resolve(); },
    getState: function () {
      if (!C.session()) return Promise.resolve(null);
      return C.pullProgress().then(function (d) {
        if (!d || !d.state) return null;
        try { return JSON.parse(d.state); } catch (e) { return null; }
      }, function (e) { throw norm(e); });
    },
    stats: function () { return call("stats"); },
    /* شاشات الأدوار — النداء للـWorker، والفحص النهائي هناك */
    students: function () { return C.students(); },
    setRole: function (uid, role) { return C.setRole(uid, role); },
    assign: function (studentUid, teacherUid) { return C.assign(studentUid, teacherUid || ""); },
    resetProgress: function (uid) { return C.resetProgress(uid); },
    lessons: function () { return call("lessons"); },
    saveLesson: function (l) { return call("save-lesson", { method: "POST", body: l || {} }); },
    deleteLesson: function (id) { return call("delete-lesson", { method: "POST", body: { id: String(id || "") } }); },
    bootstrapOwner: function (code) { return call("bootstrap-owner", { method: "POST", body: { code: String(code || "") } }); },
    bootstrapStatus: function () { return call("bootstrap-status"); },
    users: function (opts) {
      opts = opts || {};
      return call("users", { query: { q: opts.q, role: opts.role, page: opts.page, size: opts.size } });
    },
    notifications: function (opts) {
      opts = opts || {};
      if (opts.create) return call("notifications", { method: "POST", body: opts.create });
      if (opts.remove) return call("notifications", { method: "DELETE", query: { id: opts.remove } });
      return call("notifications", { query: { scope: opts.scope } });
    },
    activity: function (uid) { return call("activity", { query: { uid: uid } }); },
    upload: function (file) {
      return new Promise(function (resolve, reject) {
        if (!file) { reject(new Error("file_required")); return; }
        var reader = new FileReader();
        reader.onload = function () {
          var m = /^data:([^;,]+);base64,(.*)$/.exec(String(reader.result || ""));
          if (!m) { reject(new Error("file_read_failed")); return; }
          call("uploads", { method: "POST", body: { name: file.name || "file", mime: m[1], data: m[2] } }).then(resolve, reject);
        };
        reader.onerror = function () { reject(new Error("file_read_failed")); };
        reader.readAsDataURL(file);
      });
    },
    grade: function (quizId, answers) { return call("grading", { method: "POST", body: { quizId: quizId, answers: answers } }); },
    trackLibrary: function (itemId) { return call("library-open", { method: "POST", body: { itemId: itemId } }); },
    /* الدخول: Firebase Auth نفسه اللي شغال في الأكاديمية */
    login: function (email, password) {
      return C.signIn(email, password).then(function () { return C.me().then(toUser); });
    },
    register: function (name, email, password) {
      return C.signUp(email, password, name).then(function () { return C.me().then(toUser); });
    },
    loginWithGoogle: function () { return loginWithGoogle(); },
    /* الاستعادة من الـWorker — مفيش مفتاح هنا */
    forgot: function (email) { return C.forgot(email); },
    saveState: function (s) {
      if (!C.session()) return Promise.reject(norm("sign_in_required"));
      var done = (s && s.done) ? Object.keys(s.done).length : 0;
      var quiz = (s && s.quiz) ? Object.keys(s.quiz).length : 0;
      var stats = { lessonsDone: done, pathsDone: 0, certs: 0, examsDone: quiz, score: 0 };
      return C.saveProgress(JSON.stringify(s), stats).then(function () {}, function (e) { throw norm(e); });
    }
  };

  /* تسجيل فتح عناصر المكتبة من غير أي تعديل في صفحات الطالب:
     المسار #item/<id> هو نفسه اللي بيفتح العنصر، فبنسمعه من هنا. */
  var SEEN_LIB = {};
  function trackHash() {
    var m = /^#item\/(.+)$/.exec(String(location.hash || ""));
    if (!m) return;
    var id = decodeURIComponent(m[1]);
    if (!id || SEEN_LIB[id]) return;
    if (!C.session()) return;
    SEEN_LIB[id] = 1;
    call("library-open", { method: "POST", body: { itemId: id } }).catch(function () {});
  }
  if (typeof window.addEventListener === "function") {
    window.addEventListener("hashchange", trackHash);
    setTimeout(trackHash, 1500);
  }

  /* زرار جوجل الرسمي فوق حقول الإيميل — مرة واحدة لكل صفحة */
  function paintGoogle() {
    try {
      /* المعاينة مالهاش دخول حقيقي، فمفيش زرار جوجل */
      if (window.PREVIEW_DEMO) return;
      /* جوجل بترفض الأصل إلا لو متسجل في Google Cloud OAuth.
         لحد ما يضيف mr-youssef.pages.dev هناك، الزرار مخفي بدل ما يكون مكسور:
         نفعّله بـ window.ACADEMY_GOOGLE = true قبل تحميل الملف. */
      if (window.ACADEMY_GOOGLE !== true) return;
      var email = document.querySelector("#a-email");
      if (!email || document.getElementById("gbox")) return;
      var box = email.closest("label") || email.parentElement;
      renderGoogle(box);
    } catch (e) {}
  }
  if (typeof window.addEventListener === "function") {
    window.addEventListener("hashchange", function () { setTimeout(paintGoogle, 300); });
    document.addEventListener("DOMContentLoaded", function () { setTimeout(paintGoogle, 600); });
    setTimeout(paintGoogle, 800);
    setInterval(paintGoogle, 1200);
  }
})();
