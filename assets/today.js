/* ============================================================
   مستر يوسف — لوحة النهاردة
   ------------------------------------------------------------
   رقم واحد قدامك أول ما تفتح: مبيعات النهاردة، مصاريف النهاردة،
   الصافي، أصناف قربت تخلص، ومهام النهاردة.
   كل حاجة من التخزين المحلي، وبتتحدث لوحدها مع أي كتابة.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;

  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }

  /* الحساب نفسه منفصل عن الواجهة عشان يتختبر */
  function compute(data) {
    var todayText = data.today;
    var invoices = data.invoices || [];
    var expenses = data.expenses || [];
    var items = data.items || [];
    var tasks = data.tasks || [];

    var sales = invoices.filter(function (row) { return String(row.date || "") === todayText; });
    var salesTotal = sales.reduce(function (sum, row) { return sum + num(row.total); }, 0);
    var cash = sales.filter(function (row) { return row.paid !== false; }).reduce(function (sum, row) { return sum + num(row.total); }, 0);
    var deferred = salesTotal - cash;
    var spend = expenses.filter(function (row) { return String(row.date || "") === todayText; }).reduce(function (sum, row) { return sum + num(row.amount); }, 0);
    var low = items.filter(function (row) { return num(row.qty) <= num(row.min) || num(row.qty) <= 0; });
    var due = tasks.filter(function (row) { return String(row.date || "") === todayText; });

    return {
      salesCount: sales.length,
      sales: Math.round(salesTotal * 100) / 100,
      cash: Math.round(cash * 100) / 100,
      deferred: Math.round(deferred * 100) / 100,
      spend: Math.round(spend * 100) / 100,
      net: Math.round((salesTotal - spend) * 100) / 100,
      lowCount: low.length,
      lowNames: low.slice(0, 5).map(function (row) { return row.name; }),
      tasksCount: due.length,
      tasks: due.slice(0, 5).map(function (row) { return row.title; })
    };
  }

  function todayText() {
    try { return new Date().toLocaleDateString("ar-EG-u-nu-latn"); }
    catch (e) { return new Date().toISOString().slice(0, 10); }
  }

  function money(v) {
    try { return Number(v).toLocaleString("ar-EG-u-nu-latn", { maximumFractionDigits: 2 }); }
    catch (e) { return String(v); }
  }

  function readAll() {
    var D = window.CoreData;
    if (!D) return null;
    return {
      today: todayText(),
      invoices: D.invoices ? D.invoices() : [],
      expenses: D.expenses ? D.expenses() : [],
      items: D.items ? D.items() : [],
      tasks: D.appts ? D.appts() : (D.tasks ? D.tasks() : [])
    };
  }

  function card() {
    var el = document.getElementById("today-card");
    if (el) return el;
    var host = document.getElementById("sec-ai") || document.querySelector("main.content");
    if (!host) return null;
    el = document.createElement("div");
    el.id = "today-card";
    el.style.cssText = "margin:10px 12px;padding:12px 14px;border-radius:14px;border:1px solid var(--my-line,#e5e7eb);background:var(--my-surface,#fff);box-shadow:var(--my-shadow,0 2px 8px rgba(0,0,0,.04));font-size:.86rem;line-height:1.9";
    host.insertBefore(el, host.firstChild);
    return el;
  }

  function render() {
    var el = card();
    if (!el) return null;
    var data = readAll();
    if (!data) {
      el.textContent = "لوحة النهاردة هتظهر أول ما تفتح أداة من البرامج.";
      return null;
    }
    var s = compute(data);
    el.innerHTML = "";
    var head = document.createElement("div");
    head.style.cssText = "display:flex;align-items:center;gap:8px;font-weight:800;margin-bottom:4px";
    head.textContent = "☀️ لوحة النهاردة";
    el.appendChild(head);

    function line(text, tone) {
      var p = document.createElement("div");
      p.textContent = text;
      if (tone) p.style.color = tone;
      el.appendChild(p);
    }

    line("مبيعات: " + money(s.sales) + " ج.م في " + money(s.salesCount) + " فاتورة" + (s.deferred ? " (كاش " + money(s.cash) + " · آجل " + money(s.deferred) + ")" : ""));
    line("مصاريف: " + money(s.spend) + " ج.م");
    line("الصافي: " + money(s.net) + " ج.م", s.net < 0 ? "var(--my-danger,#dc2626)" : "var(--my-accent,#16a34a)");
    if (s.lowCount) line("⚠️ قرب يخلص: " + s.lowNames.join("، ") + (s.lowCount > s.lowNames.length ? " وكمان " + money(s.lowCount - s.lowNames.length) : ""), "var(--my-danger,#dc2626)");
    if (s.tasksCount) line("📌 مهام النهاردة: " + s.tasks.join("، "));
    if (!s.salesCount && !s.spend && !s.lowCount && !s.tasksCount) line("لسه مفيش حركة النهاردة — أول فاتورة أو مصروف هيظهروا هنا.");
    return s;
  }

  /* لو data.js لسه م Loaded، بنحمّله بنفسنا عشان اللوحة تبقى فيها أرقام أول ما تفتح */
  function ensureData(done) {
    if (window.CoreData) { done(); return; }
    var tag = document.createElement("script");
    tag.src = "shared/data.js?v=" + (window.APP_VERSION || Date.now());
    tag.onload = done;
    tag.onerror = done;
    document.head.appendChild(tag);
  }

  function boot() {
    render();
    ensureData(function () { try { render(); } catch (e) {} });
    document.addEventListener("core:data", function () { try { render(); } catch (e) {} });
    document.addEventListener("core:section", function () { try { render(); } catch (e) {} });
  }

  window.CoreToday = { compute: compute, render: render, boot: boot };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
