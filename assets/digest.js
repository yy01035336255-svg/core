/* ============================================================
   مستر يوسف — تقرير سريع (v3.92.0)
   ------------------------------------------------------------
   بيقرا من الأقسام اللي على جهازه (المخزون، العملاء، الديون،
   الميزانية) وبيطلع تقرير واحد قصير في ثانية.
   مفيش نت ولا مفتاح: كله من البيانات المحفوظة في المتصفح.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;

  function fmt(value) {
    var n = Number(value) || 0;
    try { return n.toLocaleString("ar-EG-u-nu-latn", { maximumFractionDigits: 2 }); }
    catch (error) { return String(n); }
  }

  function money(value) { return fmt(value) + " ج.م"; }

  function read(key, fallback) {
    try {
      var raw = store.get(key, "");
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed == null ? fallback : parsed;
    } catch (error) { return fallback; }
  }

  function setStatus(text, tone) {
    var el = $("dg-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  function collect() {
    var stock = read("stock.items.v1", []);
    var customers = read("customers.v1", []);
    var debts = read("debts.v1", []);
    var budget = read("budget.v1", { income: 0, items: [] });

    var lowStock = (Array.isArray(stock) ? stock : []).filter(function (item) {
      return Number(item.qty) <= Number(item.min || 0);
    });
    var onMe = 0, forMe = 0;
    (Array.isArray(debts) ? debts : []).forEach(function (item) {
      if (item.dir === "for") forMe += Number(item.amount) || 0; else onMe += Number(item.amount) || 0;
    });
    var planned = 0, spent = 0;
    ((budget && budget.items) || []).forEach(function (item) {
      planned += Number(item.planned) || 0;
      spent += Number(item.actual) || 0;
    });
    var income = Number((budget || {}).income) || 0;

    return {
      lowStock: lowStock,
      stockCount: Array.isArray(stock) ? stock.length : 0,
      customers: Array.isArray(customers) ? customers.length : 0,
      onMe: onMe,
      forMe: forMe,
      income: income,
      planned: planned,
      spent: spent,
      left: income - spent
    };
  }

  function lines(data) {
    var out = [];
    if (data.lowStock.length) {
      out.push("⚠️ مخزون قرب يخلص (" + fmt(data.lowStock.length) + "): " + data.lowStock.map(function (item) { return item.name; }).join("، "));
    } else if (data.stockCount) {
      out.push("✅ المخزون كله فوق الحد الأدنى (" + fmt(data.stockCount) + " صنف).");
    } else {
      out.push("📦 لسه مفيش أصناف في المخزون.");
    }
    out.push(data.customers ? "👥 عندك " + fmt(data.customers) + " عميل في السجل." : "👥 سجل العملاء لسه فاضي.");
    if (data.onMe || data.forMe) {
      out.push("📕 ديون: عليّا " + money(data.onMe) + " · ليّا " + money(data.forMe) + " · الصافي " + (data.forMe - data.onMe >= 0 ? "ليّا " : "عليّا ") + money(Math.abs(data.forMe - data.onMe)));
    } else {
      out.push("📕 الدفتر فاضي — مفيش ديون مسجّلة.");
    }
    if (data.income || data.spent) {
      out.push("🧮 الميزانية: دخل " + money(data.income) + " · مصروف " + money(data.spent) + " · الباقي " + money(data.left));
    } else {
      out.push("🧮 الميزانية لسه فاضية.");
    }
    return out;
  }

  function text(data) {
    return "*تقرير سريع*\n" + lines(data).map(function (line) { return "• " + line; }).join("\n");
  }

  function render() {
    var box = $("dg-list");
    if (!box) return;
    var data = collect();
    box.innerHTML = "";
    lines(data).forEach(function (line) {
      var row = document.createElement("div");
      row.className = "st-low-row";
      row.textContent = line;
      box.appendChild(row);
    });
    var when = $("dg-when");
    if (when) {
      try {
        when.textContent = "آخر تحديث: " + new Date().toLocaleString("ar-EG-u-nu-latn", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
      } catch (error) { when.textContent = ""; }
    }
  }

  function init() {
    var btn = $("dg-refresh");
    if (!btn) return;
    if (!btn.dataset.bound) {
      btn.dataset.bound = "1";
      btn.addEventListener("click", function () { render(); setStatus("التقرير اتحدّث من بياناتك.", "ok"); });
      var copy = $("dg-copy");
      if (copy) copy.addEventListener("click", function () {
        var body = text(collect());
        var done = function () { setStatus("التقرير اتنسخ ✓", "ok"); };
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(body).then(done, function () { setStatus("المتصفح مش سامح بالنسخ.", "bad"); });
            return;
          }
          var temp = document.createElement("textarea");
          temp.value = body;
          document.body.appendChild(temp);
          temp.select();
          document.execCommand("copy");
          document.body.removeChild(temp);
          done();
        } catch (error) { setStatus("المتصفح مش سامح بالنسخ.", "bad"); }
      });
    }
    render();
  }

  window.CoreDigest = { init: init, collect: collect, text: text, lines: lines };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else setTimeout(init, 0);
})();
