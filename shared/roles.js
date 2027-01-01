/* ============================================================
   الأدوار على الواجهة — مستر يوسف
   ------------------------------------------------------------
   الأدوار: أدمن · مشرف · مستخدم.

   الأمان الحقيقي على السيرفر (workers/core/roles.ts): كل طلب بيتقارن
   دوره بأقل دور مسموح للمسار، والدور بيتقرا من Firestore مش من المتصفح.
   اللي هنا بيعمل حاجة واحدة: يخفي الأزرار والشاشات اللي مش من دورك،
   عشان ماتدوسش على حاجة هترجع 403. لو حد عدّل اللي هنا بإيده،
   السيرفر لسه بيرفض — الإخفاء ده راحة عين مش حماية.
   ============================================================ */
(function (root) {
  "use strict";

  var KEY = "core.role.v1";
  var WORKER = "https://core.yy01035336255.workers.dev";
  var RANK = { user: 1, supervisor: 2, admin: 3 };
  var AR = { admin: "أدمن", supervisor: "مشرف", user: "مستخدم" };

  /* الشاشات المسموحة لكل دور — بنفس أسماء قايمة الأقسام وشريط البرامج */
  var SCREENS = {
    admin: "*",
    supervisor: [
      "panel", "ai", "va", "path", "agent", "agentcontrol",
      "group-work", "group-content", "group-code", "group-auto",
      "academy", "academy-site",
      "stock", "money", "content", "files", "code", "build", "api",
      "automation", "rules", "syscheck", "export", "progress"
    ],
    user: [
      "panel", "ai", "va", "path",
      "group-work", "group-content", "academy", "academy-site",
      "stock", "money", "content", "files"
    ]
  };

  function read() {
    try { return JSON.parse(root.sessionStorage.getItem(KEY) || "null"); } catch (error) { return null; }
  }
  function current() {
    var saved = read();
    return saved && RANK[saved.role] ? saved.role : null;
  }
  function remember(role, meta) {
    var value = { role: role, at: Date.now(), email: (meta && meta.email) || "" };
    try { root.sessionStorage.setItem(KEY, JSON.stringify(value)); } catch (error) {}
    return value;
  }
  function forget() {
    try { root.sessionStorage.removeItem(KEY); } catch (error) {}
  }
  function label(role) { return AR[role] || "بدون دور"; }
  function rank(role) { return RANK[role] || 0; }

  /* مسموح؟ لو لسه مفيش دور معروف (مش مسجل دخول) بنسيب كل حاجة زي ما هي،
     والسيرفر هو اللي بيرفض في الآخر. */
  function can(screen) {
    var role = current();
    if (!role) return true;
    var list = SCREENS[role];
    if (list === "*") return true;
    if (!screen) return true;
    return list.indexOf(screen) !== -1;
  }

  function hide(node) {
    if (!node) return;
    node.hidden = true;
    node.setAttribute("aria-hidden", "true");
    node.style.display = "none";
  }

  /* بيخفي بنود قايمة الأقسام ([data-screen]) وصفوف شريط البرامج ([data-sw]) */
  function apply(doc) {
    var d = doc || root.document;
    if (!d) return { nav: 0, programs: 0 };
    var hidden = 0;
    var navs = d.querySelectorAll("[data-screen]");
    for (var i = 0; i < navs.length; i++) {
      if (!can(navs[i].getAttribute("data-screen"))) { hide(navs[i]); hidden++; }
    }
    var rows = d.querySelectorAll(".pside__row");
    for (var j = 0; j < rows.length; j++) {
      var sw = rows[j].querySelector("[data-sw]");
      var id = sw ? sw.getAttribute("data-sw") : "";
      if (id && !can(id)) { hide(rows[j]); hidden++; }
    }
    var badge = d.getElementById("core-role-badge");
    var role = current();
    if (badge) {
      if (role && role !== "admin") { badge.textContent = label(role); badge.hidden = false; }
      else badge.hidden = true;
    }
    return { nav: navs.length, programs: rows.length, hidden: hidden };
  }

  /* شاشة «مش مسموح» — بتتحط بدل الصفحة لما حد يفتح لينك مباشر مش من دوره */
  function blocked(host, screen) {
    var d = root.document;
    if (!d || !d.body) return;
    var role = current();
    var box = d.createElement("div");
    box.setAttribute("dir", "rtl");
    box.style.cssText = "max-width:520px;margin:12vh auto;padding:24px;text-align:center;font-family:inherit;background:#fffdf7;border:1px solid #efe6cf;border-radius:16px";
    box.innerHTML = '<div style="font-size:2rem">🔒</div>' +
      '<h1 style="font-size:1.1rem;margin:10px 0 6px">الشاشة دي مش من دورك</h1>' +
      '<p style="font-size:.9rem;line-height:1.9;margin:0 0 14px;color:#6b6350">دورك الحالي: <b>' + label(role) + '</b>. الشاشة «' + String(screen || "") + '» محتاجة دور أعلى. لو محتاجها، اطلب من الأدمن يغيّر دورك.</p>' +
      '<a href="../hub/" style="display:inline-block;font-weight:800;text-decoration:none;color:var(--ink, #1c1c1c);border:1px solid #111;border-radius:10px;padding:10px 16px">رجوع للمركز</a>';
    (host || d.body).innerHTML = "";
    (host || d.body).appendChild(box);
  }

  function sessionToken() {
    try {
      var s = JSON.parse(root.localStorage.getItem("core.auth.session") || "null");
      if (s && s.token) return String(s.token);
    } catch (error) {}
    return "";
  }

  /* بيجيب الدور من السيرفر (مصدر الحقيقة) ويخزّنه للعرض بس */
  function load() {
    var token = sessionToken();
    if (!token || !root.fetch) return Promise.resolve(current());
    return root.fetch(WORKER + "/api/roles", { headers: { Authorization: "Bearer " + token } })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        if (!data || !data.me || !data.me.role) return current();
        remember(data.me.role, { email: data.me.email });
        return data.me.role;
      })
      .catch(function () { return current(); });
  }

  function init() {
    if (!root.document) return;
    var start = function () { apply(); };
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", start);
    else start();
    load().then(start);
  }

  root.CoreRoles = {
    RANK: RANK,
    AR: AR,
    SCREENS: SCREENS,
    current: current,
    label: label,
    rank: rank,
    can: can,
    apply: apply,
    blocked: blocked,
    remember: remember,
    forget: forget,
    load: load,
    init: init
  };

  if (root.document) init();
})(window);
