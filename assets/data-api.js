/* ============================================================
   مزامنة البيانات مع الـAPI — YC.data
   ------------------------------------------------------------
   الشاشات بتقرا وتكتب محليًا زي ما هي، والطبقة دي بتمشي تحت الكاش:
     • pull  : تقرا من /rest/v1/<collection> وتحدّث الكاش المحلي.
     • push  : أي كتابة محلية تتكتب على الـAPI كمان (POST/PATCH).
     • الحذف ناعم: الصفوف اللي بتتشال من القايمة بتتعلّم deleted.
   مفيش أي شاشة محتاجة تتعدّل: CoreData و CoreTenant بينادوا هنا
   لو الطبقة دي متحمّلة، ولو مش متحمّلة بيفضلوا شغالين محليًا زي الأول.

   الجداول في MAP. حالة الأدوات (CoreTenant) بتتخزن في tool_state.
   والأقسام اللي بتكتب localStorage بمفاتيحها الخاصة مسجّلة في KV،
   وأي مفتاح فيها بيتزامن لوحده من غير ما تتلمس شاشته.
   المفاتيح السرية (توكنات/كلمات سر/مفاتيح API) مستثناة نهائيًا.
   ============================================================ */
(function (root) {
  "use strict";

  var YC = root.YC = root.YC || {};
  if (YC.data && YC.data.version) return;

  var MAP = {
    "stock.items.v1": "items",
    "customers.v1": "customers",
    "invoices.v1": "invoices",
    "expenses.v1": "expenses",
    "debts.v1": "debts",
    "ops.appts": "appointments",
    "auto.repeat": "repeats",
    "auto.rules": "rules"
  };

  /* مفاتيح الأقسام اللي بتكتب localStorage مباشرة — كل مفتاح صف لوحده */
  var KV = [
    "academy.progress.v1",
    "automation.v2.workflow",
    "automation.v2.runs",
    "automation.v2.selected",
    "core.storehouse.v1",
    "shop_inv_no",
    "core.export.items.v1",
    "mry.editor.v1",
    "studio.projects.v1",
    "studio.last",
    "core.project.v1",
    "agent.paid",
    "agent.models.v1",
    "agent.rules.v1",
    "core.usage.v1",
    "core.usage.budget",
    "core.usage.provcaps.v1",
    "agent.log.v1",
    "syscheck.brand.v1",
    "syscheck.leads.v1",
    "syscheck.report.v1",
    "agent.settings.v1",
    "agent.perms.v1",
    "agent.unlocked",
    "path.project.v1",
    "ph.agentbar.view",
    "sa.pub",
    "sa.chat",
    "sa.hist",
    /* أقسام كانت بتتحفظ على الجهاز بس — بيانات حقيقية لازم توصل السيرفر */
    "stock.suppliers",
    "stock.cost",
    "stock.discount",
    "pharmacy.v2",
    "hub.pins.v1",
    "hub.theme.v1",
    "files.last",
    "files.merge",
    "files.table",
    "content.pipe",
    "academyAdmin.draft.v1",
    "agent.orch.v1",
    "agent.orch.history.v1",
    "almostashar.push.on"
  ];

  /* مفاتيح بمقدمة متغيّرة: content.last.<معرّف المشروع> */
  var KV_PREFIX = ["content.last."];

  /* ممنوع تتزامن أبدًا: توكنات وكلمات سر ومفاتيح API وجلسات */
  var KV_BLOCK = /(token|pass|secret|session|core\.keys|gh\.)/i;

  var TOOL_STATE = "tool_state";
  var STATE_KEY = "core.api.state.v1";
  var QUEUE_KEY = "core.api.queue.v1";
  var PULLED_KEY = "core.api.pulled.v1";
  var TTL_MS = 60000;
  /* مفتاحين للسحب التدريجي: آخر وقت سحب، والمفاتيح اللي عرفنا إن ليها صف على السيرفر.
     من غيرهم كل صفحة كانت بتسحب كل صفوف tool_state في كل تحميل. */
  var KV_SINCE = "core.api.kvsince.";
  var KV_SEEN = "core.api.kvseen.";
  var lastError = "";
  var changed = false;
  var changedKeys = false;
  var readyPromise = null;
  var syncing = false;

  function ls() { try { return root.localStorage; } catch (e) { return null; } }
  function ss() { try { return root.sessionStorage; } catch (e) { return null; } }
  function readJson(store, k, fb) {
    try { var r = store && store.getItem(k); return r == null ? fb : JSON.parse(r); } catch (e) { return fb; }
  }
  function writeJson(store, k, v) {
    try { if (!store) return false; store.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; }
  }
  function readAny(k) {
    try {
      var r = ls() && ls().getItem(k);
      if (r == null) return null;
      try { return JSON.parse(r); } catch (e) { return r; }
    } catch (e) { return null; }
  }
  /* تحديد المستأجر — ترتيب واحد لكل الصفحات (نفس ترتيب shared/tenancy.js):
     uid الحساب → معرّف الجهاز → معرّف جهاز جديد ثابت.
     ممنوع "owner" وممنوع أي اسم تاني، عشان الصفحة اللي مفيهاش CoreTenant
     ماتكتبش تحت مستأجر مختلف عن اللوحة. */
  var DEVICE_KEY = "core.tenant.owner";
  function tenant() {
    try {
      if (root.CoreTenant && root.CoreTenant.current) {
        var ct = root.CoreTenant.current();
        if (ct) return String(ct);
      }
    } catch (e) {}
    try {
      var s = null;
      try { s = JSON.parse(root.localStorage.getItem("core.auth.session") || "null"); } catch (e) { s = null; }
      if (s) {
        var id = s.tenant || s.uid || s.email;
        if (id) return String(id);
      }
      var dev = root.localStorage.getItem(DEVICE_KEY);
      if (dev) return String(dev);
      var made = "device-" + Math.random().toString(36).slice(2, 10);
      root.localStorage.setItem(DEVICE_KEY, made);
      return made;
    } catch (e) { return "device-unknown"; }
  }
  /* ---------- حالة المزامنة الحقيقية: مفيش «متزامن» من غير رد من السيرفر ---------- */
  var errors = {};      /* مفتاح العملية → رسالة آخر فشل */
  var needAuth = false; /* السيرفر رفض: 401/403 أو جلسة خلصت */
  var seq = {};         /* رقم آخر كتابة لكل مفتاح */
  var inflight = 0;
  var TIMEOUT_MS = 15000;

  function isAuthError(e) {
    var s = String((e && e.code) || "") + " " + String((e && e.status) || "") + " " + String((e && e.message) || e);
    return /permission|unauthenticated|unauthorized|sign_in_required|token-expired|\b40[13]\b/i.test(s);
  }
  function rest(path, opts) {
    if (!root.YC || typeof root.YC.rest !== "function") return Promise.reject(new Error("طبقة الـAPI مش متحمّلة"));
    return new Promise(function (resolve, reject) {
      /* Firestore من غير نت مابيرجّعش رد خالص، فلازم مهلة */
      var timer = setTimeout(function () { reject(new Error("السيرفر ما ردّش")); }, TIMEOUT_MS);
      root.YC.rest(path, opts).then(function (out) {
        clearTimeout(timer); needAuth = false; resolve(out);
      }, function (e) { clearTimeout(timer); reject(e); });
    });
  }
  function failed(op, e) {
    lastError = String((e && e.message) || e);
    errors[op] = lastError;
    if (isAuthError(e)) needAuth = true;
    report();
  }
  function succeeded(op) {
    delete errors[op];
    var left = Object.keys(errors);
    lastError = left.length ? errors[left[0]] : "";
    report();
  }
  function syncState() {
    if (needAuth) return "auth";
    if (Object.keys(errors).length) return "failed";
    if (inflight || queue().length) return "pending";
    return "synced";
  }
  function result(extra) {
    var s = syncState();
    var out = { ok: s === "synced", sync: s, needsLogin: s === "auth", error: "" };
    if (s === "auth") out.error = "السيرفر رفض الطلب، سجّل الدخول تاني";
    else if (s === "failed") out.error = lastError;
    else if (s === "pending") out.error = "لسه فيه تغييرات ما وصلتش السيرفر";
    Object.keys(extra || {}).forEach(function (k) { out[k] = extra[k]; });
    return out;
  }
  function askLogin() {
    try { if (root.YC.signOut) root.YC.signOut().catch(function () {}); } catch (e) {}
    var A = root.CoreAuth;
    if (A && A.wall) { A.signOut(); A.wall({}); return; }
    try { ls().removeItem("core.auth.session"); } catch (e) {}
    root.location.href = HOME;
  }
  function report() {
    var doc = root.document;
    if (!doc || !doc.body) return;
    var s = syncState();
    try { doc.dispatchEvent(new root.CustomEvent("core:sync", { detail: { state: s } })); } catch (e) {}
    /* الأكاديمية صفحة للطلبة: مانطلبش منهم دخول صاحب المنصة */
    if (/\/academy\//.test(String(root.location && root.location.pathname))) return;
    var box = doc.getElementById("core-sync-fail");
    if (s !== "auth" && s !== "failed") { if (box) box.remove(); return; }
    if (box && box.getAttribute("data-state") === s) return;
    if (box) box.remove();
    box = doc.createElement("div");
    box.id = "core-sync-fail";
    box.setAttribute("role", "alert");
    box.setAttribute("data-state", s);
    box.setAttribute("dir", "rtl");
    box.style.cssText = "position:fixed;top:10px;left:10px;right:10px;z-index:9998;max-width:520px;margin:auto;" +
      "background:#fff7ed;border:2px solid #dc2626;border-radius:14px;padding:10px 14px;text-align:right;" +
      "color:#991b1b;font-weight:700;font-size:14px;line-height:1.7";
    var t = doc.createElement("div");
    t.textContent = s === "auth"
      ? "المزامنة فشلت: السيرفر رفض الطلب ومحتاج تسجّل دخول تاني. آخر تغييرات محفوظة على الجهاز ده بس."
      : (lastError === "too_large"
        ? "البيانات كبيرة أوي عشان تتزامن (أكبر من ٣٠٠ كيلو للصف الواحد). محفوظة على الجهاز ده بس — قسّمها أو شيل القديم."
        : "المزامنة فشلت: التغييرات ما وصلتش السيرفر، ومحفوظة على الجهاز ده بس.");
    var b = doc.createElement("button");
    b.type = "button";
    b.textContent = s === "auth" ? "سجّل الدخول" : "حاول تاني";
    b.style.cssText = "margin-top:6px;border:0;border-radius:10px;padding:8px 14px;font:inherit;background:#111;color:#fff;cursor:pointer";
    b.addEventListener("click", function () { if (s === "auth") askLogin(); else refresh(); });
    box.appendChild(t); box.appendChild(b);
    doc.body.appendChild(box);
  }
  var HOME = (function () {
    try { return String(root.document.currentScript.src).replace(/assets\/data-api\.js.*$/, ""); } catch (e) { return "../"; }
  })();
  function state() { return readJson(ls(), STATE_KEY, {}) || {}; }
  function saveState(col, st) { var s = state(); s[col] = st; writeJson(ls(), STATE_KEY, s); }

  /* ---------- بصمة الصف: بنقارن بيها عشان مانكتبش اللي متغيّرش ---------- */
  function clean(row) {
    var o = {};
    if (!row || typeof row !== "object") return o;
    Object.keys(row).forEach(function (k) {
      if (k === "tenant" || k === "deleted" || k === "deleted_at" || k === "updated_at") return;
      if (row[k] === undefined) return;
      o[k] = row[k];
    });
    return o;
  }
  function hash(row) {
    var s = "";
    try { s = JSON.stringify(clean(row)); } catch (e) { s = ""; }
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; }
    return h.toString(36);
  }

  /* ---------- معرّفات الصفوف ---------- */
  function newId() { return "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function ensureIds(list) {
    if (!Array.isArray(list)) return false;
    var made = false;
    for (var i = 0; i < list.length; i++) {
      var row = list[i];
      if (!row || typeof row !== "object") continue;
      if (!row.id) { row.id = newId(); made = true; }
    }
    return made;
  }

  /* ---------- الطابور: كتابة حصلت والنت مقطوع ---------- */
  function queue() { var q = readJson(ls(), QUEUE_KEY, []); return Array.isArray(q) ? q : []; }
  function enqueue(key) { var q = queue(); if (q.indexOf(key) < 0) { q.push(key); writeJson(ls(), QUEUE_KEY, q); } }
  function dequeue(key) { writeJson(ls(), QUEUE_KEY, queue().filter(function (k) { return k !== key; })); }
  function queued(key) { return queue().indexOf(key) > -1; }

  function notify(key, source) {
    try {
      if (root.document && root.document.dispatchEvent && root.CustomEvent) {
        root.document.dispatchEvent(new root.CustomEvent("core:data", { detail: { key: key, source: source || "api" } }));
      }
    } catch (e) {}
  }

  /* ---------- المحذوف يفضل محذوف ----------
     قبل أي رفع بنسأل السيرفر: الصف ده اتمسح؟ لو أيوه، ونسخة الجهاز قديمة، مابنرفعهاش وبنشيلها محليًا.
     الاستثناء: صف الجهاز ده نفسه مسحه وبعدين رجّعه (زرار «تراجع»): دي كتابة جديدة بعد الحذف. */
  function deadAmong(col, ids) {
    if (!ids.length) return Promise.resolve({});
    var reads = ids.length > 10
      ? [rest("/rest/v1/" + col + "?select=*")]
      : ids.map(function (id) { return rest("/rest/v1/" + col + "?id=eq." + encodeURIComponent(id)); });
    return Promise.all(reads).then(function (sets) {
      var dead = {};
      sets.forEach(function (rows) { (rows || []).forEach(function (r) { if (r && r.deleted) dead[String(r.id)] = 1; }); });
      return dead;
    });
  }
  function dropLocal(key, dead) {
    var local = readJson(ls(), key, []);
    if (!Array.isArray(local)) return [];
    var kept = local.filter(function (r) { return !(r && r.id && dead[String(r.id)]); });
    if (kept.length !== local.length) {
      writeJson(ls(), key, kept);
      changed = true;
      notify(key, "api");
    }
    return kept;
  }

  /* ---------- كتابة قايمة صفوف على الـAPI ---------- */
  function push(key, list) {
    var col = MAP[key];
    if (!col) return Promise.resolve({ skipped: true });
    var rows = Array.isArray(list) ? list : [];
    ensureIds(rows);
    var st = state()[col] || { ids: [], hashes: {} };
    st.hashes = st.hashes || {};
    var t = tenant();
    var now = new Date().toISOString();
    var ids = [];
    var fresh = [];
    rows.forEach(function (row) {
      if (!row || typeof row !== "object" || !row.id) return;
      var id = String(row.id);
      ids.push(id);
      var h = hash(row);
      if (st.hashes[id] === h) return;
      var body = clean(row);
      body.id = id;
      body.tenant = t;
      body.deleted = false;
      body.updated_at = now;
      fresh.push({ body: body, id: id, h: h });
    });
    var gone = (st.ids || []).filter(function (id) { return ids.indexOf(id) < 0; });

    /* بنسجّل في الطابور قبل الإرسال: لو الصفحة اتقفلت أو اترفض، التغيير مايضيعش */
    var mine = seq[key] = (seq[key] || 0) + 1;
    if (fresh.length || gone.length) enqueue(key);
    inflight += 1;

    var removed = st.removed || {};
    var stale = {};
    var work = deadAmong(col, fresh.filter(function (x) { return !removed[x.id]; }).map(function (x) { return x.id; }))
      .then(function (dead) {
        stale = dead;
        fresh = fresh.filter(function (x) { return !stale[x.id]; });
        if (Object.keys(stale).length) dropLocal(key, stale);
        if (!fresh.length) return null;
        return rest("/rest/v1/" + col, { method: "POST", body: fresh.map(function (x) { return x.body; }) });
      });
    gone.forEach(function (id) {
      work = work.then(function () {
        return rest("/rest/v1/" + col + "?id=eq." + encodeURIComponent(id), {
          method: "PATCH",
          body: { deleted: true, deleted_at: now, updated_at: now }
        });
      });
    });

    return work.then(function () {
      fresh.forEach(function (x) { st.hashes[x.id] = x.h; });
      st.ids = ids.filter(function (id) { return !stale[id]; });
      gone.forEach(function (id) { removed[id] = 1; delete st.hashes[id]; });
      fresh.forEach(function (x) { delete removed[x.id]; });
      Object.keys(removed).slice(0, -500).forEach(function (id) { delete removed[id]; });
      st.removed = removed;
      st.at = now;
      st.seeded = true;
      saveState(col, st);
      inflight -= 1;
      if (seq[key] === mine) dequeue(key);
      succeeded(key);
      return { ok: true, pushed: fresh.length, removed: gone.length };
    }).catch(function (e) {
      inflight -= 1;
      enqueue(key);
      failed(key, e);
      return { ok: false, error: lastError };
    });
  }

  /* ---------- قراءة من الـAPI ---------- */
  function pull(key) {
    var col = MAP[key];
    if (!col) return Promise.resolve(null);
    if (queued(key)) return Promise.resolve(null);
    return rest("/rest/v1/" + col + "?select=*").then(function (rows) {
      var live = (rows || []).filter(function (r) { return r && !r.deleted; });
      var local = readJson(ls(), key, []);
      succeeded("pull:" + key);
      var dead = {};
      (rows || []).forEach(function (r) { if (r && r.deleted) dead[String(r.id)] = 1; });
      var removed = (state()[col] || {}).removed || {};
      if (!live.length) {
        /* كل اللي على السيرفر ممسوح؟ النسخة القديمة على الجهاز تتشال، ماتترفعش */
        if (Array.isArray(local) && local.some(function (r) { return r && r.id && dead[String(r.id)]; })) {
          local = dropLocal(key, dead);
          var old = state()[col] || { ids: [], hashes: {} };
          old.ids = (old.ids || []).filter(function (id) { return !dead[id]; });
          saveState(col, old);
        }
        /* السيرفر فاضي والجهاز فيه بيانات: بنرفع اللي على الجهاز مرة واحدة */
        if (Array.isArray(local) && local.length) return push(key, local).then(function () { return local; });
        return [];
      }
      var rowsOut = live.map(clean);
      var before = "";
      try { before = JSON.stringify(local || []); } catch (e) { before = ""; }
      writeJson(ls(), key, rowsOut);
      var st = { ids: [], at: new Date().toISOString(), seeded: true, hashes: {}, removed: removed };
      rowsOut.forEach(function (r) { if (r && r.id) { st.ids.push(String(r.id)); st.hashes[r.id] = hash(r); } });
      saveState(col, st);
      if (before !== JSON.stringify(rowsOut)) { changed = true; notify(key, "api"); }
      succeeded("pull:" + key);
      return rowsOut;
    }).catch(function (e) {
      failed("pull:" + key, e);
      return null;
    });
  }

  /* ---------- حالة الأدوات: صف لكل مفتاح ---------- */
  function kvRowId(name, scope) {
    /* المفتاح العام خاص بالمستأجر: g__<tenant>__<key>.
       قبل كده كان g__<key> — يعني كل الحسابات بتتشارك نفس الصف. */
    if (scope === "g") return "g__" + tenant() + "__" + String(name);
    return tenant() + "__" + String(name);
  }
  /* سقف الصف الواحد: مستند Firestore بيقف عند ١ ميجا، وأي قيمة أكبر
     كانت هتفشل بصمت. بنرفضها بصوت عالي (بانر) بدل ما نضحك على حد. */
  var MAX_VALUE = 300000;
  var skipped = [];
  function tooBig(v) {
    try { return JSON.stringify(v == null ? "" : v).length > MAX_VALUE; } catch (e) { return false; }
  }
  function kvSet(name, value, scope) {
    if (tooBig(value)) {
      var big = new Error("too_large");
      big.tooLarge = true;
      if (skipped.indexOf(String(name)) < 0) skipped.push(String(name));
      failed("kv:" + String(name), big);
      return Promise.resolve({ ok: false, error: "too_large" });
    }
    var now = new Date().toISOString();
    var rowKey = (scope === "g" ? "g:" : "") + String(name);
    var body = { id: kvRowId(name, scope), tenant: tenant(), key: rowKey, value: value, deleted: false, updated_at: now };
    writeJson(ls(), "core.api.kvstamp." + rowKey + (scope === "g" ? "@" + tenant() : ""), now);
    var op = "kv:" + rowKey;
    var mine = seq[op] = (seq[op] || 0) + 1;
    enqueue(op);
    inflight += 1;
    return rest("/rest/v1/" + TOOL_STATE, { method: "POST", body: [body] }).then(function () {
      inflight -= 1;
      if (seq[op] === mine) dequeue(op);
      succeeded(op);
      return { ok: true };
    }).catch(function (e) {
      inflight -= 1;
      enqueue(op);
      failed(op, e);
      return { ok: false, error: lastError };
    });
  }
  function kvDel(name, scope) {
    var now = new Date().toISOString();
    return rest("/rest/v1/" + TOOL_STATE + "?id=eq." + encodeURIComponent(kvRowId(name, scope)), {
      method: "PATCH",
      body: { deleted: true, deleted_at: now, updated_at: now }
    }).then(function (out) { succeeded("kvdel:" + name); return out; })
      .catch(function (e) { failed("kvdel:" + name, e); return null; });
  }
  /* بنقرا صفوف المستأجر بس، والجديد منها بس (updated_at >= آخر سحب ناقص دقيقة).
     أول مرة (مفيش آخر سحب أو مفيش لستة مفاتيح معروفة) بنقرا كل حاجة مرة واحدة. */
  function kvPull() {
    var me = tenant();
    var since = "";
    var known = null;
    try {
      since = String(ls().getItem(KV_SINCE + me) || "");
      var raw = ls().getItem(KV_SEEN + me);
      if (raw) known = JSON.parse(raw);
    } catch (e) { known = null; }
    var url = "/rest/v1/" + TOOL_STATE + "?select=id,tenant,key,value,deleted,updated_at&or=(tenant.eq." + encodeURIComponent(me) + ",key.like.g%3A*)";
    if (since && known && known.length) {
      /* ناقص ٥ دقايق: هامش لفروق الساعة بين الأجهزة عشان ما نضيّعش تحديث */
      var back = new Date(new Date(since).getTime() - 300000);
      if (!isNaN(back.getTime())) url += "&updated_at=gte." + encodeURIComponent(back.toISOString());
    }
    return rest(url).then(function (rows) {
      var t = tenant();
      var seen = {};
      var n = 0;
      var best = {};
      (rows || []).forEach(function (r) {
        if (!r || r.deleted || !r.key) return;
        /* المستأجر بيفلتر القراءة: حساب مايشوفش إعدادات حساب تاني.
           لكن المفتاح العام (g:) بيتقري من أي مستأجر — ده اللي بيوصل بين الصفحات. */
        var rowKey0 = String(r.key);
        var isGlobal0 = rowKey0.indexOf("g:") === 0;
        if (!isGlobal0 && String(r.tenant) !== t) return;
        var rowKey = rowKey0;
        var isGlobal = rowKey.indexOf("g:") === 0;
        var localKey = isGlobal ? rowKey.slice(2) : ("t:" + t + ":" + rowKey);
        if (isGlobal) seen[localKey] = 1;
        /* لو المفتاح ليه أكتر من صف ناخد الأحدث */
        var prev = best[localKey];
        if (prev && String(prev.updated_at || "") > String(r.updated_at || "")) return;
        best[localKey] = r;
      });
      Object.keys(best).forEach(function (localKey) {
        var r = best[localKey];
        var rowKey = String(r.key);
        var isG = rowKey.indexOf("g:") === 0;
        var stampKey = "core.api.kvstamp." + rowKey + (isG ? "@" + t : "");
        var stamp = readJson(ls(), stampKey, "");
        var have = false;
        try { have = ls().getItem(localKey) != null; } catch (e) { have = false; }
        if (have && stamp && String(stamp) >= String(r.updated_at || "")) return;
        syncing = true;
        try { writeJson(ls(), localKey, r.value); } finally { syncing = false; }
        writeJson(ls(), stampKey, r.updated_at || new Date().toISOString());
        n += 1;
      });
      if (n) changedKeys = true;
      /* نحفظ آخر وقت ومجموعة المفاتيح المعروفة عشان السحب الجاي يبقى تدريجي */
      try {
        var maxAt = since || "";
        (rows || []).forEach(function (r) {
          if (r && !r.deleted && r.key && String(r.updated_at || "") > maxAt) maxAt = String(r.updated_at || "");
        });
        if (maxAt) ls().setItem(KV_SINCE + t, maxAt);
        var merged = {};
        (known || []).forEach(function (k) { merged[k] = 1; });
        Object.keys(seen).forEach(function (k) { merged[k] = 1; });
        (rows || []).forEach(function (r) {
          if (!r || r.deleted || !r.key) return;
          var rk = String(r.key);
          merged[rk.indexOf("g:") === 0 ? rk.slice(2) : ("t:" + t + ":" + rk)] = 1;
        });
        ls().setItem(KV_SEEN + t, JSON.stringify(Object.keys(merged)));
      } catch (e) {}
      succeeded("pull:kv");
      return seen;
    }).catch(function (e) {
      failed("pull:kv", e);
      return null; /* مانعرفش اللي على السيرفر، فمانرفعش فوقه */
    });
  }

  /* ترحيل مرة واحدة: صفوف قديمة اتكتبت باسم مستأجر غلط ("owner" أو غيره)
     بتتنقل للمستأجر الصح بنفس القيمة، والصف القديم بيتعلّم deleted.
     لو النقل فشل، الصف القديم بيفضل زي ما هو (مفيش مسح قبل ما النقل ينجح). */
  var LEGACY_OWNER = "239d4a93-00e1-4363-b561-aac117eab53d";

  /* المفاتيح العامة القديمة (g__<key> بلا حساب) بتتنقل مرة واحدة لحسابها:
     لو الصف مكتوب باسم مستأجر معروف ننقله لنفس المستأجر، وإلا لصاحب المنصة. */
  function kvMigrateGlobalLegacy() {
    var me = tenant();
    if (!me || me === "owner" || /^device-/.test(me)) return Promise.resolve(0); /* لحساب مسجّل بس */
    return rest("/rest/v1/" + TOOL_STATE + "?select=*").then(function (rows) {
      var now = new Date().toISOString();
      var work = Promise.resolve();
      var moved = 0;
      (rows || []).forEach(function (r) {
        if (!r || r.deleted || !r.key) return;
        var id = String(r.id || "");
        if (id.indexOf("g__") !== 0) return;
        if (id.indexOf("__", 3) > -1) return; /* الشكل الجديد */
        var rowKey = String(r.key);
        if (rowKey.indexOf("g:") !== 0) return;
        var name = rowKey.slice(2);
        var owner = LEGACY_OWNER; /* قرار صاحب المنصة: الصفوف القديمة بتروح لحسابه بس */
        var wantId = "g__" + owner + "__" + name;
        if (rows.some(function (x) { return x && x.id === wantId && !x.deleted; })) return;
        var body = { id: wantId, tenant: owner, key: rowKey, value: r.value, deleted: false, updated_at: r.updated_at || now };
        work = work.then(function () { return rest("/rest/v1/" + TOOL_STATE, { method: "POST", body: [body] }); })
          .then(function () { return rest("/rest/v1/" + TOOL_STATE + "?id=eq." + encodeURIComponent(wantId)); })
          .then(function (copy) {
            if (!copy || !copy.length) throw new Error("النسخة الجديدة ما ظهرتش");
            return rest("/rest/v1/" + TOOL_STATE + "?id=eq." + encodeURIComponent(id), {
              method: "PATCH", body: { deleted: true, deleted_at: now, updated_at: now }
            });
          })
          .then(function () { moved += 1; })
          .catch(function () {});
      });
      return work.then(function () { return moved; });
    }).catch(function () { return 0; });
  }

  function kvMigrateLegacy() {
    var me = tenant();
    if (!me || me === "owner" || /^device-/.test(me)) return Promise.resolve(0); /* لحساب مسجّل بس */
    return rest("/rest/v1/" + TOOL_STATE + "?select=*").then(function (rows) {
      var t = tenant();
      var now = new Date().toISOString();
      var work = Promise.resolve();
      var moved = 0;
      (rows || []).forEach(function (r) {
        if (!r || r.deleted || !r.key) return;
        var rowKey = String(r.key);
        var isGlobal = rowKey.indexOf("g:") === 0;
        if (String(r.tenant) === t) return;
        /* المفاتيح العامة بتنقرا خلاص من أي مستأجر — بنصلّح بس صفوف المستأجر */
        if (isGlobal) return;
        var wantId = t + "__" + rowKey;
        if (rows.some(function (x) { return x && x.id === wantId && !x.deleted; })) return;
        var body = { id: wantId, tenant: t, key: rowKey, value: r.value, deleted: false, updated_at: r.updated_at || now };
        work = work.then(function () { return rest("/rest/v1/" + TOOL_STATE, { method: "POST", body: [body] }); })
          .then(function () {
            return rest("/rest/v1/" + TOOL_STATE + "?id=eq." + encodeURIComponent(r.id), {
              method: "PATCH", body: { deleted: true, deleted_at: now, updated_at: now }
            });
          })
          .then(function () { moved += 1; })
          .catch(function () {});
      });
      return work.then(function () { return moved; });
    }).catch(function () { return 0; });
  }

  /* ---------- رفع مفاتيح الأقسام اللي على الجهاز ولسه مش على السيرفر ---------- */
  function kvSeed(seen) {
    var todo = KV.filter(function (k) {
      if (!kvAllowed(k) || seen[k]) return false;
      try { return ls().getItem(k) != null; } catch (e) { return false; }
    });
    if (!todo.length) return Promise.resolve(0);
    return todo.reduce(function (p, k) {
      return p.then(function () { return kvSet(k, readAny(k), "g"); });
    }, Promise.resolve()).then(function () { return todo.length; });
  }

  /* ---------- hook على الكتابة: أي مفتاح مسجّل بيتزامن لوحده ---------- */
  function kvAllowed(k) {
    var name = String(k);
    if (KV_BLOCK.test(name)) return false;
    if (KV.indexOf(name) > -1) return true;
    for (var i = 0; i < KV_PREFIX.length; i += 1) {
      if (name.indexOf(KV_PREFIX[i]) === 0) return true;
    }
    return false;
  }
  var pending = {};
  function scheduleKv(k) {
    if (pending[k]) return;
    try {
      pending[k] = setTimeout(function () {
        delete pending[k];
        kvSet(k, readAny(k), "g");
      }, 1500);
    } catch (e) {}
  }
  function hookStorage() {
    try {
      var proto = root.Storage && root.Storage.prototype;
      if (!proto || proto.__ycSyncHooked) return;
      var origSet = proto.setItem;
      var origRm = proto.removeItem;
      proto.setItem = function (k, v) {
        var out = origSet.apply(this, arguments);
        try { if (!syncing && kvAllowed(k)) scheduleKv(String(k)); } catch (e) {}
        return out;
      };
      proto.removeItem = function (k) {
        var out = origRm.apply(this, arguments);
        try { if (!syncing && kvAllowed(k)) kvDel(String(k), "g"); } catch (e) {}
        return out;
      };
      proto.__ycSyncHooked = true;
    } catch (e) {}
  }

  /* ---------- طابور المعلّق ---------- */
  function flush() {
    var q = queue();
    if (!q.length) return Promise.resolve(0);
    var done = 0;
    return q.reduce(function (p, key) {
      return p.then(function () {
        if (key.indexOf("kv:") === 0) {
          var rowKey = key.slice(3);
          var isGlobal = rowKey.indexOf("g:") === 0;
          var name = isGlobal ? rowKey.slice(2) : rowKey;
          var v = isGlobal ? readAny(name) : readJson(ls(), "t:" + tenant() + ":" + name, null);
          return kvSet(name, v, isGlobal ? "g" : undefined).then(function (r) { if (r && r.ok) done += 1; });
        }
        return push(key, readJson(ls(), key, [])).then(function (r) { if (r && r.ok) done += 1; });
      });
    }, Promise.resolve()).then(function () { return done; });
  }

  /* ---------- التشغيل ---------- */
  function fresh() {
    /* آخر سحب في localStorage مش sessionStorage: كل صفحة جديدة كانت بتعتبر
       نفسها "مفيش سحب" وتعيد سحب ٩ collections كاملة من السيرفر. */
    var at = 0;
    try { at = readJson(ls(), PULLED_KEY, 0); } catch (e) { at = 0; }
    if (!at) { try { at = readJson(ss(), PULLED_KEY, 0); } catch (e) { at = 0; } }
    return at && (Date.now() - Number(at)) < TTL_MS;
  }
  /* تحديث بالإكراه: يتخطى الكاش والـTTL ويقرا من السيرفر فعلًا.
     مخرج الزرار/الدالة اللي بتستخدمها الشاشات لو البيانات بايتة. */
  function refresh() {
    try { root.YC_FORCE_FRESH = true; } catch (e) {}
    try { writeJson(ls(), PULLED_KEY, 0); writeJson(ss(), PULLED_KEY, 0); } catch (e) {}
    return pullAll(true).then(function (out) {
      try { root.YC_FORCE_FRESH = false; } catch (e) {}
      return out;
    }, function (e) {
      try { root.YC_FORCE_FRESH = false; } catch (e2) {}
      throw e;
    });
  }
  function pullAll(force) {
    if (readyPromise && !force) return readyPromise;
    if (!force && fresh() && !queue().length) return Promise.resolve(result({ cached: true }));
    /* السحب اللي بيشتغل فعلًا (بعد الـTTL أو بقرار) بيقرا من السيرفر، عشان البيانات
       تفضل حديثة على الأكثر ٦٠ ثانية. تحميل الصفحات جوه الـTTL بيقرا من الكاش
       الثابت (IndexedDB) — يعني قراءة واحدة كل دقيقة بدل قراءة مع كل صفحة. */
    try { root.YC_FORCE_FRESH = true; } catch (e) {}
    /* المعلّق بيترفع الأول، وبعدين بنقرا */
    readyPromise = flush()
      .then(function () { return Promise.all(Object.keys(MAP).map(function (k) { return pull(k); })); })
      /* ترحيل الصفوف العامة القديمة (kvMigrateGlobalLegacy) متوقف: بيتشغّل بقرار صاحب المنصة */
      /* ترحيل المستأجر التلقائي متوقف خالص: كان بينقل صفوف صاحب المنصة لمستأجر الجهاز */
      .then(function () { return kvPull(); })
      .then(function (seen) { return seen ? kvSeed(seen) : 0; })
      .then(function () { return flush(); })
      .then(function () {
        if (syncState() === "synced") {
          writeJson(ss(), PULLED_KEY, Date.now());
          try { writeJson(ls(), PULLED_KEY, Date.now()); } catch (e) {}
        }
        /* البيانات اتغيّرت من جهاز تاني؟ نعرض الصح على طول مرة واحدة في الجلسة */
        try {
          var flag = ss() && ss().getItem("core.api.reloaded");
          if ((changed || changedKeys) && !flag) {
            ss().setItem("core.api.reloaded", "1");
            setTimeout(function () { try { root.location.reload(); } catch (e) {} }, 60);
          }
        } catch (e) {}
        report();
        try { root.YC_FORCE_FRESH = false; } catch (e) {}
        return result({ changed: !!(changed || changedKeys) });
      })
      .catch(function (e) {
        try { root.YC_FORCE_FRESH = false; } catch (e2) {}
        failed("sync", e);
        return result();
      });
    return readyPromise;
  }

  /* لو الحساب اتغيّر على نفس الجهاز: نمسح النسخ المحلية للمفاتيح العامة
     عشان حساب مايشوفش قيمة حساب تاني، وبعدها السحب بيجيب قيم الحساب الجديد. */
  function tenantSwitchGuard() {
    try {
      var t = tenant();
      var last = "";
      try { last = root.localStorage.getItem("core.api.tenant.last") || ""; } catch (e) { return; }
      if (last && last !== t) {
        syncing = true;
        try {
          KV.forEach(function (k) { try { root.localStorage.removeItem(k); } catch (e) {} });
        } finally { syncing = false; }
        try { root.localStorage.removeItem(STATE_KEY); } catch (e) {}
      }
      try { root.localStorage.setItem("core.api.tenant.last", t); } catch (e) {}
    } catch (e) {}
  }

  function boot() {
    try { tenantSwitchGuard(); } catch (e) {}
    hookStorage();
    try { pullAll(false); } catch (e) {}
    try {
      /* online وأي تغيّر حساب: سحب عادي بالـTTL، مش قسري.
         القسري بقى لزرار «تحديث» اليدوي بس (YC.data.refresh). */
      root.addEventListener("online", function () { pullAll(); });
      root.addEventListener("focus", function () { if (!needAuth) flush(); });
      root.document.addEventListener("core:auth-changed", function () {
        needAuth = false; errors = {}; lastError = ""; report();
        /* بعد الدخول لازم سحب حقيقي — بنمسح بصمة الـTTL بدل ما نجبر كل قراءة */
        setTimeout(function () {
          try { writeJson(ls(), PULLED_KEY, 0); writeJson(ss(), PULLED_KEY, 0); } catch (e) {}
          pullAll();
        }, 300);
      });
    } catch (e) {}
  }

  YC.data = {
    version: "1.5.1",
    map: MAP,
    kv: KV,
    toolStateCollection: TOOL_STATE,
    tenant: tenant,
    ensureIds: ensureIds,
    canSync: function (key) { return !!MAP[key]; },
    isKv: kvAllowed,
    push: push,
    pull: pull,
    pullAll: pullAll,
    /* تحديث بالإكراه: يتخطى الكاش والـTTL ويقرا من السيرفر فعلًا.
       ده المخرج لأي شاشة البيانات فيها بايتة (زرار «تحديث»). */
    refresh: refresh,
    kvSet: kvSet,
    kvDel: kvDel,
    kvPull: kvPull,
    kvMigrateGlobalLegacy: kvMigrateGlobalLegacy,
    flush: flush,
    status: function () {
      return result({ sync: syncState(), queued: queue(), state: state(), at: readJson(ss(), PULLED_KEY, 0), kvKeys: KV.length, kvPrefix: KV_PREFIX.length, skipped: skipped.slice(-20) });
    }
  };

  if (root.document) {
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})(typeof window !== "undefined" ? window : globalThis);

/* ============================================================
   أي خطأ بيقع في وعد أو في الصفحة ومفيش له معالج — بيتسجل بدل ما يختفي.
   آخر خطأ بيقعد في window.CoreLastError، وبيتطبع في الكونسول بسببه.
   ============================================================ */
(function () {
  "use strict";
  if (window.CoreErrors && window.CoreErrors.ready) return;
  var shown = 0;
  function note(where, error) {
    try {
      var reason = String((error && (error.message || error.reason || error)) || "خطأ غير معروف");
      window.CoreLastError = { at: new Date().toISOString(), where: String(where || ""), reason: reason };
      if (shown < 20) { shown += 1; console.warn("[" + where + "] " + reason); }
    } catch (e) {}
  }
  window.CoreErrors = { ready: true, note: note };
  window.addEventListener("unhandledrejection", function (event) {
    note("وعد مرفوض", event && event.reason);
  });
  window.addEventListener("error", function (event) {
    if (!event || !event.message) return;
    note("خطأ في الصفحة", { message: event.message + (event.filename ? " · " + event.filename + ":" + event.lineno : "") });
  });
})();
