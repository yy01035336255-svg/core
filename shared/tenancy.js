/* ============================================================
   المستأجرين والأدوار — مستر يوسف
   ------------------------------------------------------------
   الأدوار: owner (صاحب الحساب) / franchise (فرع موافق عليه) / none.
   كل بيانات بتتخزن بمفتاح فيه معرّف المستأجر، فمستأجر مايشوفش بيانات غيره
   حتى لو الاتنين على نفس الجهاز.
   • CoreTenant.current()      معرّف المستأجر الحالي
   • CoreTenant.role()         owner | franchise | none
   • CoreTenant.key("x")       مفتاح مخزّن خاص بالمستأجر
   • CoreTenant.get/set/remove تخزين مفصول بالمستأجر
   العزل الحقيقي على السيرفر في shared/schema.sql (RLS في Supabase).
   ============================================================ */
(function (root) {
  "use strict";
  var OWNER_KEY = "core.tenant.owner";

  function session() {
    try { return JSON.parse(root.localStorage.getItem("core.auth.session") || "null"); } catch (e) { return null; }
  }

  function current() {
    var s = session();
    if (s && (s.tenant || s.uid || s.email)) return String(s.tenant || s.uid || s.email);
    // على الجهاز من غير حساب: مستأجر محلي ثابت للجهاز ده
    var local = root.localStorage.getItem(OWNER_KEY);
    if (local) return local;
    var id = "device-" + Math.random().toString(36).slice(2, 10);
    try { root.localStorage.setItem(OWNER_KEY, id); } catch (e) {}
    return id;
  }

  /* ---------- الأدوار ----------
     owner     : صاحب الحساب — كل حاجة
     franchise : فرع موافق عليه — يستخدم ويشوف بياناته ويصدّرها
     viewer    : يشوف ويستخدم من غير ما يغيّر حاجة
     none      : مقفول
     الدور بيتقرا من الجلسة (لما Supabase يشتغل) أو من مخزن الأدوار المحلي،
     والافتراضي على الجهاز من غير حساب = owner. */
  var ROLES_KEY = "core.tenant.roles";
  var ROLE_NAMES = { owner: "مالك", franchise: "فرنشايز", viewer: "مشاهد", none: "مقفول" };

  function roles() {
    try { return JSON.parse(root.localStorage.getItem(ROLES_KEY) || "{}") || {}; } catch (e) { return {}; }
  }
  function saveRoles(map) {
    try { root.localStorage.setItem(ROLES_KEY, JSON.stringify(map || {})); return true; } catch (e) { return false; }
  }

  function role() {
    var s = session();
    if (s && s.role && ROLE_NAMES[s.role]) return s.role;
    var me = roles()[current()];
    if (me && me.role && ROLE_NAMES[me.role]) return me.role;
    return "owner";
  }

  function setRole(id, roleName, extra) {
    if (!id) return false;
    if (!ROLE_NAMES[roleName]) return false;
    var map = roles();
    map[id] = { role: roleName, at: new Date().toISOString(), name: (extra && extra.name) || (map[id] && map[id].name) || "" };
    return saveRoles(map);
  }

  function members() {
    var map = roles();
    var out = Object.keys(map).map(function (id) {
      return { id: id, role: map[id].role, name: map[id].name || "", at: map[id].at || "" };
    });
    out.unshift({ id: current(), role: role(), name: "الجهاز ده", at: "" });
    return out;
  }

  /* لما Supabase يترّكب: بنجيب الدور من tenant_members بدل التخزين المحلي.
     RLS نفسه متعرّف في shared/schema.sql، فمفيش حاجة تتغير هنا. */
  function refreshRole() {
    var cfg = null;
    try { cfg = root.CoreAuth && root.CoreAuth.config ? root.CoreAuth.config() : null; } catch (e) { cfg = null; }
    if (!cfg || !cfg.url || !cfg.key) return Promise.resolve(role());
    var s = session();
    var uid = s && (s.uid || s.user_id);
    var token = s && s.token;
    if (!uid || !token) return Promise.resolve(role());
    var url = cfg.url.replace(/\/+$/, "") + "/rest/v1/tenant_members?select=role,approved&user_id=eq." + encodeURIComponent(uid);
    return fetch(url, { headers: { apikey: cfg.key, Authorization: "Bearer " + token }, cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (rows) {
        var row = (rows || [])[0];
        var before = role();
        if (row && row.approved) { setRole(uid, row.role === "owner" ? "owner" : "franchise"); }
        if (role() !== before && root.document && root.document.dispatchEvent) {
          root.document.dispatchEvent(new root.CustomEvent("core:role", { detail: { role: role() } }));
        }
        return role();
      })
      .catch(function () { return role(); });
  }

  function key(name) { return "t:" + current() + ":" + String(name || ""); }

  function get(name, fallback) {
    try {
      var raw = root.localStorage.getItem(key(name));
      return raw == null ? (fallback === undefined ? null : fallback) : JSON.parse(raw);
    } catch (e) { return fallback === undefined ? null : fallback; }
  }

  function set(name, value) {
    try { root.localStorage.setItem(key(name), JSON.stringify(value)); } catch (e) { return false; }
    /* نفس القيمة بتمشي على الـAPI في جدول tool_state، فالأداة الجديدة بتاخد المزامنة أوتوماتيك */
    try { if (root.YC && root.YC.data && root.YC.data.kvSet) root.YC.data.kvSet(name, value); } catch (e) {}
    return true;
  }

  function remove(name) {
    try { root.localStorage.removeItem(key(name)); } catch (e) { return false; }
    try { if (root.YC && root.YC.data && root.YC.data.kvDel) root.YC.data.kvDel(name); } catch (e) {}
    return true;
  }

  var PERMS = {
    owner: ["use", "own-data", "export-own", "manage-tools", "manage-roles", "delete-data"],
    franchise: ["use", "own-data", "export-own"],
    viewer: ["use", "own-data"],
    none: []
  };

  function can(action) {
    var list = PERMS[role()] || [];
    return list.indexOf(action) > -1;
  }

  root.CoreTenant = {
    version: "1.1.0",
    current: current,
    role: role,
    roleName: function (r) { return ROLE_NAMES[r || role()] || "—"; },
    roles: ROLE_NAMES,
    setRole: setRole,
    members: members,
    refreshRole: refreshRole,
    can: can,
    key: key,
    get: get,
    set: set,
    remove: remove,
    syncNow: function () {
      try {
        if (root.YC && root.YC.data && root.YC.data.pullAll) return root.YC.data.pullAll(true);
      } catch (e) {}
      return Promise.resolve({ ok: false });
    },
    can: can
  };
})(typeof window !== "undefined" ? window : globalThis);
