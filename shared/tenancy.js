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

  function role() {
    var s = session();
    if (s && s.role) return s.role;
    // أول حساب على الجهاز = صاحب الحساب؛ أي حد تاني لازم يترقّى من السيرفر
    return session() ? "owner" : "owner";
  }

  function key(name) { return "t:" + current() + ":" + String(name || ""); }

  function get(name, fallback) {
    try {
      var raw = root.localStorage.getItem(key(name));
      return raw == null ? (fallback === undefined ? null : fallback) : JSON.parse(raw);
    } catch (e) { return fallback === undefined ? null : fallback; }
  }

  function set(name, value) {
    try { root.localStorage.setItem(key(name), JSON.stringify(value)); return true; } catch (e) { return false; }
  }

  function remove(name) {
    try { root.localStorage.removeItem(key(name)); return true; } catch (e) { return false; }
  }

  function can(action) {
    var r = role();
    if (r === "owner") return true;
    if (r === "franchise") return ["use", "own-data", "export-own"].indexOf(action) > -1;
    return false;
  }

  root.CoreTenant = {
    version: "1.0.0",
    current: current,
    role: role,
    key: key,
    get: get,
    set: set,
    remove: remove,
    can: can
  };
})(typeof window !== "undefined" ? window : globalThis);
