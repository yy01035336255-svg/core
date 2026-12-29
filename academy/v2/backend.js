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
    saveState: function (s) {
      if (!C.session()) return Promise.reject(norm("sign_in_required"));
      var done = (s && s.done) ? Object.keys(s.done).length : 0;
      var quiz = (s && s.quiz) ? Object.keys(s.quiz).length : 0;
      var stats = { lessonsDone: done, pathsDone: 0, certs: 0, examsDone: quiz, score: 0 };
      return C.saveProgress(JSON.stringify(s), stats).then(function () {}, function (e) { throw norm(e); });
    }
  };
})();
