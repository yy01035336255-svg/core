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
     الدخول بجوجل: Firebase JS SDK (popup) → توكن Firebase، وبعدين
     بنكتب الجلسة بنفس شكل cloud.js بالظبط عشان باقي التطبيق يشتغل زي ما هو.
     ============================================================ */
  var SKEY = "academy.session.v1";
  var FB_VERSION = "10.12.2";
  var fbPromise = null;

  function fb() {
    if (!fbPromise) {
      fbPromise = Promise.all([
        import("https://www.gstatic.com/firebasejs/" + FB_VERSION + "/firebase-app.js"),
        import("https://www.gstatic.com/firebasejs/" + FB_VERSION + "/firebase-auth.js")
      ]).then(function (mods) {
        var appMod = mods[0], authMod = mods[1];
        var app = appMod.getApps && appMod.getApps().length ? appMod.getApp() : appMod.initializeApp({
          apiKey: C.key(),
          authDomain: "youssef-core.firebaseapp.com",
          projectId: "youssef-core"
        });
        return { auth: authMod.getAuth(app), mod: authMod };
      });
    }
    return fbPromise;
  }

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
      refreshToken: "",
      expiresAt: now + (Number(data.expiresIn || 3000) * 1000),
      at: now
    };
    try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch (e) {}
    return s;
  }

  function currentFbUser() {
    return fbPromise ? fbPromise.then(function (x) { return x.auth.currentUser; }).catch(function () { return null; }) : Promise.resolve(null);
  }

  /* التوكن بيخلص بعد ساعة — بنجدده من SDK بهدوء */
  function refreshSession() {
    return currentFbUser().then(function (u) {
      if (!u) return false;
      return u.getIdToken(true).then(function (idToken) {
        writeSession({ idToken: idToken, uid: u.uid, email: u.email || "", name: u.displayName || "", expiresIn: 3000 });
        return true;
      }, function () { return false; });
    });
  }

  function loginWithGoogle() {
    return fb().then(function (x) {
      var provider = new x.mod.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      return x.mod.signInWithRedirect(x.auth, provider);
    });
  }

  /* رجوع من جوجل: أول ما SDK يلاقي مستخدم، بنكتب الجلسة بنفس شكل cloud.js */
  var GOOGLE_WRITING = false;
  function completeGoogleRedirect() {
    return fb().then(function (x) {
      x.mod.onAuthStateChanged(x.auth, function (u) {
        if (!u || GOOGLE_WRITING) return;
        var s = null;
        try { s = JSON.parse(localStorage.getItem(SKEY)); } catch (e) { s = null; }
        if (s && s.idToken && s.email === String(u.email || "").toLowerCase()) return;
        GOOGLE_WRITING = true;
        u.getIdToken().then(function (idToken) {
          writeSession({ idToken: idToken, uid: u.uid, email: u.email || "", name: u.displayName || "", expiresIn: 3000 });
          GOOGLE_WRITING = false;
          try { location.hash = ""; } catch (e) {}
          location.reload();
        }, function () { GOOGLE_WRITING = false; });
      });
      return true;
    }).catch(function () { return false; });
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
    forgot: function (email) {
      var url = "https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=" + encodeURIComponent(C.key());
      return fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestType: "PASSWORD_RESET", email: String(email || "").trim() })
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (!r.ok) {
            var code = (d && d.error && d.error.message) || "reset_failed";
            var e = new Error(code === "EMAIL_NOT_FOUND" ? "مفيش حساب بالإيميل ده" : code);
            e.status = r.status === 400 ? 0 : r.status;
            throw e;
          }
          return { ok: true };
        });
      });
    },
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

  /* زرار «الدخول بجوجل» فوق حقول الإيميل — عنصر واحد بنفس كلاسات الأزرار الموجودة */
  function paintGoogle() {
    try {
      if (!/login/i.test(String(location.hash || ""))) return;
      var email = document.querySelector("#a-email");
      if (!email || document.getElementById("gbtn")) return;
      var box = email.closest("label") || email.parentElement;
      if (!box || !box.parentElement) return;
      var b = document.createElement("button");
      b.type = "button";
      b.id = "gbtn";
      b.className = "btn";
      b.style.marginBottom = "10px";
      b.textContent = "الدخول بجوجل";
      b.addEventListener("click", function () {
        b.disabled = true;
        b.textContent = "بيتم الدخول…";
        loginWithGoogle().then(function () {
          location.hash = "";
          location.reload();
        }, function (e) {
          b.disabled = false;
          b.textContent = "الدخول بجوجل";
          var err = document.querySelector(".err") || document.querySelector("[role=alert]");
          if (err) err.textContent = (e && e.message) || "تعذر الدخول بجوجل";
        });
      });
      box.parentElement.insertBefore(b, box);
    } catch (e) {}
  }
  if (typeof window.addEventListener === "function") {
    window.addEventListener("hashchange", function () { setTimeout(paintGoogle, 300); });
    document.addEventListener("DOMContentLoaded", function () { setTimeout(paintGoogle, 600); });
    setTimeout(paintGoogle, 800);
    setTimeout(function () { completeGoogleRedirect(); }, 400);
    setInterval(paintGoogle, 1200);
  }
})();
