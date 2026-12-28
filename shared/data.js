/* ============================================================
   البيانات المشتركة — CoreData (مصدر واحد)
   ------------------------------------------------------------
   قاعدة واحدة: البيانات بتتكتب وتتقرا من نفس المفاتيح اللي كل
   صفحات المنصة وأدواتها بتقراها:
   • stock.items.v1   → الأصناف
   • customers.v1     → العملاء
   • invoices.v1      → الفواتير
   • expenses.v1      → المصاريف
   • ops.appts        → المواعيد / المهام
   • auto.repeat      → المهام المتكررة
   • auto.rules       → المشروطات
   مفيش مرايا ومفيش بادئات. الترحيل من المفاتيح القديمة
   (core.tenant.* و t:<tenant>:*) بيحصل **مرة واحدة** بعلامة
   core.migrated.v1 وبعدها مفيش أي قراءة توافقية في المسار الساخن.
   ============================================================ */
(function (root) {
  "use strict";

  var KEYS = {
    items: "stock.items.v1",
    customers: "customers.v1",
    invoices: "invoices.v1",
    expenses: "expenses.v1",
    debts: "debts.v1",
    trash: "core.trash.v1",
    appts: "ops.appts",
    repeat: "auto.repeat",
    rules: "auto.rules"
  };

  var MIGRATED = "core.migrated.v1";
  var LAST = { ok: true, key: "", at: "", reason: "" };

  function rawGet(k) {
    try {
      var r = root.localStorage.getItem(k);
      return r == null ? null : JSON.parse(r);
    } catch (e) { return null; }
  }

  function rawSet(k, v) {
    try { root.localStorage.setItem(k, JSON.stringify(v)); return true; }
    catch (e) { return false; }
  }

  /* ---------- ترحيل مرة واحدة من المفاتيح القديمة ---------- */
  function legacyGet(k) {
    try {
      var a = root.localStorage.getItem("core.tenant." + k);
      if (a != null) return JSON.parse(a);
      for (var i = 0; i < root.localStorage.length; i += 1) {
        var key = root.localStorage.key(i);
        if (!key || key.indexOf("t:") !== 0) continue;
        var p1 = key.indexOf(":");
        var p2 = key.indexOf(":", p1 + 1);
        if (p2 < 0) continue;
        if (key.slice(p2 + 1) === k) {
          var b = root.localStorage.getItem(key);
          if (b != null) return JSON.parse(b);
        }
      }
    } catch (e) {}
    return null;
  }

  function migrateOnce() {
    try { if (root.localStorage.getItem(MIGRATED)) return false; } catch (e) { return false; }
    var moved = 0;
    Object.keys(KEYS).forEach(function (name) {
      var k = KEYS[name];
      var now = rawGet(k);
      var empty = now == null || (Array.isArray(now) && now.length === 0);
      if (!empty) return;
      var old = legacyGet(k);
      if (old != null && !(Array.isArray(old) && old.length === 0)) {
        if (rawSet(k, old)) moved += 1;
      }
    });
    try { root.localStorage.setItem(MIGRATED, new Date().toISOString()); } catch (e) {}
    return moved;
  }

  /* ---------- قراءة وكتابة: مكان واحد بس ---------- */
  function read(name, fallback) {
    var v = rawGet(name);
    return v == null ? fallback : v;
  }

  /* ---------- رسالة واضحة لو الحفظ فشل ---------- */
  function dumpAll() {
    var out = { at: new Date().toISOString(), data: {} };
    try {
      for (var i = 0; i < root.localStorage.length; i += 1) {
        var k = root.localStorage.key(i);
        if (!k || k === MIGRATED) continue;
        if (k.indexOf("t:") === 0 || k.indexOf("core.tenant.") === 0) continue;
        try { out.data[k] = JSON.parse(root.localStorage.getItem(k)); } catch (e) {}
      }
    } catch (e) {}
    return out;
  }

  function restoreAll(dump) {
    if (!dump || !dump.data) return false;
    var ok = true;
    Object.keys(dump.data).forEach(function (k) {
      if (!rawSet(k, dump.data[k])) ok = false;
      try {
        if (root.YC && root.YC.data && root.YC.data.canSync && root.YC.data.canSync(k)) root.YC.data.push(k, dump.data[k]);
      } catch (e) {}
    });
    return ok;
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
    b1.style.cssText = "border:0;border-radius:10px;padding:8px 12px;font:inherit;font-weight:800;background:#111111;color:#fff;cursor:pointer";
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
    /* معرّفات الصفوف بتتولد هنا قبل الحفظ، عشان الـAPI يمسك نفس الصف */
    try { if (root.YC && root.YC.data && root.YC.data.ensureIds) root.YC.data.ensureIds(value); } catch (e) {}
    var ok = rawSet(name, value);
    if (!ok) { fail(name, "التخزين في المتصفح ممتلئ"); return false; }
    /* الكتابة بتمشي على الـAPI كمان — من غير ما الشاشة تستنى */
    try { if (root.YC && root.YC.data && root.YC.data.canSync && root.YC.data.canSync(name)) root.YC.data.push(name, value); } catch (e) {}
    LAST = { ok: true, key: name, at: new Date().toISOString(), reason: "" };
    try { root.document.dispatchEvent(new CustomEvent("core:data", { detail: { key: name } })); } catch (e) {}
    return true;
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
  function debts() { return list("debts"); }
  function appts() { return list("appts"); }
  function repeat() { return list("repeat"); }
  function rules() { return list("rules"); }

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

  function addInvoice(inv) {
    var all = invoices();
    /* الكمية صفر تفضل صفر (مش تتحوّل ١)، والفلوس بتتحسب بالقروش */
    var qty = (inv.qty === undefined || inv.qty === null || inv.qty === "") ? 1 : num(inv.qty);
    var price = num(inv.price);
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
    /* حقول زيادة بتيجي من أدوات تانية (أداة المحل مثلًا): الرقم والعميل
       والجهاز والعطل والضمان وبنود الفاتورة — بتتحفظ زي ما هي في نفس الصف */
    ["client", "phone", "device", "fault", "warranty", "rows", "note"].forEach(function (k) {
      if (inv[k] === undefined || inv[k] === null || inv[k] === "") return;
      row[k] = inv[k];
    });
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

  function addExpense(e) {
    var all = expenses();
    var row = { name: String((e && e.name) || "").trim() || "مصروف", amount: num(e && e.amount), cat: String((e && e.cat) || "").trim(), date: (e && e.date) || today() };
    all.push(row);
    write(KEYS.expenses, all);
    return row;
  }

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

  /* تصليح مرة واحدة: اسم صنف بينتهي برقم مساوي للسعر المخزّن → الرقم يتشال من الاسم.
     مفيش حذف لأي صنف، وأي صف بيتغيّر بيتسجل قبل/بعد في CoreData.lastMigration. */
  var REPAIRED = "core.stock.repair.v1";
  var LAST_MIGRATION = [];
  function repairStockNames() {
    var log = [];
    try { if (root.localStorage.getItem(REPAIRED)) return log; } catch (e) { return log; }
    var list = items();
    list.forEach(function (item) {
      if (!item || typeof item.name !== "string") return;
      var m = item.name.match(/^(.*\S)\s+(\d+(?:\.\d+)?)$/);
      if (!m) return;
      var price = Number(item.price);
      if (!isFinite(price) || price === 0) return;
      if (Number(m[2]) !== price) return;
      var before = item.name;
      item.name = m[1].trim();
      log.push({ from: before, to: item.name, price: price });
    });
    if (log.length && write(KEYS.items, list) === false) {
      try { root.localStorage.setItem(REPAIRED, new Date().toISOString()); } catch (e) {}
      return [];
    }
    try { root.localStorage.setItem(REPAIRED, new Date().toISOString()); } catch (e) {}
    LAST_MIGRATION.length = 0;
    log.forEach(function (row) { LAST_MIGRATION.push(row); });
    if (log.length && typeof console !== "undefined" && console.log) console.log("تصليح أسماء المخزون:", log);
    return log;
  }

  /* سلة المهملات: أي حذف بيتحفظ هنا الأول، وينفع يترجع بضغطة */
  var TRASH_MAX = 50;
  function trashList() { return list("trash"); }
  function trashPush(type, item) {
    if (!item) return null;
    var rows = trashList();
    var entry = {
      id: "t" + Date.now() + Math.floor(Math.random() * 1000),
      type: type,
      at: new Date().toISOString(),
      item: item
    };
    rows.unshift(entry);
    write(KEYS.trash, rows.slice(0, TRASH_MAX));
    return entry;
  }
  function trashRemove(id) {
    var rows = trashList().filter(function (row) { return row.id !== id; });
    write(KEYS.trash, rows);
    return rows.length;
  }
  /* بيرجّع عنصر من السلة لنوعه (stock / customers / invoices / expenses) */
  function restoreTrash(id) {
    var rows = trashList();
    var entry = rows.filter(function (row) { return row.id === id; })[0];
    if (!entry) return null;
    var map = { stock: "items", customers: "customers", invoices: "invoices", expenses: "expenses", debts: "debts" };
    var name = map[entry.type];
    if (!name) return null;
    var items = list(name);
    items.push(entry.item);
    if (write(KEYS[name], items) === false) return null;
    trashRemove(id);
    return entry.item;
  }

  try { migrateOnce(); } catch (e) {}
  try { repairStockNames(); } catch (e) {}

  /* المزامنة مع الـAPI: نفس البيانات اللي في الكاش، من غير ما الشاشة تتغيّر */
  function syncNow() {
    try {
      if (root.YC && root.YC.data && root.YC.data.pullAll) return root.YC.data.pullAll(true);
    } catch (e) {}
    return Promise.resolve({ ok: false, error: "طبقة المزامنة مش متحمّلة" });
  }
  function apiStatus() {
    try {
      if (root.YC && root.YC.data && root.YC.data.status) return root.YC.data.status();
    } catch (e) {}
    return { ok: false, error: "طبقة المزامنة مش متحمّلة" };
  }

  root.CoreData = {
    keys: KEYS,
    read: read,
    write: write,
    syncNow: syncNow,
    apiStatus: apiStatus,
    lastSave: function () { return LAST; },
    dumpAll: dumpAll,
    restoreAll: restoreAll,
    downloadBackup: downloadBackup,
    migrate: migrateOnce,
    repairStockNames: repairStockNames,
    lastMigration: LAST_MIGRATION,
    items: items,
    customers: customers,
    invoices: invoices,
    expenses: expenses,
    debts: debts,
    trashList: trashList,
    trashPush: trashPush,
    trashRemove: trashRemove,
    restoreTrash: restoreTrash,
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
})(typeof window !== "undefined" ? window : globalThis);
