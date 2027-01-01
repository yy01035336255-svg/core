/* ============================================================
   طبقة الـAPI — مكان واحد بس بيعرف عناوين السيرفر
   ------------------------------------------------------------
   كل نداء من الواجهة بيعدّي من هنا. لو مسار اتغير، التعديل هنا بس.
   • مفيش أي مفتاح في الملف ده. التوكن بييجي من جلسة المستخدم
     (CoreAuth.session) وبيتبعت في الهيدر زي باقي أدوات اللوحة.
   • الشكل المتوقع من السيرفر (worker route /automation):
       POST /automation  {action, ...}
         list                      -> {ok, workflows:[{id,name,nodes,edges,updated_at}]}
         get    {id}               -> {ok, workflow}
         save   {workflow}         -> {ok, workflow}
         delete {id}               -> {ok, deleted}
         run    {id} | {workflow}  -> {ok, run:{id,status,started_at,finished_at,nodes:{nodeId:{status,output,error,ms}}}}
         runs   {id, limit}        -> {ok, runs:[run...]}
         schedule {id, enabled, every, at_time, weekday} -> {ok, schedule}
         types                     -> {ok, types:[...]}
   ============================================================ */
(function (root) {
  "use strict";

  var HOST = "https://core.yy01035336255.workers.dev";
  var ROUTE = "/automation";

  function session() {
    try {
      var s = (root.CoreAuth && root.CoreAuth.session && root.CoreAuth.session()) || null;
      if (s && s.token) return s;
      s = JSON.parse(root.localStorage.getItem("core.auth.session") || "null");
      return s && s.token ? s : null;
    } catch (e) { return null; }
  }
  function token() { var s = session(); return (s && s.token) || ""; }
  function signedIn() { return !!token(); }
  function email() { var s = session(); return (s && s.email) || ""; }

  function ApiError(code, message, extra) {
    var error = new Error(message || code);
    error.code = code;
    if (extra) error.extra = extra;
    return error;
  }

  async function call(action, payload, options) {
    if (!signedIn()) {
      /* الجلسة بتخلص بعد ساعة؛ بنحاول نرجّعها من فايربيس قبل ما نرفض */
      try { if (root.CoreAuth && root.CoreAuth.restore) await root.CoreAuth.restore(); } catch (e) {}
    }
    if (!signedIn()) throw ApiError("sign_in_required", "محتاج تسجيل دخول عشان السيرفر ينفّذ.");
    var init = {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token() },
      body: JSON.stringify(Object.assign({ action: action }, payload || {}))
    };
    var timer = null;
    var ctrl = (typeof AbortController === "function") ? new AbortController() : null;
    if (ctrl) {
      init.signal = ctrl.signal;
      timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, options && options.timeoutMs ? options.timeoutMs : 25000);
    }
    var res;
    try {
      res = await fetch(HOST + ROUTE, init);
    } catch (e) {
      if (e && e.name === "AbortError") throw ApiError("timeout", "السيرفر اتأخر في الرد. جرب تاني.");
      throw ApiError("network", "مش قادر أوصل للسيرفر. اتأكد من النت وجرب تاني.");
    } finally {
      if (timer) clearTimeout(timer);
    }
    var body = null;
    try { body = await res.json(); } catch (e) { body = null; }

    if (res.status === 404) {
      /* 404 على المسار نفسه = المحرك مش منشور.
         404 على ووركفلو أو حاجة جوه المسار = not_found برسالة السيرفر زي ما هي. */
      var code = body && (body.error || body.code) ? String(body.error || body.code) : "";
      var routeMissing = !body || body.route != null || Array.isArray(body.routes) || /route/i.test(code);
      if (routeMissing) throw ApiError("engine_missing", "مسار الأتمتة لسه مش منشور على السيرفر.");
      throw ApiError("not_found", (body && (body.message || body.error)) || "الحاجة المطلوبة مش موجودة.");
    }
    if (res.status === 401) throw ApiError("sign_in_required", "الجلسة انتهت. سجّل دخولك من جديد.");
    if (res.status === 429) throw ApiError("rate_limited", "طلبات كتير في وقت قصير. استنى دقيقة.");
    if (!res.ok) throw ApiError("http_" + res.status, (body && (body.error || body.message)) || ("السيرفر رد بـ" + res.status));
    if (!body || body.ok === false) {
      throw ApiError((body && body.error) || "bad_response", (body && (body.message || body.error)) || "رد السيرفر مش مفهوم.");
    }
    return body;
  }

  /* كتالوج احتياطي — الكتالوج الحقيقي من automation/nodes/index.js.
     ده بيشتغل بس لو الملف ما اتحمّلش، عشان الصفحة تفضل مفتوحة. */
  var TYPES = [
    { id: "trigger", name: "المُشغِّل", icon: "⚡", color: "#111111", description: "يبدأ المسار: يدوي أو بجدولة.", inputs: 0, outputs: [{ id: "main", label: "بداية" }], fields: [] },
    { id: "http", name: "طلب HTTP", icon: "🌐", color: "#3b82f6", description: "يطلب رابط ويرجّع الرد.", inputs: 1, outputs: [{ id: "main", label: "الرد" }], fields: [] },
    { id: "condition", name: "شرط (If)", icon: "🔀", color: "#8b5cf6", description: "يقارن ويقسّم لفرعين.", inputs: 1, outputs: [{ id: "true", label: "صح", color: "var(--accent, #111)" }, { id: "false", label: "خطأ", color: "#ef4444" }], fields: [] },
    { id: "code", name: "كود JS", icon: "🧩", color: "#0ea5e9", description: "كود قصير في بيئة معزولة.", inputs: 1, outputs: [{ id: "main", label: "الناتج" }], fields: [] },
    { id: "transform", name: "تحويل", icon: "🔄", color: "var(--accent, #111)", description: "يختار حقول ويحوّل.", inputs: 1, outputs: [{ id: "main", label: "الناتج" }], fields: [] },
    { id: "ai", name: "وكيل ذكاء اصطناعي", icon: "🤖", color: "#a855f7", description: "يبعت للموديل ويرجّع الرد.", inputs: 1, outputs: [{ id: "main", label: "الرد" }], fields: [], requiresKey: true }
  ];

  async function types() {
    try {
      var body = await call("types");
      if (body && Array.isArray(body.types) && body.types.length) return body.types;
    } catch (e) {
      if (e.code === "sign_in_required" || e.code === "network") throw e;
      /* المحرك لسه مش منشور: نكمل بالكتالوج المحلي */
    }
    return TYPES;
  }

  root.AutomationAPI = {
    host: HOST,
    route: ROUTE,
    types: types,
    typesFallback: TYPES,
    token: token,
    email: email,
    signedIn: signedIn,
    call: call,
    list: function () { return call("list"); },
    get: function (id) { return call("get", { id: id }); },
    save: function (workflow) { return call("save", { workflow: workflow }); },
    remove: function (id) { return call("delete", { id: id }); },
    run: function (workflow, id) { return call("run", id ? { id: id } : { workflow: workflow }); },
    runs: function (id, limit) { return call("runs", { id: id, limit: limit || 20 }); },
    schedule: function (id, options) { return call("schedule", Object.assign({ id: id }, options || {})); }
  };
})(typeof window !== "undefined" ? window : globalThis);
