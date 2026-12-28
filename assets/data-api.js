/* ============================================================
   مزامنة البيانات مع الـAPI — YC.data
   ------------------------------------------------------------
   الشاشات بتقرا وتكتب محليًا زي ما هي، والطبقة دي بتمشي تحت الكاش:
     • pull  : تقرا من /rest/v1/<collection> وتحدّث الكاش المحلي.
     • push  : أي كتابة محلية تتكتب على الـAPI كمان (POST/PATCH).
     • الحذف ناعم: الصفوف اللي بتتشال من القايمة بتتعلّم deleted.
   مفيش أي شاشة محتاجة تتعدّل: CoreData و CoreTenant بينادوا هنا
   لو الطبقة دي متحمّلة، ولو مش متحمّلة بيفضلوا شغالين محليًا زي الأول.

   الجداول في MAP. أي مفتاح تاني (حالة الأدوات) بيتخزن في tool_state
   كصف لكل مفتاح، فالأداة الجديدة بتاخد المزامنة أوتوماتيك.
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
  var TOOL_STATE = "tool_state";
  var STATE_KEY = "core.api.state.v1";
  var QUEUE_KEY = "core.api.queue.v1";
  var PULLED_KEY = "core.api.pulled.v1";
  var TTL_MS = 45000;
  var lastError = "";
  var changed = false;
  var readyPromise = null;

  function ls() { try { return root.localStorage; } catch (e) { return null; } }
  function ss() { try { return root.sessionStorage; } catch (e) { return null; } }
  function readJson(store, k, fb) {
    try { var r = store && store.getItem(k); return r == null ? fb : JSON.parse(r); } catch (e) { return fb; }
  }
  function writeJson(store, k, v) {
    try { if (!store) return false; store.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; }
  }
  function tenant() {
    try { return (root.CoreTenant && root.CoreTenant.current && root.CoreTenant.current()) || "owner"; } catch (e) { return "owner"; }
  }
  function rest(path, opts) {
    if (!root.YC || typeof root.YC.rest !== "function") return Promise.reject(new Error("طبقة الـAPI مش متحمّلة"));
    return root.YC.rest(path, opts);
  }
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
    var changed = false;
    for (var i = 0; i < list.length; i++) {
      var row = list[i];
      if (!row || typeof row !== "object") continue;
      if (!row.id) { row.id = newId(); changed = true; }
    }
    return changed;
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

    var work = Promise.resolve();
    if (fresh.length) {
      work = work.then(function () {
        return rest("/rest/v1/" + col, { method: "POST", body: fresh.map(function (x) { return x.body; }) });
      });
    }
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
      st.ids = ids;
      st.at = now;
      st.seeded = true;
      saveState(col, st);
      dequeue(key);
      lastError = "";
      return { ok: true, pushed: fresh.length, removed: gone.length };
    }).catch(function (e) {
      enqueue(key);
      lastError = String((e && e.message) || e);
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
      if (!live.length) {
        /* السيرفر فاضي والجهاز فيه بيانات: بنرفع اللي على الجهاز مرة واحدة */
        if (Array.isArray(local) && local.length) return push(key, local).then(function () { return local; });
        return [];
      }
      var rowsOut = live.map(clean);
      var before = "";
      try { before = JSON.stringify(local || []); } catch (e) { before = ""; }
      writeJson(ls(), key, rowsOut);
      var st = { ids: [], at: new Date().toISOString(), seeded: true, hashes: {} };
      rowsOut.forEach(function (r) { if (r && r.id) { st.ids.push(String(r.id)); st.hashes[r.id] = hash(r); } });
      saveState(col, st);
      if (before !== JSON.stringify(rowsOut)) { changed = true; notify(key, "api"); }
      lastError = "";
      return rowsOut;
    }).catch(function (e) {
      lastError = String((e && e.message) || e);
      return null;
    });
  }

  /* ---------- حالة الأدوات: صف لكل مفتاح لكل مستأجر ---------- */
  function kvId(name) { return tenant() + "__" + String(name); }
  function kvSet(name, value) {
    var now = new Date().toISOString();
    var body = { id: kvId(name), tenant: tenant(), key: String(name), value: value, deleted: false, updated_at: now };
    writeJson(ls(), "core.api.kvstamp." + name, now);
    return rest("/rest/v1/" + TOOL_STATE, { method: "POST", body: [body] }).then(function () {
      dequeue("kv:" + name);
      return { ok: true };
    }).catch(function (e) {
      enqueue("kv:" + name);
      lastError = String((e && e.message) || e);
      return { ok: false, error: lastError };
    });
  }
  function kvDel(name) {
    var now = new Date().toISOString();
    return rest("/rest/v1/" + TOOL_STATE + "?id=eq." + encodeURIComponent(kvId(name)), {
      method: "PATCH",
      body: { deleted: true, deleted_at: now, updated_at: now }
    }).catch(function (e) { lastError = String((e && e.message) || e); return null; });
  }
  var changedKeys = false;
  function kvPull() {
    return rest("/rest/v1/" + TOOL_STATE + "?select=*").then(function (rows) {
      var t = tenant();
      var changed = 0;
      (rows || []).forEach(function (r) {
        if (!r || r.deleted || r.tenant !== t || !r.key) return;
        var k = "t:" + t + ":" + String(r.key);
        var stamp = readJson(ls(), "core.api.kvstamp." + r.key, "");
        var have = false;
        try { have = ls().getItem(k) != null; } catch (e) { have = false; }
        if (have && stamp && String(stamp) >= String(r.updated_at || "")) return;
        writeJson(ls(), k, r.value);
        writeJson(ls(), "core.api.kvstamp." + r.key, r.updated_at || new Date().toISOString());
        changed += 1;
      });
      if (changed) changedKeys = true;
      return changed;
    }).catch(function (e) {
      lastError = String((e && e.message) || e);
      return 0;
    });
  }

  /* ---------- طابور المعلّق ---------- */
  function flush() {
    var q = queue();
    if (!q.length) return Promise.resolve(0);
    var done = 0;
    return q.reduce(function (p, key) {
      return p.then(function () {
        if (key.indexOf("kv:") === 0) {
          var name = key.slice(3);
          var v = readJson(ls(), "t:" + tenant() + ":" + name, null);
          return kvSet(name, v).then(function (r) { if (r && r.ok) done += 1; });
        }
        return push(key, readJson(ls(), key, [])).then(function (r) { if (r && r.ok) done += 1; });
      });
    }, Promise.resolve()).then(function () { return done; });
  }

  /* ---------- التشغيل ---------- */
  function fresh() {
    var at = readJson(ss(), PULLED_KEY, 0);
    return at && (Date.now() - Number(at)) < TTL_MS;
  }
  function pullAll(force) {
    if (readyPromise && !force) return readyPromise;
    if (!force && fresh()) return Promise.resolve({ ok: !lastError, cached: true, error: lastError });
    readyPromise = Promise.all(Object.keys(MAP).map(function (k) { return pull(k); }))
      .then(function () { return kvPull(); })
      .then(function () { return flush(); })
      .then(function () {
        writeJson(ss(), PULLED_KEY, Date.now());
        /* البيانات اتغيّرت من جهاز تاني؟ نعرض الصح على طول مرة واحدة في الجلسة */
        try {
          var flag = ss() && ss().getItem("core.api.reloaded");
          if ((changed || changedKeys) && !flag) {
            ss().setItem("core.api.reloaded", "1");
            setTimeout(function () { try { root.location.reload(); } catch (e) {} }, 60);
          }
        } catch (e) {}
        return { ok: !lastError, error: lastError, changed: !!(changed || changedKeys) };
      })
      .catch(function (e) {
        lastError = String((e && e.message) || e);
        return { ok: false, error: lastError };
      });
    return readyPromise;
  }

  function boot() {
    try { pullAll(false); } catch (e) {}
    try {
      root.addEventListener("online", function () { pullAll(true); });
      root.addEventListener("focus", function () { flush(); });
    } catch (e) {}
  }

  YC.data = {
    version: "1.0.0",
    map: MAP,
    toolStateCollection: TOOL_STATE,
    tenant: tenant,
    ensureIds: ensureIds,
    canSync: function (key) { return !!MAP[key]; },
    push: push,
    pull: pull,
    pullAll: pullAll,
    kvSet: kvSet,
    kvDel: kvDel,
    kvPull: kvPull,
    flush: flush,
    status: function () {
      return { ok: !lastError, error: lastError, queued: queue(), state: state(), at: readJson(ss(), PULLED_KEY, 0) };
    }
  };

  if (root.document) {
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})(typeof window !== "undefined" ? window : globalThis);
