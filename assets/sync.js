/* ============================================================
   مستر يوسف — المزامنة والأدوار (مقفولة بمفتاح)
   ------------------------------------------------------------
   الكود جاهز بالكامل، بس المزامنة مطفية افتراضيًا:
   • مفيش أي طلب شبكة بيتشغّل وهي مقفولة (كل دالة بتبدأ بالفحص).
   • الأدوار: مالك (كل حاجة) وموظف (يبيع ويضيف بس).
   • الحل عند التعارض: الأحدث بيفوز، والاتنين بيتسجلوا في سجل التعارض.
   التفعيل بيحصل بمفتاح core.sync.on — وده مش بيتفتح غير بقرار.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var FLAG = "core.sync.on";
  var ROLE_KEY = "core.role";

  var ROLES = {
    owner: { label: "مالك", can: ["sell", "addStock", "editStock", "deleteStock", "addCustomer", "deleteCustomer", "settings", "sync"] },
    employee: { label: "موظف", can: ["sell", "addStock"] }
  };

  function enabled() {
    try { return localStorage.getItem(FLAG) === "1"; } catch (e) { return false; }
  }

  function setEnabled(on) {
    try { localStorage.setItem(FLAG, on ? "1" : "0"); } catch (e) {}
    return enabled();
  }

  function role() {
    try { return localStorage.getItem(ROLE_KEY) === "employee" ? "employee" : "owner"; } catch (e) { return "owner"; }
  }

  function setRole(name) {
    if (!ROLES[name]) return role();
    try { localStorage.setItem(ROLE_KEY, name); } catch (e) {}
    return role();
  }

  function can(action) {
    var list = (ROLES[role()] || ROLES.owner).can;
    return list.indexOf(action) > -1;
  }

  /* حل التعارض: لكل سجل، الأحدث (updatedAt) بيفوز، والفرق بيتسجل */
  function merge(local, remote) {
    var out = { data: {}, conflicts: [], applied: 0 };
    var keys = {};
    Object.keys(local || {}).forEach(function (k) { keys[k] = 1; });
    Object.keys(remote || {}).forEach(function (k) { keys[k] = 1; });
    Object.keys(keys).forEach(function (key) {
      var mine = local ? local[key] : undefined;
      var theirs = remote ? remote[key] : undefined;
      if (mine === undefined) { out.data[key] = theirs; out.applied += 1; return; }
      if (theirs === undefined) { out.data[key] = mine; return; }
      var a = (mine && mine.updatedAt) || 0;
      var b = (theirs && theirs.updatedAt) || 0;
      if (a === b) { out.data[key] = mine; return; }
      if (b > a) { out.data[key] = theirs; out.applied += 1; }
      else out.data[key] = mine;
      out.conflicts.push({ key: key, localAt: a, remoteAt: b, winner: b > a ? "remote" : "local" });
    });
    return out;
  }

  /* أي طلب شبكة لازم يعدي من هنا — ومقفول طالما المفتاح مطفّي */
  async function request(path, options) {
    if (!enabled()) throw new Error("المزامنة مقفولة — مفيش أي طلب اتبعت.");
    var cfg = (window.CoreConfig || {});
    if (!cfg.supabaseUrl) throw new Error("مفيش إعداد سيرفر.");
    return fetch(cfg.supabaseUrl.replace(/\/+$/, "") + path, options || {});
  }

  async function push(payload) {
    return request("/rest/v1/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload || {}) });
  }

  async function pull() {
    return request("/rest/v1/sync?select=*", { method: "GET" });
  }

  function status(text, tone) {
    var el = $("sync-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  function ui() {
    var host = document.getElementById("lock-pin");
    var box = host ? host.closest(".auto-card") || host.parentElement : null;
    if (!box || document.getElementById("sync-box")) return;
    var wrap = document.createElement("div");
    wrap.id = "sync-box";
    wrap.style.cssText = "margin:10px 0;padding:10px 12px;border:1px dashed var(--my-line,#e5e7eb);border-radius:12px";
    var title = document.createElement("div");
    title.style.cssText = "font-weight:800;margin-bottom:4px";
    title.textContent = "🔄 المزامنة والأدوار (مقفولة)";
    var note = document.createElement("div");
    note.className = "hint";
    note.textContent = "المزامنة مطفية لحد ما تتقرر. مفيش أي بيانات بتطلع من الجهاز دلوقتي. الدور الحالي: " + (ROLES[role()] || ROLES.owner).label + ".";
    var row = document.createElement("div");
    row.style.cssText = "display:flex;gap:6px;flex-wrap:wrap;margin-top:6px";
    var roleBtn = document.createElement("button");
    roleBtn.type = "button";
    roleBtn.className = "mini";
    roleBtn.textContent = "بدّل الدور";
    roleBtn.addEventListener("click", function () {
      setRole(role() === "owner" ? "employee" : "owner");
      note.textContent = "الدور الحالي: " + ROLES[role()].label + ". المزامنة لسه مطفية.";
      status("اتغيّر الدور لـ" + ROLES[role()].label + ".", "ok");
    });
    var testBtn = document.createElement("button");
    testBtn.type = "button";
    testBtn.className = "mini";
    testBtn.textContent = "جرّب طلب مزامنة";
    testBtn.addEventListener("click", async function () {
      try { await push({ probe: true }); status("الطلب اتبعت.", "ok"); }
      catch (e) { status(e.message, "bad"); }
    });
    var st = document.createElement("span");
    st.className = "status";
    st.id = "sync-status";
    row.appendChild(roleBtn);
    row.appendChild(testBtn);
    row.appendChild(st);
    wrap.appendChild(title);
    wrap.appendChild(note);
    wrap.appendChild(row);
    box.appendChild(wrap);
  }

  window.CoreSync = {
    // الحفاظ على أي queue مسجّل من account.js (كان بيتمسح لما sync.js يتحمّل بعده)
    queue: (window.CoreSync && typeof window.CoreSync.queue === "function") ? window.CoreSync.queue : function () {},
    enabled: enabled,
    setEnabled: setEnabled,
    role: role,
    setRole: setRole,
    can: can,
    roles: ROLES,
    merge: merge,
    push: push,
    pull: pull,
    request: request,
    ui: ui
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { try { ui(); } catch (e) {} });
  else { try { ui(); } catch (e) {} }
})();
