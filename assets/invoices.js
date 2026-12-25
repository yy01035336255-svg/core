/* ============================================================
   مستر يوسف — مولّد الفواتير (v3.77.0)
   ------------------------------------------------------------
   فاتورة ببنود، خصم، وضريبة اختيارية، وطباعة/حفظ PDF من المتصفح.
   كل حاجة على الجهاز: مفيش نت، مفيش حساب، مفيش مفتاح.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;
  var KEY = "invoices.v1";

  function fmt(value) {
    var n = Number(value) || 0;
    var rounded = Math.round(n * 100) / 100;
    try { return rounded.toLocaleString("ar-EG", { maximumFractionDigits: 2 }); }
    catch (error) { return String(rounded); }
  }

  /* أي نص جاي من المستخدم بيتعمله escape قبل ما يدخل HTML */
  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function arNum(value) {
    return String(value).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[Number(d)]; });
  }

  function load() {
    try {
      var parsed = JSON.parse(store.get(KEY, "[]"));
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) { return []; }
  }

  function save(list) { store.set(KEY, JSON.stringify(list.slice(0, 80))); }

  function today() {
    try { return new Date().toLocaleDateString("ar-EG"); }
    catch (error) { return new Date().toISOString().slice(0, 10); }
  }

  function nextNumber(list) {
    var max = 0;
    list.forEach(function (item) {
      var n = parseInt(String(item.number || "").replace(/\D/g, ""), 10);
      if (isFinite(n) && n > max) max = n;
    });
    return max + 1;
  }

  function readRows() {
    var rows = [];
    Array.prototype.forEach.call(document.querySelectorAll("#inv-rows .inv-row"), function (row) {
      var name = row.querySelector(".inv-item-name").value.trim();
      var qty = parseFloat(row.querySelector(".inv-item-qty").value) || 0;
      var price = parseFloat(row.querySelector(".inv-item-price").value) || 0;
      if (!name && !qty && !price) return;
      rows.push({ name: name || "بند", qty: qty || 1, price: price });
    });
    return rows;
  }

  function round2(n) { return Math.round(n * 100) / 100; }

  function compute(rows, discountPercent, taxPercent) {
    var subtotal = rows.reduce(function (sum, row) { return sum + row.qty * row.price; }, 0);
    var discount = subtotal * (Math.min(Math.max(discountPercent || 0, 0), 100) / 100);
    var afterDiscount = subtotal - discount;
    var tax = afterDiscount * (Math.min(Math.max(taxPercent || 0, 0), 100) / 100);
    return {
      subtotal: round2(subtotal),
      discount: round2(discount),
      tax: round2(tax),
      total: round2(afterDiscount + tax)
    };
  }

  function setStatus(text, tone) {
    var el = $("inv-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  function addRow(values) {
    var box = $("inv-rows");
    if (!box) return;
    var row = document.createElement("div");
    row.className = "inv-row";
    row.innerHTML = "<input class='inv-item-name' type='text' placeholder='البند' aria-label='البند'>" +
      "<input class='inv-item-qty' type='number' inputmode='decimal' placeholder='كمية' aria-label='الكمية'>" +
      "<input class='inv-item-price' type='number' inputmode='decimal' placeholder='سعر' aria-label='السعر'>" +
      "<button class='mini danger inv-row-del' type='button'>✕</button>";
    var data = values || {};
    row.querySelector(".inv-item-name").value = data.name || "";
    row.querySelector(".inv-item-qty").value = data.qty || 1;
    row.querySelector(".inv-item-price").value = data.price || "";
    row.querySelector(".inv-row-del").addEventListener("click", function () {
      row.remove();
      refreshTotal();
    });
    box.appendChild(row);
  }

  function refreshTotal() {
    var rows = readRows();
    var discount = parseFloat(($("inv-discount") || {}).value) || 0;
    var tax = parseFloat(($("inv-tax") || {}).value) || 0;
    var result = compute(rows, discount, tax);
    var box = $("inv-total");
    if (box) {
      box.innerHTML = "<span class='inv-total-line'>المجموع: " + fmt(result.subtotal) + " ج.م</span>" +
        (result.discount ? "<span class='inv-total-line'>الخصم: " + fmt(result.discount) + " ج.م</span>" : "") +
        (result.tax ? "<span class='inv-total-line'>الضريبة: " + fmt(result.tax) + " ج.م</span>" : "") +
        "<span class='inv-total-final'>الإجمالي: " + fmt(result.total) + " ج.م</span>";
    }
    return result;
  }

  /* مبيعات النهاردة: مجموع فواتير نفس اليوم */
  function salesToday(list) {
    var todayText = today();
    var rows = (list || load()).filter(function (item) { return String(item.date || "") === todayText; });
    var total = rows.reduce(function (sum, item) { return sum + (Number(item.total) || 0); }, 0);
    return { count: rows.length, total: Math.round(total * 100) / 100 };
  }

  /* زرار تراجع بعد حذف فاتورة */
  function showUndo(entry) {
    var status = $("inv-status");
    if (!status || !status.parentElement) return;
    var old = document.getElementById("inv-undo");
    if (old) old.remove();
    var btn = document.createElement("button");
    btn.id = "inv-undo";
    btn.type = "button";
    btn.className = "mini";
    btn.textContent = "تراجع";
    btn.style.marginInlineStart = "8px";
    btn.addEventListener("click", function () {
      var back = window.CoreData && window.CoreData.restoreTrash ? window.CoreData.restoreTrash(entry.id) : null;
      if (back) { renderList(); renderSalesToday(); setStatus("رجعت الفاتورة رقم " + arNum(back.number) + ".", "ok"); }
      else setStatus("مقدرتش أرجّعها — يمكن اتمسحت من السلة.", "bad");
      btn.remove();
    });
    status.parentElement.insertBefore(btn, status.nextSibling);
  }

  function renderSalesToday() {
    var box = $("inv-total");
    if (!box || !box.parentElement) return;
    var line = $("inv-sales-today");
    if (!line) {
      line = document.createElement("p");
      line.id = "inv-sales-today";
      line.className = "hint";
      line.style.fontWeight = "800";
      box.parentElement.insertBefore(line, box.nextSibling);
    }
    var s = salesToday();
    line.textContent = s.count
      ? "مبيعات النهاردة: " + fmt(s.total) + " ج.م في " + arNum(s.count) + " فاتورة."
      : "مبيعات النهاردة: لسه مفيش فواتير النهاردة.";
  }

  function renderList() {
    var box = $("inv-list");
    if (!box) return;
    var list = load();
    box.innerHTML = "";
    if (!list.length) {
      var empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "لسه مفيش فواتير محفوظة.";
      box.appendChild(empty);
      return;
    }
    list.forEach(function (item, index) {
      var row = document.createElement("div");
      row.className = "price-row";
      var main = document.createElement("div");
      main.className = "price-main";
      var name = document.createElement("span");
      name.className = "price-name";
      name.textContent = "فاتورة " + arNum(item.number) + " — " + (item.client || "من غير اسم");
      var meta = document.createElement("span");
      meta.className = "price-meta";
      meta.textContent = item.date + " · " + (item.rows ? item.rows.length : 0) + " بند";
      main.appendChild(name);
      main.appendChild(meta);
      var tag = document.createElement("span");
      tag.className = "price-tag";
      tag.textContent = fmt(item.total) + " ج.م" + (item.paid === false ? " · آجل" : "");
      var open = document.createElement("button");
      open.type = "button";
      open.className = "mini";
      open.textContent = "افتح";
      open.addEventListener("click", function () {
        if ($("inv-client")) $("inv-client").value = item.client || "";
        if ($("inv-discount")) $("inv-discount").value = item.discount || 0;
        if ($("inv-tax")) $("inv-tax").value = item.taxPercent || 0;
        var rowsBox = $("inv-rows");
        if (rowsBox) rowsBox.innerHTML = "";
        (item.rows || []).forEach(function (line) { addRow(line); });
        refreshTotal();
        setStatus("فتحت فاتورة " + arNum(item.number) + ".", "ok");
      });
      var del = document.createElement("button");
      del.type = "button";
      del.className = "mini danger";
      del.textContent = "احذف";
      del.addEventListener("click", function () {
        var next = load();
        var removed = next.splice(index, 1)[0];
        save(next);
        var entry = window.CoreData && window.CoreData.trashPush ? window.CoreData.trashPush("invoices", removed) : null;
        renderList();
        renderSalesToday();
        setStatus("اتمسحت الفاتورة.", "ok");
        if (entry) showUndo(entry);
      });
      row.appendChild(main);
      row.appendChild(tag);
      row.appendChild(open);
      row.appendChild(del);
      box.appendChild(row);
    });
  }

  /* بناء HTML الفاتورة للطباعة — كل نص مستخدم بيتعمله escape */
  function buildPrintHtml(rows, client, number, result) {
    return "<div class='inv-print'><h1>فاتورة " + esc(arNum(number)) + "</h1>" +
      "<p>التاريخ: " + esc(today()) + (client ? " · العميل: " + esc(client) : "") + "</p>" +
      "<table><thead><tr><th>البند</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead><tbody>" +
      rows.map(function (row) {
        return "<tr><td>" + esc(row.name) + "</td><td>" + fmt(row.qty) + "</td><td>" + fmt(row.price) + "</td><td>" + fmt(row.qty * row.price) + "</td></tr>";
      }).join("") +
      "</tbody></table><p class='inv-print-total'>الإجمالي: " + fmt(result.total) + " ج.م</p></div>";
  }

  /* دورة البيع: الفاتورة بتخصم من المخزون وبتتسجل على العميل في نفس الخطوة */
  function applySale(invoice) {
    var report = { stock: [], customer: null };
    var D = window.CoreData;
    if (!D || !invoice) return report;
    var items = D.items();
    var changed = false;
    (invoice.rows || []).forEach(function (row) {
      var name = String(row.name || "").trim();
      var qty = Number(row.qty) || 0;
      if (!name || !qty) return;
      var hit = items.filter(function (x) { return String(x.name || "").trim() === name; })[0];
      if (!hit) return;
      hit.qty = Math.round(((Number(hit.qty) || 0) - qty) * 100) / 100;
      changed = true;
      report.stock.push({ name: name, qty: hit.qty });
    });
    if (changed) D.write(D.keys.items, items);

    // الدفع: لو الفاتورة آجلة بتتحول دين على العميل في دفتر الديون
    var client = String(invoice.client || "").trim();
    if (client && invoice.paid === false) {
      var debts = D.debts ? D.debts() : [];
      debts.push({
        name: client,
        amount: Number(invoice.total) || 0,
        dir: "for",
        note: "فاتورة " + (invoice.number || ""),
        date: invoice.date || ""
      });
      D.write(D.keys.debts, debts);
      report.debt = { name: client, amount: Number(invoice.total) || 0 };
    }
    if (client) {
      var list = D.customers();
      var row = list.filter(function (c) { return String(c.name || "").trim() === client; })[0];
      if (!row) { row = { name: client, total: 0, invoices: 0 }; list.push(row); }
      row.total = Math.round(((Number(row.total) || 0) + (Number(invoice.total) || 0)) * 100) / 100;
      row.invoices = (Number(row.invoices) || 0) + 1;
      row.last = invoice.date || "";
      D.write(D.keys.customers, list);
      report.customer = row;
    }
    return report;
  }

  /* نص الفاتورة للواتساب — عربي بسيط وسطور واضحة */
  function invoiceText(rows, client, number, result) {
    var lines = ["*فاتورة " + arNum(number) + "*"];
    if (client) lines.push("العميل: " + client);
    lines.push("التاريخ: " + today());
    (rows || []).forEach(function (row) {
      lines.push("• " + row.name + " — " + fmt(row.qty) + " × " + fmt(row.price) + " = " + fmt((Number(row.qty) || 0) * (Number(row.price) || 0)) + " ج.م");
    });
    lines.push("الإجمالي: " + fmt(result.total) + " ج.م");
    return lines.join("\n");
  }

  function shareWhatsapp() {
    var list = load();
    var rows = readRows();
    if (!rows.length) { setStatus("ضيف بند واحد على الأقل الأول.", "bad"); return; }
    var result = refreshTotal();
    var client = ($("inv-client") || {}).value || "";
    var number = ($("inv-number") || {}).value || nextNumber(list);
    var text = invoiceText(rows, client, number, result);
    var url = "https://wa.me/?text=" + encodeURIComponent(text);
    try { window.open(url, "_blank", "noopener"); setStatus("فتحت واتساب بالفاتورة — اختار العميل وابعت.", "ok"); }
    catch (error) { setStatus("المتصفح منع فتح واتساب — انسخ النص وابعته.", "bad"); }
  }

  function printInvoice() {
    var list = load();
    var rows = readRows();
    if (!rows.length) { setStatus("ضيف بند واحد على الأقل الأول.", "bad"); return; }
    var result = refreshTotal();
    var client = ($("inv-client") || {}).value || "";
    var number = ($("inv-number") || {}).value || nextNumber(list);
    var box = $("inv-print");
    if (box) box.innerHTML = buildPrintHtml(rows, client, number, result);
    try { window.print(); } catch (error) { setStatus("الطباعة مش متاحة في المتصفح ده.", "bad"); }
  }

  /* خانة «مدفوعة» بتتضاف جوّه فورم الفاتورة من غير ما نلمس index.html */
  function paidBox() { return document.getElementById("inv-paid"); }
  function ensurePaidBox() {
    if (paidBox()) return paidBox();
    var client = $("inv-client");
    if (!client || !client.parentElement) return null;
    var wrap = document.createElement("label");
    wrap.className = "hint";
    wrap.style.cssText = "display:flex;align-items:center;gap:6px;font-weight:700";
    var box = document.createElement("input");
    box.type = "checkbox";
    box.id = "inv-paid";
    box.checked = true;
    wrap.appendChild(box);
    wrap.appendChild(document.createTextNode("مدفوعة دلوقتي (لو شيلت العلامة هتتحول دين على العميل)"));
    client.parentElement.appendChild(wrap);
    return box;
  }

  function init() {
    var addBtn = $("inv-add-row"), saveBtn = $("inv-save"), printBtn = $("inv-print-btn");
    if (!addBtn) return;
    if (!addBtn.dataset.bound) {
      addBtn.dataset.bound = "1";
      addBtn.addEventListener("click", function () { addRow(); refreshTotal(); });
      ["inv-discount", "inv-tax"].forEach(function (id) {
        var el = $(id);
        if (el) el.addEventListener("input", refreshTotal);
      });
      var rowsBox = $("inv-rows");
      if (rowsBox) rowsBox.addEventListener("input", refreshTotal);
      if (!rowsBox || !rowsBox.children.length) { addRow(); addRow(); }
    }
    if (saveBtn && !saveBtn.dataset.bound) {
      saveBtn.dataset.bound = "1";
      saveBtn.addEventListener("click", function () {
        var rows = readRows();
        if (!rows.length) { setStatus("مفيش بنود تحفظها.", "bad"); return; }
        var list = load();
        var discount = parseFloat(($("inv-discount") || {}).value) || 0;
        var taxPercent = parseFloat(($("inv-tax") || {}).value) || 0;
        var result = compute(rows, discount, taxPercent);
        var number = ($("inv-number") || {}).value || nextNumber(list);
        list.unshift({
          number: number,
          client: ($("inv-client") || {}).value || "",
          date: today(),
          rows: rows,
          discount: discount,
          taxPercent: taxPercent,
          total: result.total
        });
        var saved = list[0];
        saved.paid = paidBox() ? paidBox().checked : true;
        save(list);
        var report = applySale(saved);
        renderList();
        renderSalesToday();
        if ($("inv-number")) $("inv-number").value = nextNumber(list);
        var extra = "";
        if (report.stock.length) extra += " · اخصم من المخزون: " + report.stock.map(function (x) { return x.name + " (" + fmt(x.qty) + ")"; }).join("، ");
        if (report.customer) extra += " · العميل " + report.customer.name + " إجماليه " + fmt(report.customer.total) + " ج.م";
        if (report.debt) extra += " · آجل: " + fmt(report.debt.amount) + " ج.م على " + report.debt.name + " في دفتر الديون";
        setStatus("اتحفظت فاتورة " + arNum(number) + " بإجمالي " + fmt(result.total) + " ج.م." + extra, "ok");
      });
    }
    var waBtn = $("inv-wa");
    if (!waBtn && printBtn && printBtn.parentElement) {
      waBtn = document.createElement("button");
      waBtn.id = "inv-wa";
      waBtn.type = "button";
      waBtn.className = "mini";
      waBtn.textContent = "📲 واتساب";
      printBtn.parentElement.insertBefore(waBtn, printBtn.nextSibling);
    }
    if (waBtn && !waBtn.dataset.bound) {
      waBtn.dataset.bound = "1";
      waBtn.addEventListener("click", shareWhatsapp);
    }
    if (printBtn && !printBtn.dataset.bound) {
      printBtn.dataset.bound = "1";
      printBtn.addEventListener("click", printInvoice);
    }
    ensurePaidBox();
    if ($("inv-number")) $("inv-number").value = nextNumber(load());
    renderList();
    renderSalesToday();
    refreshTotal();
  }

  window.CoreInvoices = { init: init, compute: compute, load: load, buildPrintHtml: buildPrintHtml, applySale: applySale, salesToday: salesToday, invoiceText: invoiceText };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else setTimeout(init, 0);
})();
