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

  /* id_token من جوجل → توكن Firebase */
  function firebaseFromGoogle(idToken) {
    var url = "https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=" + encodeURIComponent(C.key());
    var body = {
      postBody: "id_token=" + encodeURIComponent(idToken) + "&providerId=google.com",
      requestUri: location.origin,
      returnIdToken: true,
      returnSecureToken: true
    };
    return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (!r.ok || !d.idToken) {
            var code = (d && d.error && d.error.message) || "google_signin_failed";
            throw new Error(String(code).split(" ")[0]);
          }
          return d;
        });
      });
  }

  function fbSdk() {
    if (window.__fbP) return window.__fbP;
    window.__fbP = Promise.all([
      import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js")
    ]).then(function (m) {
      var appMod = m[0], authMod = m[1];
      var app = appMod.getApps && appMod.getApps().length ? appMod.getApp() : appMod.initializeApp({
        apiKey: C.key(), authDomain: "youssef-core.firebaseapp.com", projectId: "youssef-core"
      });
      var auth = authMod.getAuth(app);
      /* persistence صريح: local (IndexedDB) مش in-memory ولا session — عشان مستخدم جوجل
         يفضل مسجّل بعد قفل المتصفح. الافتراضي في v10 هو local، بس بنثبّته بالنص. */
      var setP = (authMod.setPersistence && authMod.browserLocalPersistence)
        ? authMod.setPersistence(auth, authMod.browserLocalPersistence).catch(function () {})
        : Promise.resolve();
      return setP.then(function () { return { auth: auth, mod: authMod }; });
    });
    return window.__fbP;
  }

  /* مستخدم جوجل بعد إعادة تشغيل المتصفح: الـSDK بيحفظه في IndexedDB، فبنجيب منه
     توكن جديد بدل ما نطلب منه يدخل تاني. جلسة الإيميل/الباسورد مش محتاجة ده
     (عندها refresh_token وبتتجدد لوحدها في cloud.js). */
  function restoreFromSdk() {
    return fbSdk().then(function (x) {
      var ready = x.auth.authStateReady ? x.auth.authStateReady() : Promise.resolve();
      return ready.then(function () {
        var u = x.auth.currentUser;
        if (!u) return false;
        var s = null;
        try { s = JSON.parse(localStorage.getItem(SKEY)) || null; } catch (e) { s = null; }
        if (s && s.idToken && s.uid === u.uid && s.expiresAt && s.expiresAt - 60000 > Date.now()) return true;
        return u.getIdToken(true).then(function (idToken) {
          writeSession({ idToken: idToken, uid: u.uid, email: u.email || "", name: u.displayName || "", expiresIn: 3000 });
          return true;
        }, function () { return false; });
      });
    }).catch(function () { return false; });
  }

  function saveFromFbUser(u) {
    return u.getIdToken().then(function (idToken) {
      writeSession({ idToken: idToken, uid: u.uid, email: u.email || "", name: u.displayName || "", expiresIn: 3000 });
      try { location.hash = ""; } catch (e) {}
      location.reload();
      return true;
    });
  }

  /* popup على الديسكتوب، وredirect لو البوب أب اتمنع (زي الموبايل) */
  function loginWithGoogle() {
    return fbSdk().then(function (x) {
      var provider = new x.mod.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      return x.mod.signInWithPopup(x.auth, provider).then(function (res) {
        return saveFromFbUser(res.user);
      }, function (err) {
        var code = String((err && err.code) || "");
        if (/popup-blocked|popup-closed-by-user|cancelled-popup-request|operation-not-supported/i.test(code)) {
          return x.mod.signInWithRedirect(x.auth, provider);
        }
        throw err;
      });
    });
  }

  /* رجوع من redirect جوجل */
  function completeGoogleRedirect() {
    return fbSdk().then(function (x) {
      return x.mod.getRedirectResult(x.auth).then(function (res) {
        if (!res || !res.user) return false;
        return saveFromFbUser(res.user);
      });
    }).catch(function () { return false; });
  }

  window.AcademyBackend = {
    local: false,
    links: { home: "../", sections: "../#/sections", favorites: "../#/fav", login: "../#/login", assistant: "" },
    getUser: function () {
      var s = C.session();
      var usable = !!(s && s.idToken && ((s.expiresAt && s.expiresAt - 60000 > Date.now()) || s.refreshToken));
      var pre = usable ? Promise.resolve(true) : restoreFromSdk();
      return pre.then(function () {
        if (!C.session()) return null;
        return C.me().then(toUser, function (e) { throw norm(e); });
      });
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
        loginWithGoogle().catch(function () {
          b.disabled = false;
          b.textContent = "الدخول بجوجل";
        });
      });
      box.parentElement.insertBefore(b, box);
    } catch (e) {}
  }
  if (typeof window.addEventListener === "function") {
    window.addEventListener("hashchange", function () { setTimeout(paintGoogle, 300); });
    document.addEventListener("DOMContentLoaded", function () { setTimeout(paintGoogle, 600); });
    setTimeout(paintGoogle, 800);
    setTimeout(function () { completeGoogleRedirect(); }, 500);
    setInterval(paintGoogle, 1200);
  }
})();
