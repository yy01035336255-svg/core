/* ============================================================
   البيانات المشتركة — CoreData
   ------------------------------------------------------------
   طبقة واحدة فوق نفس مفاتيح التخزين اللي البرامج بتستخدمها،
   عشان البيانات تتحرك بين البرامج من غير ما نغيّر شكلها:
   • stock.items      → الأصناف
   • books.customers  → العملاء
   • books.invoices   → الفواتير
   • books.expenses   → المصاريف
   • ops.appts        → المواعيد / المهام
   • auto.repeat      → المهام المتكررة (بتقراها الأتمتة)
   • auto.rules       → المشروطات
   أي كتابة بتطلق حدث "core:data" عشان الصفحات المفتوحة تحدّث نفسها.
   ============================================================ */
(function (root) {
  "use strict";

  /* نفس مفاتيح الأدوات بالظبط — عشان اللي بيتكتب من المحادثة يبان جوه الأداة.
     (قبل كده كان بيكتب stock.items والأداة بتقرا stock.items.v1 فمكانوش بيتقابلوا) */
  var KEYS = {
    items: "stock.items.v1",
    customers: "customers.v1",
    invoices: "invoices.v1",
    expenses: "expenses.v1",
    appts: "ops.appts",
    repeat: "auto.repeat",
    rules: "auto.rules"
  };
  /* مفاتيح قديمة بنقرا منها لو الجديد فاضي (عشان اللي اتسجل قبل التصليح مايضيعش) */
  var LEGACY = { "stock.items.v1": "stock.items", "customers.v1": "books.customers", "invoices.v1": "books.invoices", "expenses.v1": "books.expenses" };
  /* نفس البيانات بتتكتب على أكتر من مفتاح: كل صفحة في المنصة بتقرا مفتاح مختلف
     (صفحة المخزون بتقرا stock.items، وملف الأدوات بيقرا stock.items.v1) */
  var ALIASES = {
    "stock.items.v1": ["stock.items"],
    "customers.v1": ["books.customers"],
    "invoices.v1": ["books.invoices"],
    "expenses.v1": ["books.expenses"]
  };

  function readRaw(k) {
    try {
      if (root.CoreTenant) { var v = root.CoreTenant.get(k, null); if (v != null) return v; }
      var r = root.localStorage.getItem("core.tenant." + k) || root.localStorage.getItem(k);
      return r == null ? null : JSON.parse(r);
    } catch (e) { return null; }
  }
  /* الكتابة بتروح للمفتاح المباشر والبادئة مع بعض:
     الأدوات في المنصة بتقرا المفتاح المباشر (stock.items.v1) وبعض الصفحات بتقرا core.tenant.<name> */
  function rawSet(k, v) {
    var ok = false;
    try { root.localStorage.setItem(k, JSON.stringify(v)); ok = true; } catch (e) {}
    try { root.localStorage.setItem("core.tenant." + k, JSON.stringify(v)); ok = true; } catch (e) {}
    return ok;
  }
  function read(name, fallback) {
    var now = readRaw(name);
    if (now != null && !(Array.isArray(now) && now.length === 0)) return now;
    var alts = (ALIASES[name] || []).concat(LEGACY[name] ? [LEGACY[name]] : []);
    for (var i = 0; i < alts.length; i += 1) {
      var v = readRaw(alts[i]);
      if (v != null && !(Array.isArray(v) && v.length === 0)) { try { write(name, v); } catch (e) {} return v; }
    }
    return now == null ? fallback : now;
  }
  function readOld(name, fallback) {
    try {
      if (root.CoreTenant) {
        var v = root.CoreTenant.get(name, null);
        return v == null ? fallback : v;
      }
      var raw = root.localStorage.getItem("core.tenant." + name) || root.localStorage.getItem(name);
      return raw == null ? fallback : JSON.parse(raw);
    } catch (e) { return fallback; }
  }
  /* ---------- الحفظ الصامت اتلغى ----------
     write بترجّع true/false فعلًا، ولو الحفظ فشل (التخزين امتلأ أو المتصفح رفض)
     بتظهر رسالة عربية واضحة فيها زرار «نسخة احتياطية» — مفيش عملية تفشل في السكوت. */
  var LAST = { ok: true, key: "", at: "", reason: "" };

  function dumpAll() {
    var out = { at: new Date().toISOString(), tenant: "", data: {} };
    try { out.tenant = root.CoreTenant ? (root.CoreTenant.current && root.CoreTenant.current()) || "" : ""; } catch (e) {}
    try {
      for (var i = 0; i < root.localStorage.length; i += 1) {
        var k = root.localStorage.key(i);
        if (!k) continue;
        /* المفاتيح بتيجي بالشكلين: t:<tenant>:<name> (CoreTenant.key) و core.tenant.<name> */
        if (k.indexOf("t:") !== 0 && k.indexOf("core.tenant.") !== 0) continue;
        var short = k;
        if (k.indexOf("core.tenant.") === 0) short = k.slice(12);
        else if (k.indexOf("t:") === 0) { var p1 = k.indexOf(":"); short = k.slice(k.indexOf(":", p1 + 1) + 1); }
        try { out.data[short] = JSON.parse(root.localStorage.getItem(k)); } catch (e) { out.data[short] = root.localStorage.getItem(k); }
      }
    } catch (e) {}
    return out;
  }

  function downloadBackup() {
    try {
      var blob = new Blob([JSON.stringify(dumpAll(), null, 2)], { type: "application/json" });
      var a = root.document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "core-backup-" + today() + ".json";
      root.document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      return true;
    } catch (e) { return false; }
  }

  function banner(reason) {
    var doc = root.document;
    if (!doc || !doc.body) return;
    var old = doc.getElementById("core-save-fail");
    if (old) old.remove();
    var box = doc.createElement("div");
    box.id = "core-save-fail";
    box.setAttribute("role", "alert");
    box.style.cssText = "position:fixed;inset-inline:10px;bottom:10px;z-index:9999;max-width:520px;margin:auto;" +
      "background:#fff7ed;border:2px solid #dc2626;border-radius:14px;padding:12px 14px;font:inherit;" +
      "box-shadow:0 10px 30px rgba(16,33,29,.18);direction:rtl;text-align:right";
    var t = doc.createElement("div");
    t.style.cssText = "font-weight:800;color:#991b1b;font-size:.9rem;line-height:1.7";
    t.textContent = "مقدرتش أحفظ آخر تغيير — " + (reason || "التخزين في المتصفح رفض الحفظ") +
      ". التغيير ده مش محفوظ، فخد نسخة احتياطية الأول عشان ماتخسرش شغلك.";
    var row = doc.createElement("div");
    row.style.cssText = "display:flex;gap:8px;margin-top:8px;flex-wrap:wrap";
    var b1 = doc.createElement("button");
    b1.type = "button";
    b1.textContent = "نسخة احتياطية";
    b1.style.cssText = "border:0;border-radius:10px;padding:8px 12px;font:inherit;font-weight:800;background:#16a34a;color:#fff;cursor:pointer";
    b1.addEventListener("click", function () { downloadBackup(); });
    var b2 = doc.createElement("button");
    b2.type = "button";
    b2.textContent = "قفل";
    b2.style.cssText = "border:1px solid #dc2626;border-radius:10px;padding:8px 12px;font:inherit;font-weight:800;background:#fff;color:#991b1b;cursor:pointer";
    b2.addEventListener("click", function () { box.remove(); });
    row.appendChild(b1); row.appendChild(b2);
    box.appendChild(t); box.appendChild(row);
    doc.body.appendChild(box);
  }

  function fail(name, reason) {
    LAST = { ok: false, key: name, at: new Date().toISOString(), reason: reason || "" };
    try { banner(reason); } catch (e) {}
  }

  function write(name, value) {
    var ok = false;
    var reason = "";
    try {
      if (root.CoreTenant) {
        ok = root.CoreTenant.set(name, value) !== false;
        rawSet(name, value);
        if (!ok) reason = "التخزين في المتصفح ممتلئ";
      } else {
        ok = rawSet(name, value);
      }
    } catch (e) {
      ok = false;
      reason = (e && e.name === "QuotaExceededError") ? "التخزين في المتصفح ممتلئ" : "المتصفح رفض الحفظ";
    }
    if (!ok) { fail(name, reason); return false; }
    (ALIASES[name] || []).forEach(function (alt) {
      try { if (root.CoreTenant) { root.CoreTenant.set(alt, value); rawSet(alt, value); } else rawSet(alt, value); } catch (e) {}
    });
    LAST = { ok: true, key: name, at: new Date().toISOString(), reason: "" };
    try {
      root.document.dispatchEvent(new CustomEvent("core:data", { detail: { key: name } }));
    } catch (e) {}
    return true;
  }
  /* ترحيل عند التحميل: لو مفتاح فاضي والتاني فيه بيانات، انسخ في الاتجاهين.
     مفيش حذف لأي مفتاح — بس تعبئة الناقص عشان كل صفحة تلاقي اللي بتقراه. */
  function migrate() {
    Object.keys(ALIASES).forEach(function (primary) {
      var pv = readRaw(primary);
      var pEmpty = pv == null || (Array.isArray(pv) && pv.length === 0);
      ALIASES[primary].forEach(function (alt) {
        var av = readRaw(alt);
        var aEmpty = av == null || (Array.isArray(av) && av.length === 0);
        if (pEmpty && !aEmpty) { try { write(primary, av); } catch (e) {} pv = av; pEmpty = false; }
        else if (!pEmpty) { try { rawSet(primary, pv); } catch (e) {} }
        else if (!pEmpty && aEmpty) { try { write(alt, pv); } catch (e) {} }
      });
    });
  }

  function list(key) { var v = read(KEYS[key], []); return Array.isArray(v) ? v : []; }
  function today() {
    var d = new Date();
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  }
  function num(v) { return Number(v) || 0; }

  function items() { return list("items"); }
  function customers() { return list("customers"); }
  function invoices() { return list("invoices"); }
  function expenses() { return list("expenses"); }
  function appts() { return list("appts"); }
  function repeat() { return list("repeat"); }
  function rules() { return list("rules"); }

  /* عميل: لو موجود بنفس الاسم ما نكررش */
  function addCustomer(c) {
    var name = String((c && c.name) || "").trim();
    if (!name) return null;
    var all = customers();
    var hit = all.filter(function (x) { return String(x.name || "").trim() === name; })[0];
    if (hit) return hit;
    var row = { name: name, phone: String((c && c.phone) || "").trim(), note: String((c && c.note) || "").trim(), from: (c && c.from) || "مشترك" };
    all.push(row);
    write(KEYS.customers, all);
    return row;
  }

  /* فاتورة: بتتحفظ في الحسابات، وبالاختيار بتنقص من المخزون */
  function addInvoice(inv) {
    var all = invoices();
    /* الكمية صفر تفضل صفر (مش تتحوّل ١)، والفلوس بتتقرب لقرشين */
    var qty = (inv.qty === undefined || inv.qty === null || inv.qty === "") ? 1 : num(inv.qty);
    var price = num(inv.price);
    /* حساب بالقروش (أعداد صحيحة) عشان الكسور ماتطلعش 49.974999999999994 */
    var cents = Math.round(price * 100);
    var total = (inv.total === undefined || inv.total === null || inv.total === "")
      ? Math.round(cents * qty) / 100
      : Math.round(num(inv.total) * 100) / 100;
    var row = {
      number: String(inv.number || "").trim() || String(all.length + 1),
      customer: String(inv.customer || "").trim(),
      date: inv.date || today(),
      item: String(inv.item || "").trim(),
      qty: qty,
      price: price,
      total: total,
      paid: !!inv.paid,
      source: inv.source || "الحسابات"
    };
    all.push(row);
    write(KEYS.invoices, all);
    if (inv.fromStock && row.item) {
      var st = items();
      var found = false;
      st.forEach(function (it) {
        if (!found && String(it.name || "").trim() === row.item) {
          it.qty = Math.max(0, num(it.qty) - qty);
          found = true;
        }
      });
      if (found) write(KEYS.items, st);
    }
    if (row.customer) addCustomer({ name: row.customer, from: "فاتورة" });
    return row;
  }

  /* مصروف */
  function addExpense(e) {
    var all = expenses();
    var row = { name: String((e && e.name) || "").trim() || "مصروف", amount: num(e && e.amount), cat: String((e && e.cat) || "").trim(), date: (e && e.date) || today() };
    all.push(row);
    write(KEYS.expenses, all);
    return row;
  }

  /* مهمة/موعد: بتروح التشغيل والأتمتة مع بعض */
  function addTask(t) {
    var title = String((t && t.title) || "").trim();
    if (!title) return null;
    var date = (t && t.date) || today();
    var apptList = appts();
    apptList.push({ date: date, title: title, done: false, from: (t && t.from) || "مشترك" });
    write(KEYS.appts, apptList);
    var rep = repeat();
    var exists = rep.some(function (r) { return String(r.title || "").trim() === title; });
    if (!exists) {
      rep.push({ title: title, every: (t && t.every) || "كل يوم", due: date, lastDone: "", from: "التشغيل" });
      write(KEYS.repeat, rep);
    }
    return { title: title, date: date };
  }

  /* أرقام الهَب: كلها محسوبة من البيانات الفعلية */
  function counts() {
    var inv = invoices();
    var exp = expenses();
    var it = items();
    var cust = customers();
    var ap = appts();
    var rep = repeat();
    var day = today();
    return {
      stock: it.length,
      stockLow: it.filter(function (x) { return num(x.qty) <= num(x.min || 0); }).length,
      books: inv.length,
      booksDue: inv.filter(function (x) { return !x.paid; }).length,
      booksTotal: inv.reduce(function (s, x) { return s + num(x.total); }, 0),
      expenses: exp.reduce(function (s, x) { return s + num(x.amount); }, 0),
      customers: cust.length,
      operations: ap.filter(function (x) { return !x.done; }).length,
      automation: rep.filter(function (r) { return r.due && r.due <= day && r.lastDone !== day; }).length,
      rules: rules().length
    };
  }

  function restoreAll(dump) {
    if (!dump || !dump.data) return false;
    var ok = true;
    Object.keys(dump.data).forEach(function (k) {
      try {
        if (root.CoreTenant) { if (root.CoreTenant.set(k, dump.data[k]) === false) ok = false; }
        else root.localStorage.setItem("core.tenant." + k, JSON.stringify(dump.data[k]));
      } catch (e) { ok = false; }
    });
    return ok;
  }

  try { migrate(); } catch (e) {}

  root.CoreData = {
    keys: KEYS,
    read: read,
    write: write,
    lastSave: function () { return LAST; },
    dumpAll: dumpAll,
    downloadBackup: downloadBackup,
    restoreAll: restoreAll,
    migrate: migrate,
    items: items,
    customers: customers,
    invoices: invoices,
    expenses: expenses,
    appts: appts,
    repeat: repeat,
    rules: rules,
    addCustomer: addCustomer,
    addInvoice: addInvoice,
    addExpense: addExpense,
    addTask: addTask,
    counts: counts,
    today: today
  };
})(window);
