/* ============================================================
   جسر «حسابي» بين صفحة التصميم والـAPI الحقيقي
   ------------------------------------------------------------
   الصفحة (app.js/adapter.js) بتتكلم مع window.AcademyBackend، والملف
   ده هو التنفيذ الحقيقي فوق AcademyCloud (جلسة Firebase + /api/academy).
   مفيش بيانات تجريبية هنا: لو مفيش جلسة، getUser بيرجّع null فالصفحة
   بتعرض «تم تسجيل الخروج» وزر الدخول.
   ============================================================ */
(function (root) {
  "use strict";

  /* المستوى بييجي من السيرفر (me.level). لو الـworker لسه النسخة القديمة،
     بنحسبه من stats.xp اللي جايّة من السيرفر كمان — الطالب مايقدرش يغيّرها. */
  var LEVELS = [{ key: "bronze", label: "برونزي", min: 0 }, { key: "silver", label: "فضي", min: 500 }, { key: "gold", label: "ذهبي", min: 2000 }];
  function levelLabel(u) {
    if (u && u.level && (u.level.label || typeof u.level === "string")) return u.level.label || u.level;
    var xp = Math.max(0, Number((u && u.stats && u.stats.xp) || 0));
    var i = 0;
    while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1].min) i++;
    return LEVELS[i].label;
  }

  var C = root.AcademyCloud;
  var PREF_KEY = "academy.prefs.v1";

  function prefs() {
    try { return JSON.parse(root.localStorage.getItem(PREF_KEY) || "{}") || {}; } catch (e) { return {}; }
  }
  function setPrefs(p) {
    try { root.localStorage.setItem(PREF_KEY, JSON.stringify(p || {})); } catch (e) {}
  }
  function session() { return C && C.session ? C.session() : null; }
  function unauth() { var e = new Error("انتهت الجلسة، سجل الدخول من جديد"); e.status = 401; return e; }
  function fail(e) {
    if (e && /sign_in_required/.test(String(e.message || ""))) return unauth();
    return e;
  }

  function mapUser(me) {
    var u = (me && me.user) || {};
    var s = session() || {};
    var email = u.email || s.email || "";
    return {
      name: (s.name || u.name || email.split("@")[0] || "طالب"),
      role: (u.role || s.role || "student"),
      username: email.split("@")[0] || "",
      email: email,
      level: levelLabel(u),
      joinedAt: u.createdAt ? String(u.createdAt).slice(0, 10) : "",
      avatar: u.avatarUrl || "",
      prefs: prefs()
    };
  }

  root.AcademyBackend = {
    links: {
      home: "../#/",
      sections: "../#/sections",
      favorites: "../#/fav",
      login: "../#/login",
      assistant: ""
    },

    async getUser() {
      if (!session()) return null;
      try { return mapUser(await C.me()); } catch (e) { throw fail(e); }
    },

    async updateProfile(patch) {
      if (!session()) throw unauth();
      patch = patch || {};
      /* المستوى مش بيتقبل من هنا خالص — السيرفر بيرفضه والواجهة مابتبعتهوش */
      if (patch.name != null) {
        var name = String(patch.name).trim().replace(/\s+/g, " ").slice(0, 40);
        if (!/^[\u0600-\u06FF\u0750-\u077F A-Za-z0-9_.\-]{3,40}$/.test(name)) {
          throw new Error("الاسم من 3 إلى 40 حرفاً بدون رموز خاصة");
        }
        await C.api("me", { name: name });
        var s = session();
        if (s) { s.name = name; root.localStorage.setItem("academy.session.v1", JSON.stringify(s)); }
      }
      if (patch.avatar != null) {
        var data = String(patch.avatar || "");
        var m = data.match(/^data:(image\/[a-z+]+);base64,(.*)$/);
        if (!m) throw new Error("الصورة مش سليمة — اختر صورة PNG أو JPG أو WEBP");
        if (m[2].length > 3 * 1024 * 1024) throw new Error("الصورة كبيرة — أقصى حجم ٥ ميجا");
        if (!C.saveAvatar) throw new Error("تغيير الصورة مش متاح دلوقتي");
        await C.saveAvatar(m[1], m[2]);
      }
      if (patch.prefs != null) setPrefs(patch.prefs);
      return true;
    },

    async changePassword(oldPass, newPass) {
      if (!session()) throw unauth();
      if (!newPass || String(newPass).length < 8) throw new Error("كلمة السر الجديدة ٨ حروف على الأقل");
      var tok = await C.token();
      var res = await root.fetch("https://identitytoolkit.googleapis.com/v1/accounts:update?key=" + C.key(), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: tok, password: String(newPass), returnSecureToken: true })
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok || !data.idToken) {
        var code = (data && data.error && data.error.message) || "";
        throw new Error(/WEAK_PASSWORD/.test(code) ? "كلمة السر ضعيفة — ٨ حروف على الأقل" : "مش قادرين نغيّر كلمة السر دلوقتي");
      }
      var s = session();
      if (s) { s.idToken = data.idToken; s.refreshToken = data.refreshToken || s.refreshToken; s.expiresAt = Date.now() + Number(data.expiresIn || 3600) * 1000; root.localStorage.setItem("academy.session.v1", JSON.stringify(s)); }
      return true;
    },

    async getNotifications() { return []; },

    async logout() {
      if (C && C.signOut) C.signOut();
      return true;
    },

    async login() { root.location.assign("../#/login"); }
  };
})(window);
