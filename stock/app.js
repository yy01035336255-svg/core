(function () {
  "use strict";
  function read(name, fallback) {
    try { var raw = CoreTenant.get(name, null); return raw == null ? fallback : raw; }
    catch (e) { return fallback; }
  }
  function write(name, value) { try { CoreTenant.set(name, value); } catch (e) {} }

  /* الأصناف: مصدر واحد = CoreData (مجموعة items في Firestore).
     لو CoreData مش متحمّل بنرجع للمفتاح القديم عشان الصفحة ماتقعش. */
  function items() {
    try { if (window.CoreData && CoreData.items) return CoreData.items(); } catch (e) {}
    return read("stock.items", []);
  }
  function setItems(list) {
    try { if (window.CoreData && CoreData.write) { CoreData.write("stock.items.v1", list); return; } } catch (e) {}
    write("stock.items", list);
  }
  /* ترحيل مرة واحدة: المفتاح القديم فيه أصناف والمجموعة فاضية → ننقلهم.
     بعد كده المفتاح القديم للقراءة بس (مفيش كتابة فيه تاني). */
  function migrateItems() {
    try {
      if (!window.CoreData || !CoreData.write || !CoreData.items) return 0;
      /* الترحيل مرة واحدة بس: من غير كده النسخة القديمة بترجّع الصفوف اللي اتمسحت */
      if (localStorage.getItem("core.legacy.done.stock.items.v1")) return 0;
      localStorage.setItem("core.legacy.done.stock.items.v1", "1");
      if (((JSON.parse(localStorage.getItem("core.api.state.v1") || "{}") || {})["items"] || {}).seeded) return 0;
      if (CoreData.items().length) return 0;
      var old = read("stock.items", []);
      if (old && old.length) { CoreData.write("stock.items.v1", old); return old.length; }
    } catch (e) {}
    return 0;
  }
  try { migrateItems(); } catch (e) {}
  function money(n) { return (Number(n) || 0).toLocaleString("ar-EG", { maximumFractionDigits: 2 }); }
  function esc(v) { return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  var LIMIT = "مجاني بلا حد · محلي";

  /* ---------- المخزون ---------- */
  function stockHtml() {
    var list = items();
    var low = list.filter(function (i) { return Number(i.qty) <= Number(i.min || 0); });
    var rows = list.map(function (item, index) {
      var isLow = Number(item.qty) <= Number(item.min || 0);
      return "<tr><td>" + esc(item.name) + "</td><td class='sk-num'>" + money(item.qty) + "</td><td class='sk-num'>" + money(item.min) + "</td>" +
        "<td>" + (isLow ? "<span class='sk-chip sk-chip--bad'>قرب يخلص</span>" : "<span class='sk-chip'>تمام</span>") + "</td>" +
        "<td><button class='sk-btn sk-btn--g sk-btn--sm' type='button' data-sk-del='" + index + "'>حذف</button></td></tr>";
    }).join("");
    return '<div class="sk-form"><input class="sk-in" id="sk-name" placeholder="اسم الصنف"><input class="sk-in sk-num" id="sk-qty" type="number" placeholder="الكمية"><input class="sk-in sk-num" id="sk-min" type="number" placeholder="الحد الأدنى"><button class="sk-btn" type="button" id="sk-add">أضف</button></div>' +
      (list.length ? '<div class="sk-scroll"><table class="sk-table"><thead><tr><th>الصنف</th><th>الكمية</th><th>الحد الأدنى</th><th>الحالة</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div>" : '<p class="sk-empty">مفيش أصناف — ضيف أول صنف.</p>') +
      (low.length ? '<p class="sk-hint">⚠️ ' + low.length + ' صنف عند الحد الأدنى أو أقل.</p>' : "");
  }
  function stockWire(rootEl, api) {
    var add = rootEl.querySelector("#sk-add");
    if (add) add.addEventListener("click", function () {
      var name = rootEl.querySelector("#sk-name").value.trim();
      if (!name) return;
      var list = items();
      list.push({ name: name, qty: Number(rootEl.querySelector("#sk-qty").value) || 0, min: Number(rootEl.querySelector("#sk-min").value) || 0 });
      setItems(list);
      api.rerender();
    });
    rootEl.querySelectorAll("[data-sk-del]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var list = items(); list.splice(Number(btn.getAttribute("data-sk-del")), 1); setItems(list);
        api.rerender();
      });
    });
  }

  /* ---------- كتالوج الأسعار ---------- */
  function catalogHtml() {
    var list = items().filter(function (i) { return i.price != null; });
    var rows = list.map(function (item) {
      return "<tr><td>" + esc(item.name) + "</td><td class='sk-num'>" + money(item.price) + "</td><td class='sk-num'>" + esc(item.unit || "—") + "</td></tr>";
    }).join("");
    return '<div class="sk-form"><input class="sk-in" id="sk-cat-name" placeholder="اسم الصنف"><input class="sk-in sk-num" id="sk-cat-price" type="number" placeholder="السعر"><input class="sk-in" id="sk-cat-unit" placeholder="الوحدة"><button class="sk-btn" type="button" id="sk-cat-add">أضف للسعر</button></div>' +
      (list.length ? '<div class="sk-scroll"><table class="sk-table"><thead><tr><th>الصنف</th><th>السعر</th><th>الوحدة</th></tr></thead><tbody>' + rows + "</tbody></table></div>" : '<p class="sk-empty">مفيش أسعار لسه.</p>');
  }
  function catalogWire(rootEl, api) {
    var catAdd = rootEl.querySelector("#sk-cat-add");
    if (catAdd) catAdd.addEventListener("click", function () {
      var name = rootEl.querySelector("#sk-cat-name").value.trim();
      if (!name) return;
      var list = items();
      var found = list.filter(function (i) { return i.name === name; })[0];
      var price = Number(rootEl.querySelector("#sk-cat-price").value) || 0;
      var unit = rootEl.querySelector("#sk-cat-unit").value.trim();
      if (found) { found.price = price; if (unit) found.unit = unit; }
      else list.push({ name: name, qty: 0, min: 0, price: price, unit: unit });
      setItems(list);
      api.rerender();
    });
  }

  /* ---------- أسعار الموردين ---------- */
  function suppliersHtml() {
    var list = read("stock.suppliers", []);
    var rows = list.map(function (row, index) {
      return "<tr><td>" + esc(row.item) + "</td><td>" + esc(row.supplier) + "</td><td class='sk-num'>" + money(row.price) + "</td>" +
        "<td><button class='sk-btn sk-btn--g sk-btn--sm' type='button' data-sup-del='" + index + "'>حذف</button></td></tr>";
    }).join("");
    var cheapest = {};
    list.forEach(function (row) {
      if (!cheapest[row.item] || Number(row.price) < Number(cheapest[row.item].price)) cheapest[row.item] = row;
    });
    var best = Object.keys(cheapest).map(function (key) {
      return "<li>" + esc(key) + " → <b>" + esc(cheapest[key].supplier) + "</b> بـ " + money(cheapest[key].price) + "</li>";
    }).join("");
    return '<div class="sk-form"><input class="sk-in" id="sk-sup-item" placeholder="الصنف"><input class="sk-in" id="sk-sup-name" placeholder="المورد"><input class="sk-in sk-num" id="sk-sup-price" type="number" placeholder="السعر"><button class="sk-btn" type="button" id="sk-sup-add">أضف</button></div>' +
      (list.length ? '<div class="sk-scroll"><table class="sk-table"><thead><tr><th>الصنف</th><th>المورد</th><th>السعر</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div>" : '<p class="sk-empty">ضيف أسعار من موردينك وقارن.</p>') +
      (best ? '<p class="sk-hint">الأرخص لكل صنف:</p><ul class="sk-hint">' + best + "</ul>" : "");
  }
  function suppliersWire(rootEl, api) {
    var supAdd = rootEl.querySelector("#sk-sup-add");
    if (supAdd) supAdd.addEventListener("click", function () {
      var item = rootEl.querySelector("#sk-sup-item").value.trim();
      var supplier = rootEl.querySelector("#sk-sup-name").value.trim();
      if (!item || !supplier) return;
      var list = read("stock.suppliers", []);
      list.push({ item: item, supplier: supplier, price: Number(rootEl.querySelector("#sk-sup-price").value) || 0 });
      write("stock.suppliers", list);
      api.rerender();
    });
    rootEl.querySelectorAll("[data-sup-del]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var list = read("stock.suppliers", []); list.splice(Number(btn.getAttribute("data-sup-del")), 1); write("stock.suppliers", list);
        api.rerender();
      });
    });
  }

  /* ---------- الخصومات ---------- */
  function discountHtml() {
    var saved = read("stock.discount", { total: 0, pct: 0, flat: 0 });
    return '<div class="sk-form"><input class="sk-in sk-num" id="sk-d-total" type="number" placeholder="الإجمالي" value="' + saved.total + '"><input class="sk-in sk-num" id="sk-d-pct" type="number" placeholder="خصم %" value="' + saved.pct + '"><input class="sk-in sk-num" id="sk-d-flat" type="number" placeholder="خصم مبلغ" value="' + saved.flat + '"><button class="sk-btn" type="button" id="sk-d-calc">احسب</button></div>' +
      '<div class="sk-out" id="sk-d-out">—</div><p class="sk-hint">النسبة والمبلغ بيتحسبوا مع بعض، والناتج بيتحفظ في المتصفح.</p>';
  }
  function discountWire(rootEl) {
    function calc() {
      var total = Number(rootEl.querySelector("#sk-d-total").value) || 0;
      var pct = Number(rootEl.querySelector("#sk-d-pct").value) || 0;
      var flat = Number(rootEl.querySelector("#sk-d-flat").value) || 0;
      var afterPct = total - (total * pct / 100);
      var final = Math.max(0, afterPct - flat);
      write("stock.discount", { total: total, pct: pct, flat: flat });
      rootEl.querySelector("#sk-d-out").textContent = "بعد الخصم: " + money(final) + " — وفّرت " + money(total - final);
    }
    rootEl.querySelector("#sk-d-calc").addEventListener("click", calc);
    calc();
  }

  /* ---------- حاسبة التكاليف ---------- */
  function costHtml() {
    var saved = read("stock.cost", { cost: 0, extra: 0, margin: 30 });
    return '<div class="sk-form"><input class="sk-in sk-num" id="sk-c-cost" type="number" placeholder="سعر التكلفة" value="' + saved.cost + '"><input class="sk-in sk-num" id="sk-c-extra" type="number" placeholder="مصاريف إضافية" value="' + saved.extra + '"><input class="sk-in sk-num" id="sk-c-margin" type="number" placeholder="هامش %" value="' + saved.margin + '"><button class="sk-btn" type="button" id="sk-c-calc">احسب</button></div>' +
      '<div class="sk-out" id="sk-c-out">—</div><p class="sk-hint">سعر البيع = (التكلفة + الإضافات) ÷ (١ − الهامش).</p>';
  }
  function costWire(rootEl) {
    function calc() {
      var cost = Number(rootEl.querySelector("#sk-c-cost").value) || 0;
      var extra = Number(rootEl.querySelector("#sk-c-extra").value) || 0;
      var margin = Number(rootEl.querySelector("#sk-c-margin").value) || 0;
      var base = cost + extra;
      var price = margin >= 100 ? base : base / (1 - margin / 100);
      write("stock.cost", { cost: cost, extra: extra, margin: margin });
      rootEl.querySelector("#sk-c-out").textContent = "سعر البيع المقترح: " + money(price) + " — الربح " + money(price - base);
    }
    rootEl.querySelector("#sk-c-calc").addEventListener("click", calc);
    calc();
  }

  /* ---------- فاتورة بيع → بتروح الحسابات وتنقص من المخزون ---------- */
  function invHtml() {
    var its = (window.CoreData ? CoreData.items() : items()).map(function (i) { return '<option value="' + esc(i.name) + '">' + esc(i.name) + '</option>'; }).join("");
    var noItems = !its;
    return '<div class="sk-form"><input class="sk-in" id="st-i-cust" placeholder="العميل"><select class="sk-in" id="st-i-item">' + (its || '<option value="">مفيش أصناف</option>') + '</select>' +
      '<input class="sk-in" id="st-i-qty" type="number" placeholder="الكمية" value="1"><input class="sk-in" id="st-i-price" type="number" placeholder="سعر الوحدة">' +
      '<button class="sk-btn" type="button" id="st-i-add"' + (noItems ? ' disabled aria-disabled="true" style="opacity:.5;cursor:not-allowed"' : '') + '>اعمل فاتورة</button></div>' +
      (noItems ? '<p class="sk-hint" id="st-i-need">ضيف صنف الأول من تبويب «المخزون» — مفيش فاتورة بتتعمل من غير صنف.</p>' : '') +
      '<div id="st-i-out" class="sk-out"></div>';
  }
  function invWire(rootEl) {
    rootEl.querySelector("#st-i-add").addEventListener("click", function () {
      var out = rootEl.querySelector("#st-i-out");
      var cust = rootEl.querySelector("#st-i-cust").value.trim();
      var item = rootEl.querySelector("#st-i-item").value;
      var qty = Number(rootEl.querySelector("#st-i-qty").value) || 1;
      var price = Number(rootEl.querySelector("#st-i-price").value) || 0;
      if (!window.CoreData) { out.innerHTML = '<p class="sk-hint">طبقة البيانات المشتركة مش متحمّلة.</p>'; return; }
      if (!item) { out.innerHTML = '<p class="sk-hint">ضيف صنف الأول — مفيش فاتورة بتتعمل من غير صنف.</p>'; return; }
      var row = CoreData.addInvoice({ customer: cust, item: item, qty: qty, price: price, fromStock: true, source: "المخزون" });
      out.innerHTML = '<p class="sk-hint">اتعملت فاتورة رقم ' + esc(row.number) + ' لـ' + esc(row.customer || "عميل") + ' بإجمالي ' + money(row.total) + ' — ظاهرة دلوقتي في الحسابات، والكمية نقصت من المخزون.</p>' +
        '<p class="sk-hint"><a href="../books/">افتح الحسابات →</a></p>';
    });
  }

  var TOOLS = [
    { id: "invoice", icon: "🧾", name: "فاتورة بيع", desc: "تتعمل هنا، وتظهر في الحسابات، وتنقص من المخزون.", limit: "مجاني · مربوط بالحسابات", html: invHtml, wire: invWire },
    { id: "stock", icon: "📦", name: "المخزون", desc: "أصنافك وكمياتها والحد الأدنى لكل صنف.", limit: LIMIT, html: stockHtml, wire: stockWire },
    { id: "catalog", icon: "🏷", name: "كتالوج الأسعار", desc: "سعر بيع كل صنف والوحدة.", limit: LIMIT, html: catalogHtml, wire: catalogWire },
    { id: "suppliers", icon: "⚖️", name: "أسعار الموردين", desc: "قارن أسعار الموردين واعرف الأرخص.", limit: LIMIT, html: suppliersHtml, wire: suppliersWire },
    { id: "discount", icon: "🎁", name: "الخصومات", desc: "احسب الخصم بالنسبة والمبلغ مع بعض.", limit: LIMIT, html: discountHtml, wire: discountWire },
    { id: "cost", icon: "🧮", name: "حاسبة التكاليف", desc: "سعر البيع المناسب لهامش الربح.", limit: LIMIT, html: costHtml, wire: costWire },
    { id: "product", name: "بحث عن منتج", icon: "🔎", desc: "دوّر على منتج بالباركود أو الاسم في قاعدة Open Food Facts.", limit: "مجاني · بدون مفتاح · ١٠ طلبات بحث/دقيقة", daily: 0, api: true,
      fields: [{ id: "q", label: "باركود أو اسم المنتج", placeholder: "3017620422003 أو nutella" }],
      run: function (v) {
        var q = String(v.q || "").trim();
        if (!q) return "اكتب باركود أو اسم منتج.";
        var isCode = /^\d{6,14}$/.test(q);
        var url = isCode
          ? "https://world.openfoodfacts.org/api/v2/product/" + q + ".json"
          : "https://world.openfoodfacts.org/api/v2/search?search_terms=" + encodeURIComponent(q) + "&page_size=5&fields=product_name,brands,quantity,nutriscore_grade";
        return fetch(url, { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("الخدمة ردّت بـ " + r.status); return r.json(); }).then(function (j) {
          if (isCode) {
            if (!j.product) throw new Error("مفيش منتج بالباركود ده.");
            var p = j.product;
            return "المنتج: " + (p.product_name || "بدون اسم") + "\nالماركة: " + (p.brands || "—") + "\nالكمية: " + (p.quantity || "—") + "\nالتقييم الغذائي: " + ((p.nutriscore_grade || "—") + "").toUpperCase();
          }
          var list = (j.products || []).map(function (p) { return "• " + (p.product_name || "بدون اسم") + " — " + (p.brands || "") + " — " + (p.quantity || ""); });
          return list.length ? "أقرب نتايج:\n" + list.join("\n") : "مفيش نتايج.";
        });
      } }
  ];

  CoreToolkit.mountPage({
    site: "stock",
    title: "المخزون والبيع",
    note: "كل أداة شاشتها لوحدها، ومعاها تشغيل وإيقاف، ونسخ وحذف لصاحب الصلاحية، والليميت مكتوب على كل أداة.",
    tools: TOOLS
  });

  if (window.CoreShell) CoreShell.mount({ name: "المخزون والبيع", logo: "../shared/logo.svg", hub: "../hub/" });
  if (window.CoreSkills) CoreSkills.register({ id: "stock", name: "المخزون والبيع", icon: "📦", href: "../stock/", group: "المخزون والبيع" });
})();
