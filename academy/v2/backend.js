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
    login: function (email, password) { return C.signIn(email, password).then(function () { return C.me().then(toUser); }); },
    register: function (name, email, password) { return C.signUp(email, password, name).then(function () { return C.me().then(toUser); }); },
    forgot: function (email) {
      var url = "https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=" + encodeURIComponent(C.key());
      return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestType: "PASSWORD_RESET", email: String(email || "").trim() }) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error((d && d.error && d.error.message) || "reset_failed"); return { ok: true }; }); });
    },
    saveState: function (s) {
      if (!C.session()) return Promise.reject(norm("sign_in_required"));
      var done = (s && s.done) ? Object.keys(s.done).length : 0;
      var quiz = (s && s.quiz) ? Object.keys(s.quiz).length : 0;
      var stats = { lessonsDone: done, pathsDone: 0, certs: 0, examsDone: quiz, score: 0 };
      return C.saveProgress(JSON.stringify(s), stats).then(function () {}, function (e) { throw norm(e); });
    }
  };

  /* ============================================================
     لوحة التحكم: العقد الجديد window.AcademyBackend.admin
     كل دالة موجودة هنا ليها endpoint حقيقي. أي دالة مش موجودة
     (setLevel · assignTeacher · saveAssistant · saveContent)
     متعرّفةش عن قصد، فالزر بتاعها بيفضل معطّل زي ما العقد بيقول.
     ============================================================ */
  function mapUserRow(u) {
    var lv = (u && u.level) || {};
    return {
      id: String(u.uid || ""),
      name: u.name || "",
      email: u.email || "",
      role: u.role === "owner" ? "admin" : (u.role || "student"),
      level: lv.label || "",
      status: "نشط",
      joinedAt: String(u.createdAt || "").slice(0, 10),
      lastSeen: String(u.lastSeenAt || "").slice(0, 16).replace("T", " ")
    };
  }
  var TARGET_SCOPE = { "الكل": "all", "كل الطلاب": "students", "الطلاب": "students", "المدرسون": "teachers", "المدرسين": "teachers" };

  window.AcademyBackend.admin = {
    listUsers: function () {
      return call("users", { query: { size: 200, role: "all" } }).then(function (d) {
        return (d.users || []).map(mapUserRow);
      });
    },
    getUser: function (id) {
      return call("users", { query: { size: 200, role: "all" } }).then(function (d) {
        var row = (d.users || []).filter(function (u) { return String(u.uid) === String(id); })[0];
        if (!row) throw new Error("user_not_found");
        var out = mapUserRow(row);
        out.lessonsDone = Number((row.stats && row.stats.lessonsDone) || 0);
        out.progress = null;
        out.courses = [];
        out.quizzes = [];
        out.partial = true;
        return out;
      });
    },
    setRole: function (id, role) {
      var next = role === "teacher" ? "teacher" : "student";
      return call("set-role", { method: "POST", body: { uid: String(id), role: next } });
    },
    resetProgress: function (id) { return call("reset-progress", { method: "POST", body: { uid: String(id) } }); },
    deleteUser: function (id) { return call("delete-user", { method: "POST", body: { uid: String(id) } }); },
    sendNotification: function (n) {
      n = n || {};
      var scope = TARGET_SCOPE[String(n.target || "").trim()] || "all";
      return call("notifications", { method: "POST", body: { title: n.title || "", body: n.body || "", scope: scope } });
    },
    listNotifications: function () {
      return call("notifications", {}).then(function (d) {
        return (d.notifications || []).map(function (x) {
          return { title: x.title || "", target: x.scope || "all", date: String(x.at || "").slice(0, 16).replace("T", " "), status: x.read ? "مقروء" : "مرسل" };
        });
      });
    },
    listLog: function () {
      return call("activity", {}).then(function (d) {
        return (d.activity || []).map(function (x) {
          return {
            by: x.actorEmail || "",
            action: x.kind || "",
            target: (x.detail && (x.detail.uid || x.detail.id || x.detail.email)) || "",
            date: String(x.at || "").slice(0, 16).replace("T", " "),
            result: "تم"
          };
        });
      });
    },
    uploadFile: function (file) {
      return new Promise(function (resolve, reject) {
        if (!file) { reject(new Error("file_required")); return; }
        var reader = new FileReader();
        reader.onload = function () {
          var m = /^data:([^;,]+);base64,(.*)$/.exec(String(reader.result || ""));
          if (!m) { reject(new Error("file_read_failed")); return; }
          call("uploads", { method: "POST", body: { name: file.name || "file", mime: m[1], data: m[2] } })
            .then(function (d) { resolve(d.url); }, reject);
        };
        reader.onerror = function () { reject(new Error("file_read_failed")); };
        reader.readAsDataURL(file);
      });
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
})();
