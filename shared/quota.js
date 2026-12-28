/* ============================================================
   تنبيهات الحصة — مستر يوسف
   ------------------------------------------------------------
   بيتابع استهلاك أي مزوّد (مش مزوّدين محددة) وبينبّه عند ٥٠٪ و٢٠٪ و٥٪ و٢٪
   من الحصة. لو المزوّد بيرجّع حصته في هيدر، بناخدها منه. لو مش بيرجّع،
   بنعدّ الاستخدام محليًا وبنقول صريح إنه «تقدير».
   ============================================================ */
(function (root) {
  "use strict";
  var KEY = "core.quota.v1";
  var THRESHOLDS = [50, 20, 5, 2];

  function today() { return new Date().toISOString().slice(0, 10); }

  function read() {
    try {
      var data = JSON.parse(root.localStorage.getItem(KEY) || "null") || {};
      if (data.day !== today()) return { day: today(), providers: {}, fired: {} };
      data.providers = data.providers || {};
      data.fired = data.fired || {};
      return data;
    } catch (e) { return { day: today(), providers: {}, fired: {} }; }
  }
  function write(data) {
    try { root.localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) {}
  }

  var defs = {};
  var listeners = [];

  function register(id, def) {
    defs[id] = { label: (def && def.label) || id, limit: Number(def && def.limit) || 0, unit: (def && def.unit) || "طلب" };
    return defs[id];
  }

  function use(id, n) {
    var data = read();
    var row = data.providers[id] || { used: 0 };
    row.used += Number(n) || 1;
    data.providers[id] = row;
    write(data);
    return state(id);
  }

  function state(id) {
    var data = read();
    var def = defs[id] || { label: id, limit: 0 };
    var used = (data.providers[id] || {}).used || 0;
    var limit = def.limit || 0;
    var left = limit ? Math.max(0, limit - used) : null;
    var pct = limit ? Math.round((left / limit) * 100) : null;
    return { id: id, label: def.label || id, used: used, limit: limit, left: left, pct: pct, unit: def.unit || "طلب", estimate: true, exact: false };
  }

  function fromHeaders(id, headers) {
    if (!headers || !headers.get) return null;
    var left = headers.get("x-ratelimit-remaining") || headers.get("x-ratelimit-remaining-requests");
    var limit = headers.get("x-ratelimit-limit") || headers.get("x-ratelimit-limit-requests");
    if (left == null || limit == null) return null;
    var data = read();
    data.providers[id] = { used: Math.max(0, Number(limit) - Number(left)) };
    write(data);
    var s = state(id);
    s.estimate = false;
    s.exact = true;
    return s;
  }

  function check(id) {
    var s = state(id);
    if (s.pct == null) return null;
    var data = read();
    for (var i = 0; i < THRESHOLDS.length; i += 1) {
      var t = THRESHOLDS[i];
      if (s.pct <= t && !(data.fired[id] && data.fired[id][t])) {
        data.fired[id] = data.fired[id] || {};
        data.fired[id][t] = new Date().toISOString();
        write(data);
        var alert = { id: id, label: s.label, pct: s.pct, threshold: t, estimate: s.estimate, actions: ["topup", "stop", "switch"] };
        listeners.forEach(function (fn) { try { fn(alert); } catch (e) {} });
        return alert;
      }
    }
    return null;
  }

  function onAlert(fn) { if (typeof fn === "function") listeners.push(fn); }

  function reset(id) {
    var data = read();
    if (id) delete data.providers[id]; else data.providers = {};
    write(data);
    return true;
  }

  /* ميزانية الاستخدام الشهرية — كانت الصفحة بتنادي CoreUsage.setBudget
     وهو مش موجود، فالكود كان بيموت ويرجع لـlocalStorage لوحده. */
  function setBudget(n) {
    var v = Number(n) || 0;
    try { root.localStorage.setItem("core.usage.budget", String(v)); } catch (e) {}
    try {
      if (root.YC && root.YC.data && root.YC.data.kvSet) root.YC.data.kvSet("core.usage.budget", v, "g");
    } catch (e) {}
    return v;
  }
  function getBudget() {
    try { return Number(root.localStorage.getItem("core.usage.budget")) || 800000; } catch (e) { return 800000; }
  }
  root.CoreUsage = { version: "1.0.0", setBudget: setBudget, getBudget: getBudget };

  root.CoreQuota = {
    version: "1.0.0",
    thresholds: THRESHOLDS,
    register: register,
    use: use,
    state: state,
    check: check,
    onAlert: onAlert,
    fromHeaders: fromHeaders,
    reset: reset
  };
})(typeof window !== "undefined" ? window : globalThis);
