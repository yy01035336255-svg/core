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

  var KEYS = {
    items: "stock.items",
    customers: "books.customers",
    invoices: "books.invoices",
    expenses: "books.expenses",
    appts: "ops.appts",
    repeat: "auto.repeat",
    rules: "auto.rules"
  };

  function read(name, fallback) {
    try {
      if (root.CoreTenant) {
        var v = root.CoreTenant.get(name, null);
        return v == null ? fallback : v;
      }
      var raw = root.localStorage.getItem("core.tenant." + name) || root.localStorage.getItem(name);
      return raw == null ? fallback : JSON.parse(raw);
    } catch (e) { return fallback; }
  }
  function write(name, value) {
    try {
      if (root.CoreTenant) root.CoreTenant.set(name, value);
      else root.localStorage.setItem("core.tenant." + name, JSON.stringify(value));
    } catch (e) {}
    try {
      root.document.dispatchEvent(new CustomEvent("core:data", { detail: { key: name } }));
    } catch (e) {}
    return value;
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
    var qty = num(inv.qty) || 1;
    var price = num(inv.price);
    var total = num(inv.total) || qty * price;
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

  root.CoreData = {
    keys: KEYS,
    read: read,
    write: write,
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
