/* ============================================================
   طبقة PostgREST على Firestore — بديل سوبابيز
   ------------------------------------------------------------
   نفس شكل النداء القديم بالحرف:
     YC.rest("/rest/v1/watch_tasks?select=id,title&order=created_at.desc&limit=20")
     YC.rest("/rest/v1/watch_tasks", { method: "POST", body: [row] })
     YC.rest("/rest/v1/watch_tasks?id=eq." + id, { method: "DELETE" })
   بيرجّع Promise بنفس شكل رد سوبابيز (مصفوفة صفوف).
   مفيش أي اتصال بسوبابيز هنا — قاعدة واحدة بس: Firestore.
   ============================================================ */
(function () {
  "use strict";

  var V = "10.12.2";
  var BASE = "https://www.gstatic.com/firebasejs/" + V + "/";
  var mods = null;

  function cfg() { return (window.YC_CONFIG || {}).firebase || null; }

  async function load() {
    if (mods) return mods;
    /* فتحة اختبار: حقن SDK مزيّف — مقفولة إلا على localhost ومع __YC_TEST__ */
    try {
      if (window.__YC_TEST__ === true && window.YC_FB_MODS &&
          /^(localhost|127\.0\.0\.1)$/.test(String(location.hostname || ""))) {
        mods = window.YC_FB_MODS;
        return mods;
      }
    } catch (e) {}
    var got = await Promise.all([
      import(BASE + "firebase-app.js"),
      import(BASE + "firebase-auth.js"),
      import(BASE + "firebase-firestore.js")
    ]);
    mods = { app: got[0], auth: got[1], fs: got[2] };
    return mods;
  }

  /* قاعدة Firestore بكاش ثابت على الجهاز (IndexedDB). من غيرها كل صفحة جديدة
     بتبدأ بكاش فاضي في الذاكرة، فأول قراءة لكل استعلام بتروح السيرفر — وده اللي
     وصّل القراءات لـ163 ألف في يوم. لو أي حاجة في التهيئة فشلت (متصفح قديم،
     وضع خاص، أو نسخة SDK مفيهاش الدالة) بنرجع للسلوك القديم بهدوء. */
  var dbRef = null;
  function makeDb(m, app) {
    if (dbRef) return dbRef;
    try {
      if (m.fs.initializeFirestore && m.fs.persistentLocalCache) {
        var cache = m.fs.persistentLocalCache({
          tabManager: m.fs.persistentMultipleTabManager ? m.fs.persistentMultipleTabManager() : undefined
        });
        dbRef = m.fs.initializeFirestore(app, { localCache: cache });
        return dbRef;
      }
    } catch (e) {
      try { console.warn("[fb-rest] persistent cache unavailable, using memory cache", String(e && e.message || e).slice(0, 160)); } catch (e2) {}
    }
    dbRef = m.fs.getFirestore(app);
    return dbRef;
  }

  async function ctx() {
    var m = await load();
    var c = cfg();
    if (!c) throw new Error("مفيش إعداد Firebase في ملف الإعدادات.");
    var apps = m.app.getApps();
    var app = apps.length ? apps[0] : m.app.initializeApp(c);
    var auth = m.auth.getAuth(app);
    var db = makeDb(m, app);
    /* نستنى استرجاع الجلسة المحفوظة، عشان مانطلعش «401» كدّابة أول التحميل */
    if (auth.authStateReady) await auth.authStateReady();
    if (!auth.currentUser) {
      try { await m.auth.getRedirectResult(auth); } catch (e) {}
    }
    return { m: m, auth: auth, db: db };
  }

  /* ---------- قراءة المسار ---------- */
  function parse(path) {
    var raw = String(path || "");
    var q = "";
    var i = raw.indexOf("?");
    if (i > -1) { q = raw.slice(i + 1); raw = raw.slice(0, i); }
    raw = raw.replace(/^\/+/, "").replace(/^rest\/v1\//, "");
    var params = {};
    if (q) {
      q.split("&").forEach(function (pair) {
        if (!pair) return;
        var eq = pair.indexOf("=");
        var k = decodeURIComponent(eq > -1 ? pair.slice(0, eq) : pair);
        var v = decodeURIComponent(eq > -1 ? pair.slice(eq + 1) : "");
        params[k] = v;
      });
    }
    return { table: raw, params: params };
  }

  var RESERVED = { select: 1, order: 1, limit: 1, offset: 1, on_conflict: 1, columns: 1 };

  function filtersOf(params) {
    var out = [];
    Object.keys(params).forEach(function (k) {
      if (RESERVED[k]) return;
      var v = params[k];
      var dot = v.indexOf(".");
      if (dot < 0) return;
      out.push({ col: k, op: v.slice(0, dot), val: v.slice(dot + 1) });
    });
    return out;
  }

  function coerce(v) {
    if (v === "null") return null;
    if (v === "true") return true;
    if (v === "false") return false;
    if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
    return v;
  }

  function applyFilters(ref, fs, filters) {
    filters.forEach(function (f) {
      var val = coerce(f.val);
      switch (f.op) {
        case "eq": ref = fs.query(ref, fs.where(f.col, "==", val)); break;
        case "neq": ref = fs.query(ref, fs.where(f.col, "!=", val)); break;
        case "gt": ref = fs.query(ref, fs.where(f.col, ">", val)); break;
        case "gte": ref = fs.query(ref, fs.where(f.col, ">=", val)); break;
        case "lt": ref = fs.query(ref, fs.where(f.col, "<", val)); break;
        case "lte": ref = fs.query(ref, fs.where(f.col, "<=", val)); break;
        case "in":
          var list = f.val.replace(/^\(|\)$/g, "").split(",").map(function (x) { return coerce(x); });
          ref = fs.query(ref, fs.where(f.col, "in", list.slice(0, 10)));
          break;
        case "is":
          if (f.val === "null") ref = fs.query(ref, fs.where(f.col, "==", null));
          break;
        default: break; /* like / ilike / cs تُفلتر بعد الجلب */
      }
    });
    return ref;
  }

  function postFilter(rows, filters) {
    return rows.filter(function (row) {
      return filters.every(function (f) {
        if (f.op !== "like" && f.op !== "ilike" && f.op !== "cs") return true;
        var target = row[f.col];
        var needle = f.val;
        if (f.op === "cs") {
          return Array.isArray(target) && target.indexOf(coerce(needle.replace(/^\{|\}$/g, ""))) > -1;
        }
        var pat = String(needle).replace(/^%|%$/g, "").replace(/\.\*/g, "");
        if (pat === "") return true;
        return String(target == null ? "" : target).toLowerCase().indexOf(pat.toLowerCase()) > -1;
      });
    });
  }

  function pick(row, select) {
    if (!select || select === "*") return row;
    var cols = select.split(",").map(function (s) { return s.trim(); }).filter(Boolean);
    var out = {};
    cols.forEach(function (c) { if (c in row) out[c] = row[c]; });
    return out;
  }

  function parseOrder(order) {
    if (!order) return [];
    return order.split(",").map(function (s) { return s.trim(); }).filter(Boolean).map(function (p) {
      var bits = p.split(".");
      return { col: bits[0], desc: (bits[1] || "asc").toLowerCase() === "desc" };
    });
  }

  function sortRows(rows, order) {
    var parts = parseOrder(order);
    if (!parts.length) return rows;
    return rows.slice().sort(function (a, b) {
      for (var i = 0; i < parts.length; i++) {
        var col = parts[i].col, desc = parts[i].desc;
        var av = a[col], bv = b[col];
        if (av === bv) continue;
        if (av == null) return desc ? 1 : -1;
        if (bv == null) return desc ? -1 : 1;
        var cmp = av > bv ? 1 : -1;
        return desc ? -cmp : cmp;
      }
      return 0;
    });
  }

  async function readAll(c, table, params) {
    var fs = c.m.fs;
    var filters = filtersOf(params);
    var ref = fs.collection(c.db, table);
    ref = applyFilters(ref, fs, filters);
    /* الحد والترتيب على السيرفر لما النتيجة تفضل هي هي:
       - limit يتدفع بس لو كل الفلاتر اتنفذت في الاستعلام (like/ilike/cs بتتفلتر بعد الجلب)
         ومفيش offset، لأن offset معناه إننا عايزين صفوف بعد الأول.
       - orderBy يتدفع بس لو الترتيب على حقل واحد ومفيش أي فلتر في الاستعلام: فلتر + ترتيب
         على حقل تاني محتاج فهرس مركب في فايرستور، ومش عايزين نعطّل الصفحة لو الفهرس ناقص.
       - الترتيب المركب أو الفلترة في الذاكرة معناهم نسيب القص والترتيب في الذاكرة زي الأصل. */
    var memFilters = filters.some(function (f) { return f.op === "like" || f.op === "ilike" || f.op === "cs"; });
    var order = parseOrder(params.order);
    var lim = params.limit ? Math.floor(Number(params.limit)) : 0;
    if (!isFinite(lim) || lim < 0) lim = 0;
    var singleOrder = order.length === 1 && !!fs.orderBy;
    /* ترتيب تصاعدي بس هو اللي بيستبعد الصفوف اللي مالهاش الحقل من الأول (الفاضي بيتحسب أصغر)،
       فبنسيبه في الذاكرة. التنازلي الفاضي فيه آخر واحد، والقَص بيشيله أصلاً. */
    var pushOrder = singleOrder && filters.length === 0 && order[0].desc;
    var pushLimit = !memFilters && !params.offset && lim > 0 && lim <= 5000 &&
      (order.length === 0 || pushOrder) && !!fs.limit;
    if (pushLimit) {
      if (pushOrder) ref = fs.query(ref, fs.orderBy(order[0].col, order[0].desc ? "desc" : "asc"));
      ref = fs.query(ref, fs.limit(lim));
    }
    /* الكاش أولًا. قبل كده كنا بنستخدم getDocsFromServer، يعني كل نداء قراءة
       من السيرفر مهما تكرر — وده اللي وصّل قراءات Firestore لـ163 ألف في يوم
       (الحد المجاني 50 ألف). دلوقتي getDocs بيستعمل كاش المكتبة، والسيرفر
       بيتقرا لما نطلب إحنا كده صراحة (YC.data.refresh() أو زرار التحديث)
       عبر العلم YC_FORCE_FRESH. */
    var force = false;
    try { force = !!window.YC_FORCE_FRESH; } catch (e) { force = false; }
    var snap = (force && fs.getDocsFromServer)
      ? await fs.getDocsFromServer(ref)
      : await fs.getDocs(ref);
    var rows = [];
    function collect(snapshot) {
      rows = [];
      snapshot.forEach(function (d) {
        var data = d.data() || {};
        if (data.id == null) data.id = d.id;
        rows.push(data);
      });
    }
    collect(snap);
    /* FB_PUSH_FALLBACK_BEGIN
       orderBy في فايرستور بيستبعد أي مستند مالوش حقل الترتيب. لو رجع أقل من المطلوب،
       فيه احتمال إن صفوف اختفت — بنعيد القراءة بدون ترتيب وبدون قص ونكمّل في الذاكرة،
       فالنتيجة تبقى مطابقة للأصل ١٠٠٪. */
    if (pushOrder && rows.length < lim) {
      var plain = applyFilters(fs.collection(c.db, table), fs, filters);
      var snap2 = (force && fs.getDocsFromServer) ? await fs.getDocsFromServer(plain) : await fs.getDocs(plain);
      collect(snap2);
    }
    /* FB_PUSH_FALLBACK_END */
    rows = postFilter(rows, filters);
    rows = sortRows(rows, params.order);
    if (params.offset) rows = rows.slice(Math.floor(Number(params.offset)) || 0);
    if (params.limit) rows = rows.slice(0, lim);
    return rows.map(function (r) { return pick(r, params.select); });
  }

  function docIdFor(row) {
    var keys = ["id", "uid", "key", "thread_key"];
    for (var i = 0; i < keys.length; i++) {
      var v = row[keys[i]];
      if (v != null && String(v).trim() !== "") return String(v);
    }
    return null;
  }

  async function insert(c, table, body) {
    var fs = c.m.fs;
    var rows = Array.isArray(body) ? body : [body];
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i] || {};
      var id = docIdFor(row);
      var ref = id ? fs.doc(c.db, table, id) : fs.doc(fs.collection(c.db, table));
      var data = {};
      Object.keys(row).forEach(function (k) { if (row[k] !== undefined) data[k] = row[k]; });
      if (data.id == null) data.id = ref.id;
      await fs.setDoc(ref, data, { merge: true });
      out.push(data);
    }
    return out;
  }

  async function patch(c, table, params, body) {
    var fs = c.m.fs;
    var rows = await readAll(c, table, Object.assign({}, params, { select: "*" }));
    var updates = Array.isArray(body) ? body : [body];
    var change = updates[0] || {};
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var id = docIdFor(rows[i]);
      if (!id) continue;
      var ref = fs.doc(c.db, table, id);
      await fs.setDoc(ref, change, { merge: true });
      out.push(Object.assign({}, rows[i], change));
    }
    return out;
  }

  async function remove(c, table, params) {
    var fs = c.m.fs;
    var rows = await readAll(c, table, Object.assign({}, params, { select: "*" }));
    for (var i = 0; i < rows.length; i++) {
      var id = docIdFor(rows[i]);
      if (id) await fs.deleteDoc(fs.doc(c.db, table, id));
    }
    return [];
  }

  async function rest(path, opts) {
    opts = opts || {};
    var c = await ctx();
    var parsed = parse(path);
    var table = parsed.table;
    var params = parsed.params;
    var method = (opts.method || "GET").toUpperCase();
    if (!table) throw new Error("مسار غير صالح: " + path);

    if (method === "GET") return await readAll(c, table, params);
    if (method === "POST") {
      var made = await insert(c, table, opts.body);
      return (opts.prefer && opts.prefer.indexOf("return=minimal") > -1) ? [] : made;
    }
    if (method === "PATCH") return await patch(c, table, params, opts.body);
    if (method === "DELETE") return await remove(c, table, params);
    throw new Error("طريقة غير مدعومة: " + method);
  }

  window.YC = window.YC || {};
  window.YC.rest = rest;
  window.YC.restParse = parse; /* للاختبار */
})();
