(function () {
  "use strict";
  var LIMIT = "مجاني بلا حد · محلي";

  /* الكيانات (فواتير/عملاء/ديون/مصاريف) مصدرها الوحيد CoreData،
     والمفاتيح القديمة (books.*) بتتقرا مرة واحدة للترحيل وبعدها للقراءة بس. */
  var CORE = { "books.invoices": "invoices.v1", "books.customers": "customers.v1", "books.debts": "debts.v1", "books.expenses": "expenses.v1" };
  function coreKey(name) { return CORE[name] || null; }
  function read(name, fallback) {
    var ck = coreKey(name);
    if (ck) { try { var cv = CoreData.read(ck, null); if (cv != null) return cv; } catch (e) {} }
    try { var v = CoreTenant.get(name, null); return v == null ? fallback : v; } catch (e) { return fallback; }
  }
  function write(name, value) {
    var ck = coreKey(name);
    if (ck) { try { if (window.CoreData && CoreData.write) { CoreData.write(ck, value); return; } } catch (e) {} }
    try { CoreTenant.set(name, value); } catch (e) {}
  }
  /* ترحيل مرة واحدة لكل كيان: المجموعة فاضية والمفتاح القديم فيه بيانات */
  function migrateToCore() {
    try {
      if (!window.CoreData || !CoreData.write || !CoreData.read) return;
      Object.keys(CORE).forEach(function (oldKey) {
        var ck = CORE[oldKey];
        /* الترحيل مرة واحدة بس: من غير كده النسخة القديمة بترجّع الصفوف اللي اتمسحت */
        var flag = "core.legacy.done." + ck;
        if (localStorage.getItem(flag)) return;
        localStorage.setItem(flag, "1");
        var col = ck.replace(".v1", "");
        if (((JSON.parse(localStorage.getItem("core.api.state.v1") || "{}") || {})[col] || {}).seeded) return;
        var now = CoreData.read(ck, null);
        if (now && now.length) return;
        var old = CoreTenant.get(oldKey, null);
        if (old && old.length) CoreData.write(ck, old);
      });
    } catch (e) {}
  }
  try { migrateToCore(); } catch (e) {}
  function money(n) { return (Number(n) || 0).toLocaleString("ar-EG", { maximumFractionDigits: 2 }); }
  function esc(v) { return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function today() { return new Date().toISOString().slice(0, 10); }
  function month() { return new Date().toISOString().slice(0, 7); }

  /* ---------- الفواتير ---------- */
  function invoicesHtml() {
    var list = read("books.invoices", []);
    var rows = list.map(function (inv, index) {
      return "<tr><td>" + esc(inv.number) + "</td><td>" + esc(inv.customer) + "</td><td>" + esc(inv.date) + "</td>" +
        "<td class='bk-num'>" + money(inv.total) + "</td>" +
        "<td>" + (inv.paid ? "<span class='bk-chip'>مدفوعة</span>" : "<span class='bk-chip bk-chip--bad'>غير مدفوعة</span>") + "</td>" +
        "<td><button class='bk-btn bk-btn--g bk-btn--sm' type='button' data-pay='" + index + "'>" + (inv.paid ? "رجّع" : "دفعت") + "</button> " +
        "<button class='bk-btn bk-btn--g bk-btn--sm' type='button' data-invdel='" + index + "'>حذف</button></td></tr>";
    }).join("");
    var total = list.reduce(function (sum, inv) { return sum + Number(inv.total || 0); }, 0);
    var unpaid = list.filter(function (inv) { return !inv.paid; }).reduce(function (sum, inv) { return sum + Number(inv.total || 0); }, 0);
    return '<div class="bk-form"><input class="bk-in" id="bk-inv-no" placeholder="رقم الفاتورة"><input class="bk-in" id="bk-inv-cust" placeholder="العميل"><input class="bk-in" id="bk-inv-date" type="date" value="' + today() + '"><input class="bk-in" id="bk-inv-total" type="number" placeholder="الإجمالي"></div>' +
      '<div class="bk-form"><input class="bk-in" id="bk-inv-item" placeholder="الصنف / البيان"><input class="bk-in" id="bk-inv-qty" type="number" placeholder="الكمية"><input class="bk-in" id="bk-inv-price" type="number" placeholder="سعر الوحدة"><button class="bk-btn" type="button" id="bk-inv-add">أضف فاتورة</button></div>' +
      (list.length ? '<div class="bk-scroll"><table class="bk-table"><thead><tr><th>رقم</th><th>العميل</th><th>التاريخ</th><th>الإجمالي</th><th>الحالة</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div>" : '<p class="bk-empty">مفيش فواتير لسه.</p>') +
      '<p class="bk-hint">إجمالي الفواتير: ' + money(total) + ' — غير مدفوع: ' + money(unpaid) + '</p>';
  }

  /* ---------- سجل العملاء ---------- */
  function customersHtml() {
    var list = read("books.customers", []);
    var invoices = read("books.invoices", []);
    var rows = list.map(function (c, index) {
      var total = invoices.filter(function (inv) { return inv.customer === c.name; })
        .reduce(function (sum, inv) { return sum + Number(inv.total || 0); }, 0);
      return "<tr><td>" + esc(c.name) + "</td><td>" + esc(c.phone || "—") + "</td><td class='bk-num'>" + money(total) + "</td>" +
        "<td>" + esc(c.note || "") + "</td>" +
        "<td><button class='bk-btn bk-btn--g bk-btn--sm' type='button' data-cdel='" + index + "'>حذف</button></td></tr>";
    }).join("");
    return '<div class="bk-form"><input class="bk-in" id="bk-c-name" placeholder="الاسم"><input class="bk-in" id="bk-c-phone" placeholder="الموبايل"><input class="bk-in" id="bk-c-note" placeholder="ملاحظات"><button class="bk-btn" type="button" id="bk-c-add">أضف عميل</button></div>' +
      (list.length ? '<div class="bk-scroll"><table class="bk-table"><thead><tr><th>الاسم</th><th>الموبايل</th><th>إجمالي مبيعاته</th><th>ملاحظات</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div>" : '<p class="bk-empty">مفيش عملاء لسه.</p>') +
      '<p class="bk-hint">إجمالي المبيعات لكل عميل بيتحسب من الفواتير اللي باسمه.</p>';
  }

  /* ---------- دفتر الديون ---------- */
  function debtsHtml() {
    var list = read("books.debts", []);
    var rows = list.map(function (d, index) {
      var left = Number(d.amount || 0) - Number(d.paid || 0);
      return "<tr><td>" + esc(d.who) + "</td><td>" + esc(d.dir) + "</td><td class='bk-num'>" + money(d.amount) + "</td>" +
        "<td class='bk-num'>" + money(d.paid) + "</td><td class='bk-num'>" + money(left) + "</td>" +
        "<td><button class='bk-btn bk-btn--g bk-btn--sm' type='button' data-dpay='" + index + "'>سدّد ١٠٠</button> " +
        "<button class='bk-btn bk-btn--g bk-btn--sm' type='button' data-ddel='" + index + "'>حذف</button></td></tr>";
    }).join("");
    var mine = list.filter(function (d) { return d.dir === "ليّا"; }).reduce(function (s, d) { return s + (Number(d.amount) - Number(d.paid || 0)); }, 0);
    var onMe = list.filter(function (d) { return d.dir === "عليّا"; }).reduce(function (s, d) { return s + (Number(d.amount) - Number(d.paid || 0)); }, 0);
    return '<div class="bk-form"><input class="bk-in" id="bk-d-who" placeholder="الاسم"><select class="bk-in" id="bk-d-dir"><option>ليّا</option><option>عليّا</option></select><input class="bk-in" id="bk-d-amount" type="number" placeholder="المبلغ"><button class="bk-btn" type="button" id="bk-d-add">أضف</button></div>' +
      (list.length ? '<div class="bk-scroll"><table class="bk-table"><thead><tr><th>الاسم</th><th>الاتجاه</th><th>المبلغ</th><th>اتسدد</th><th>المتبقي</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div>" : '<p class="bk-empty">مفيش ديون مسجلة.</p>') +
      '<p class="bk-hint">ليّا: ' + money(mine) + ' — عليّا: ' + money(onMe) + '</p>';
  }

  /* ---------- حاسبة الأقساط ---------- */
  function installmentsHtml() {
    var saved = read("books.inst", { amount: 0, down: 0, months: 12, rate: 0 });
    return '<div class="bk-form"><input class="bk-in" id="bk-i-amount" type="number" placeholder="المبلغ" value="' + saved.amount + '">' +
      '<input class="bk-in" id="bk-i-down" type="number" placeholder="المقدم" value="' + saved.down + '">' +
      '<input class="bk-in" id="bk-i-months" type="number" placeholder="عدد الشهور" value="' + saved.months + '">' +
      '<input class="bk-in" id="bk-i-rate" type="number" placeholder="فايدة % سنوي" value="' + saved.rate + '"></div>' +
      '<button class="bk-btn" type="button" id="bk-i-calc">احسب القسط</button>' +
      '<div class="bk-out" id="bk-i-out">—</div><p class="bk-hint" id="bk-i-note"></p>';
  }

  /* ---------- المصاريف ---------- */
  function expensesHtml() {
    var list = read("books.expenses", []);
    var m = month();
    var thisMonth = list.filter(function (e) { return String(e.date || "").slice(0, 7) === m; });
    var sum = thisMonth.reduce(function (s, e) { return s + Number(e.amount || 0); }, 0);
    var rows = list.map(function (e, index) {
      return "<tr><td>" + esc(e.name) + "</td><td>" + esc(e.cat || "—") + "</td><td class='bk-num'>" + money(e.amount) + "</td><td>" + esc(e.date) + "</td>" +
        "<td><button class='bk-btn bk-btn--g bk-btn--sm' type='button' data-edel='" + index + "'>حذف</button></td></tr>";
    }).join("");
    return '<p class="bk-hint">مصاريف الشهر (' + m + '): <b>' + money(sum) + '</b></p>' +
      '<div class="bk-form"><input class="bk-in" id="bk-e-name" placeholder="البند"><input class="bk-in" id="bk-e-amount" type="number" placeholder="المبلغ"><input class="bk-in" id="bk-e-cat" placeholder="التصنيف"><input class="bk-in" id="bk-e-date" type="date" value="' + today() + '"></div>' +
      '<button class="bk-btn" type="button" id="bk-e-add">أضف مصروف</button>' +
      (list.length ? '<div class="bk-scroll"><table class="bk-table" style="margin-top:10px"><thead><tr><th>البند</th><th>التصنيف</th><th>المبلغ</th><th>التاريخ</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div>" : '<p class="bk-empty">مفيش مصاريف لسه.</p>');
  }

  /* ---------- ميزانية الشهر ---------- */
  function budgetHtml() {
    var saved = read("books.budget", { income: 0 });
    var list = read("books.expenses", []);
    var m = month();
    var spent = list.filter(function (e) { return String(e.date || "").slice(0, 7) === m; }).reduce(function (s, e) { return s + Number(e.amount || 0); }, 0);
    var left = Number(saved.income || 0) - spent;
    return '<div class="bk-form"><input class="bk-in" id="bk-b-income" type="number" placeholder="الدخل" value="' + saved.income + '"><button class="bk-btn" type="button" id="bk-b-save">احفظ</button></div>' +
      '<div class="bk-out" id="bk-b-out">' + (left >= 0 ? "باقي: " + money(left) : "تجاوزت الميزانية بـ " + money(Math.abs(left))) + '</div>' +
      '<p class="bk-hint">المصاريف مسحوبة من أداة المصاريف لشهر ' + m + ' — مصروف: ' + money(spent) + ' من دخل ' + money(saved.income) + '.</p>';
  }

  /* ---------- ربط الأزرار ---------- */
  function wire(rootEl, api) {
    function on(id, fn) { var el = rootEl.querySelector("#" + id); if (el) el.addEventListener("click", fn); }
    function each(sel, fn) { rootEl.querySelectorAll(sel).forEach(function (b) { b.addEventListener("click", fn.bind(null, b)); }); }
    function val(id) { var el = rootEl.querySelector("#" + id); return el ? el.value : ""; }

    on("bk-inv-add", function () {
      var qty = Number(val("bk-inv-qty")) || 1;
      var price = Number(val("bk-inv-price")) || 0;
      var typed = Number(val("bk-inv-total")) || 0;
      var total = typed || qty * price;
      var list = read("books.invoices", []);
      list.push({
        number: String(val("bk-inv-no")).trim() || String(list.length + 1),
        customer: String(val("bk-inv-cust")).trim(),
        date: val("bk-inv-date") || today(),
        item: String(val("bk-inv-item")).trim(),
        qty: qty, price: price, total: total, paid: false
      });
      write("books.invoices", list);
      api.rerender();
    });
    each("[data-pay]", function (b) {
      var list = read("books.invoices", []);
      var i = Number(b.getAttribute("data-pay"));
      list[i].paid = !list[i].paid;
      write("books.invoices", list);
      api.rerender();
    });
    each("[data-invdel]", function (b) {
      var list = read("books.invoices", []);
      list.splice(Number(b.getAttribute("data-invdel")), 1);
      write("books.invoices", list);
      api.rerender();
    });
    on("bk-c-add", function () {
      var name = String(val("bk-c-name")).trim();
      if (!name) return;
      var list = read("books.customers", []);
      list.push({ name: name, phone: String(val("bk-c-phone")).trim(), note: String(val("bk-c-note")).trim() });
      write("books.customers", list);
      api.rerender();
    });
    each("[data-cdel]", function (b) {
      var list = read("books.customers", []);
      list.splice(Number(b.getAttribute("data-cdel")), 1);
      write("books.customers", list);
      api.rerender();
    });
    on("bk-d-add", function () {
      var who = String(val("bk-d-who")).trim();
      if (!who) return;
      var list = read("books.debts", []);
      list.push({ who: who, dir: val("bk-d-dir"), amount: Number(val("bk-d-amount")) || 0, paid: 0 });
      write("books.debts", list);
      api.rerender();
    });
    each("[data-dpay]", function (b) {
      var list = read("books.debts", []);
      var i = Number(b.getAttribute("data-dpay"));
      var left = Number(list[i].amount || 0) - Number(list[i].paid || 0);
      list[i].paid = Number(list[i].paid || 0) + Math.min(100, Math.max(0, left));
      write("books.debts", list);
      api.rerender();
    });
    each("[data-ddel]", function (b) {
      var list = read("books.debts", []);
      list.splice(Number(b.getAttribute("data-ddel")), 1);
      write("books.debts", list);
      api.rerender();
    });
    on("bk-i-calc", function () { calcInstallments(rootEl); });
    if (rootEl.querySelector("#bk-i-calc")) calcInstallments(rootEl);
    on("bk-e-add", function () {
      var name = String(val("bk-e-name")).trim();
      if (!name) return;
      var list = read("books.expenses", []);
      list.push({ name: name, amount: Number(val("bk-e-amount")) || 0, cat: String(val("bk-e-cat")).trim(), date: val("bk-e-date") || today() });
      write("books.expenses", list);
      api.rerender();
    });
    each("[data-edel]", function (b) {
      var list = read("books.expenses", []);
      list.splice(Number(b.getAttribute("data-edel")), 1);
      write("books.expenses", list);
      api.rerender();
    });
    on("bk-b-save", function () {
      write("books.budget", { income: Number(val("bk-b-income")) || 0 });
      api.rerender();
    });
  }

  function calcInstallments(rootEl) {
    function num(id) { var el = rootEl.querySelector("#" + id); return Number(el ? el.value : 0) || 0; }
    var amount = num("bk-i-amount");
    var down = num("bk-i-down");
    var months = num("bk-i-months") || 12;
    var rate = num("bk-i-rate");
    var principal = Math.max(0, amount - down);
    var years = months / 12;
    var interest = principal * (rate / 100) * years;
    var total = principal + interest;
    var monthly = months > 0 ? total / months : 0;
    write("books.inst", { amount: amount, down: down, months: months, rate: rate });
    var out = rootEl.querySelector("#bk-i-out");
    if (out) out.textContent = "القسط الشهري: " + money(monthly) + " — الإجمالي: " + money(total);
    var note = rootEl.querySelector("#bk-i-note");
    if (note) note.textContent = "المبلغ الممول " + money(principal) + " + فايدة " + money(interest) + " على " + months + " شهر.";
  }

  var TOOLS = [
    { id: "invoices", icon: "🧾", name: "الفواتير", desc: "سجّل فواتيرك، علّم المدفوع، وشوف المتأخر.", limit: LIMIT, html: invoicesHtml, wire: wire },
    { id: "customers", icon: "👥", name: "سجل العملاء", desc: "عملاءك وإجمالي مبيعات كل واحد فيهم.", limit: LIMIT, html: customersHtml, wire: wire },
    { id: "debts", icon: "📕", name: "دفتر الديون", desc: "مين ليه عندك ومين عليك، والتسديد خطوة بخطوة.", limit: LIMIT, html: debtsHtml, wire: wire },
    { id: "installments", icon: "💳", name: "حاسبة الأقساط", desc: "القسط الشهري بفايدة بسيطة.", limit: LIMIT, html: installmentsHtml, wire: wire },
    { id: "expenses", icon: "🧾", name: "المصاريف", desc: "مصاريف الشهر بند بند وتصنيفها.", limit: LIMIT, html: expensesHtml, wire: wire },
    { id: "budget", icon: "🧮", name: "ميزانية الشهر", desc: "دخلك مقابل مصاريف الشهر — باقي ولا تجاوزت.", limit: LIMIT, html: budgetHtml, wire: wire },
    { id: "fx", name: "سعر الصرف", icon: "💱", desc: "سعر الجنيه مقابل العملات — بيتحدّث يوميًا.", limit: "مجاني · بدون مفتاح · بيتحدّث يوميًا", daily: 0, api: true,
      fields: [{ id: "to", label: "العملة", placeholder: "USD أو EUR أو SAR" }],
      run: function (v) {
        var to = String(v.to || "USD").trim().toUpperCase();
        return fetch("https://open.er-api.com/v6/latest/EGP", { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("الخدمة ردّت بـ " + r.status); return r.json(); }).then(function (j) {
          if (!j.rates) throw new Error("مفيش أسعار راجعة.");
          if (!j.rates[to]) throw new Error("العملة " + to + " مش موجودة. جرّب USD أو EUR أو SAR.");
          var rate = j.rates[to];
          return "١ جنيه مصري = " + rate.toFixed(4) + " " + to + "\n١ " + to + " = " + (1 / rate).toFixed(2) + " جنيه مصري\n\n— المصدر: open.er-api.com (مجاني بدون مفتاح، بيتحدّث يوميًا).";
        });
      } }
  ];

  CoreToolkit.mountPage({
    site: "books",
    title: "الحسابات",
    note: "كل أداة شاشتها لوحدها، ومعاها تشغيل وإيقاف، ونسخ وحذف لصاحب الصلاحية، والليميت مكتوب على كل أداة.",
    tools: TOOLS
  });

  if (window.CoreShell) CoreShell.mount({ name: "الحسابات", logo: "../shared/logo.svg", hub: "../hub/" });
  if (window.CoreSkills) CoreSkills.register({ id: "books", name: "الحسابات", icon: "🧾", href: "../books/", group: "الحسابات" });
})();
