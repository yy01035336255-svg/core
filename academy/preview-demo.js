/* ============================================================
   وضع المعاينة (PREVIEW_DEMO)
   ------------------------------------------------------------
   بيشتغل في نسخة المعاينة بس: مفيش تسجيل دخول حقيقي، ومفيش أي نداء
   للسيرفر، ومفيش أي حساب بيتعمل. كل البيانات هنا تجريبية وفي الذاكرة،
   وبيتكتب فوقها بانر واضح إنها معاينة.

   الترتيب في صفحة المعاينة: cloud.js → backend.js → preview-demo.js → adapter.js
   ============================================================ */
(function () {
  "use strict";
  window.PREVIEW_DEMO = true;

  var SKEY = "academy_preview_session";
  var PKEY = "academy_preview_progress";

  function read(k) { try { return JSON.parse(localStorage.getItem(k)) || null; } catch (e) { return null; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  var USERS = [
    { uid: "demo-student", name: "سارة أحمد", email: "sara@example.com", role: "student", teacherUid: "demo-teacher", teacherName: "أ. محمود", code: "", stats: { lessonsDone: 14, pathsDone: 1, certs: 0, examsDone: 3, score: 78 }, createdAt: "2026-12-20T10:00:00.000Z", lastSeenAt: "2027-01-01T18:20:00.000Z" },
    { uid: "demo-student-2", name: "كريم يوسف", email: "karim@example.com", role: "student", teacherUid: "demo-teacher", teacherName: "أ. محمود", code: "", stats: { lessonsDone: 6, pathsDone: 0, certs: 0, examsDone: 1, score: 60 }, createdAt: "2026-12-22T09:30:00.000Z", lastSeenAt: "2026-12-31T21:05:00.000Z" },
    { uid: "demo-student-3", name: "منة الله", email: "menna@example.com", role: "student", teacherUid: "", teacherName: "", code: "", stats: { lessonsDone: 0, pathsDone: 0, certs: 0, examsDone: 0, score: 0 }, createdAt: "2026-12-28T14:00:00.000Z", lastSeenAt: "2026-12-30T12:00:00.000Z" },
    { uid: "demo-teacher", name: "أ. محمود", email: "teacher@example.com", role: "teacher", teacherUid: "", teacherName: "", code: "TCH4X9", stats: { lessonsDone: 0, pathsDone: 0, certs: 0, examsDone: 0, score: 0 }, createdAt: "2026-12-18T08:00:00.000Z", lastSeenAt: "2027-01-01T22:00:00.000Z" },
    { uid: "demo-owner", name: "صاحب المنصة", email: "owner@example.com", role: "owner", teacherUid: "", teacherName: "", code: "", stats: { lessonsDone: 0, pathsDone: 0, certs: 0, examsDone: 0, score: 0 }, createdAt: "2026-12-17T08:00:00.000Z", lastSeenAt: "2027-01-02T01:00:00.000Z" }
  ];

  var NOTES = [
    { id: "n1", title: "الدرس السابع نزل", body: "درس المصفوفات بقى متاح في مسار أساسيات البرمجة.", type: "lesson", read: false, at: "2027-01-01T20:00:00.000Z" },
    { id: "n2", title: "امتحان المسار", body: "امتحان مسار الويب مفتوح لحد يوم ١٠ يناير.", type: "quiz", read: false, at: "2026-12-30T19:00:00.000Z" }
  ];

  function me() { return read(SKEY); }
  function setMe(role) {
    var u = USERS.filter(function (x) { return x.role === role; })[0] || USERS[0];
    write(SKEY, u);
    return u;
  }

  var API = {
    local: false,
    preview: true,
    links: { home: "#", sections: "#sections", favorites: "#favorites", login: "", assistant: "" },
    contact: "معاينة — بيانات تجريبية",
    async getUser() { var u = me(); return u ? JSON.parse(JSON.stringify(u)) : null; },
    async updateProfile(patch) {
      var u = me();
      if (!u) throw new Error("سجّل الدخول الأول");
      patch = patch || {};
      if (typeof patch.name === "string" && patch.name.trim().length >= 3) u.name = patch.name.trim();
      if (typeof patch.avatar === "string") u.avatar = patch.avatar;
      write(SKEY, u);
    },
    async login(email) { return setMe("student"); },
    async register(name) { var u = setMe("student"); if (name) { u.name = name; write(SKEY, u); } return u; },
    async loginWithGoogle() { return setMe("student"); },
    async forgot() { return { ok: true }; },
    async logout() { try { localStorage.removeItem(SKEY); } catch (e) {} },
    async getState() { return read(PKEY); },
    async saveState(s) { write(PKEY, s); },
    async getNotifications() { return NOTES.slice(); },
    async markRead(id) { NOTES.forEach(function (n) { if (id === "all" || n.id === id) n.read = true; }); },
    async deleteNotification(id) { for (var i = NOTES.length - 1; i >= 0; i--) if (NOTES[i].id === id) NOTES.splice(i, 1); },
    async students() {
      var u = me();
      var list = u && u.role === "teacher" ? USERS.filter(function (x) { return x.teacherUid === u.uid; }) : USERS.filter(function (x) { return x.role === "student"; });
      return { ok: true, count: list.length, students: JSON.parse(JSON.stringify(list)) };
    },
    async users() { return { ok: true, totals: { users: USERS.length, students: 3, teachers: 1 }, users: JSON.parse(JSON.stringify(USERS)) }; },
    async stats() {
      return {
        ok: true,
        users: { total: USERS.length, students: 3, teachers: 1, owners: 1 },
        lessonsDone: 20, certs: 2, avgLessonsDone: 6.7,
        lastActivity: "2027-01-02T01:00:00.000Z", libraryOpens: 34, libraryUsage: 34,
        partial: [], note: "معاينة — أرقام تجريبية"
      };
    },
    async setRole(uid, role) { USERS.forEach(function (u) { if (u.uid === uid) u.role = role; }); return { ok: true }; },
    async assign(studentUid, teacherUid) {
      var t = USERS.filter(function (u) { return u.uid === teacherUid; })[0];
      USERS.forEach(function (u) { if (u.uid === studentUid) { u.teacherUid = teacherUid; u.teacherName = t ? t.name : ""; } });
      return { ok: true };
    },
    async resetProgress(uid) { USERS.forEach(function (u) { if (u.uid === uid) u.stats = { lessonsDone: 0, pathsDone: 0, certs: 0, examsDone: 0, score: 0 }; }); return { ok: true }; },
    async notifications(opts) {
      opts = opts || {};
      if (opts.create) { NOTES.unshift({ id: "n" + Date.now(), title: opts.create.title, body: opts.create.body || "", type: "update", read: false, at: new Date().toISOString() }); return { ok: true }; }
      return { ok: true, count: NOTES.length, notifications: NOTES.slice() };
    },
    async bootstrapStatus() { return { ok: true, ownerExists: true, eligible: false }; },
    async bootstrapOwner() { throw new Error("المعاينة للعرض بس"); },
    async activity() { return { ok: true, count: 0, activity: [] }; },
    async trackLibrary() { return { ok: true }; }
  };

  var LESSONS = [
    { id: "les-demo-1", title: "المصفوفات: الأسلوب العملي", track: "js", body: "المصفوفة قايمة مرتبة من القيم. بنبدأ بإنشائها، وبعدين نلف عليها، وبعدين نحل مشكلة حقيقية بيها.", code: "const nums = [3, 7, 2];\nconsole.log(nums.map(n => n * 2));", by: "demo-teacher", byName: "أ. محمود", at: "2027-01-01T19:00:00.000Z", published: true },
    { id: "les-demo-2", title: "أول صفحة HTML", track: "web", body: "الوسم، العنصر، والسمة: تلات كلمات لو فهمتهم تبقى فهمت نص HTML.", code: "<h1>مرحبًا</h1>", by: "demo-teacher", byName: "أ. محمود", at: "2026-12-30T18:00:00.000Z", published: true }
  ];

  API.lessons = async function () {
    var u = me();
    var list = u && u.role === "teacher" ? LESSONS.filter(function (l) { return l.by === u.uid; }) : LESSONS.slice();
    return { ok: true, count: list.length, lessons: JSON.parse(JSON.stringify(list)) };
  };
  API.saveLesson = async function (l) {
    var u = me() || {};
    var id = "les-" + Date.now();
    LESSONS.unshift({ id: id, title: l.title, track: l.track || "", body: l.body || "", code: l.code || "", by: u.uid || "demo-teacher", byName: u.name || "مدرس", at: new Date().toISOString(), published: true });
    return { ok: true, id: id };
  };
  API.deleteLesson = async function (id) {
    for (var i = LESSONS.length - 1; i >= 0; i--) if (LESSONS[i].id === id) LESSONS.splice(i, 1);
    return { ok: true };
  };

  window.AcademyBackend = API;
  window.AcademyCloud = window.AcademyCloud || {};
  window.AcademyCloud.preview = true;
  window.AcademyCloud.session = me;
  window.AcademyCloud.signOut = function () { try { localStorage.removeItem(SKEY); } catch (e) {} return true; };
  window.AcademyCloud.me = async function () { var u = me(); return { ok: true, user: u }; };
  window.AcademyCloud.api = async function () { return {}; };
  window.AcademyCloud.token = async function () { return "preview"; };
  window.AcademyCloud.saveProgress = async function () { return { ok: true }; };
  window.AcademyCloud.pullProgress = async function () { return { state: null }; };
  window.AcademyCloud.absUrl = function (p) { return p || ""; };

  /* ---------- البانر ---------- */
  function banner() {
    if (document.getElementById("preview-bar")) return;
    var css = document.createElement("style");
    css.textContent = "#preview-bar{position:fixed;inset:0 0 auto 0;z-index:9999;display:flex;gap:8px;align-items:center;justify-content:center;flex-wrap:wrap;padding:8px 10px;background:#111;color:#fff;font:600 13px/1.4 system-ui,sans-serif}" +
      "#preview-bar b{color:#ffd75e}" +
      "#preview-bar button{background:#fff2;border:1px solid #fff5;color:#fff;border-radius:999px;padding:4px 12px;font:inherit;cursor:pointer}" +
      "#preview-bar button[aria-pressed=true]{background:#ffd75e;color:#111;border-color:#ffd75e}" +
      "body{padding-top:46px!important}";
    document.head.appendChild(css);
    var bar = document.createElement("div");
    bar.id = "preview-bar";
    bar.setAttribute("role", "status");
    var meta = document.querySelector('meta[name="academy-build"]');
    var build = meta ? String(meta.getAttribute("content") || "") : "";
    bar.innerHTML = '<b>معاينة — بيانات تجريبية</b>' + (build ? '<span style="opacity:.7">بناء ' + build + '</span>' : '') +
      '<span style="opacity:.8">جرّب الدور:</span>' +
      '<button type="button" data-demo-role="student">طالب</button>' +
      '<button type="button" data-demo-role="teacher">مدرس</button>' +
      '<button type="button" data-demo-role="owner">صاحب</button>';
    document.body.appendChild(bar);
    bar.addEventListener("click", function (e) {
      var b = e.target.closest("[data-demo-role]");
      if (!b) return;
      setMe(b.getAttribute("data-demo-role"));
      location.hash = "";
      location.reload();
    });
    var cur = me();
    if (cur) {
      var btn = bar.querySelector('[data-demo-role="' + cur.role + '"]');
      if (btn) btn.setAttribute("aria-pressed", "true");
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", banner);
  else banner();
})();
