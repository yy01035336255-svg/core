/* مسعّري — حساب سعر الشغل */
(function () {
  "use strict";
  var KEY = "pricing.v1";
  var $ = function (id) { return document.getElementById(id); };
  var el = function (t, c, x) { var n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };

  var S = load();
  function load() {
    try {
      var d = JSON.parse(localStorage.getItem(KEY) || "null");
      if (d) return d;
    } catch (e) {}
    return { rate: 120, hours: 24, fixed: 6000, mhours: 120, margin: 30, vat: 14, discount: 0, risk: 10,
      costs: [{ name: "دومين واستضافة", amount: 900 }] };
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  function num(v) { var n = parseFloat(String(v).replace(/[^\d.\-]/g, "")); return isFinite(n) ? n : 0; }
  function money(n) {
    return (Number(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 }) + " ج.م";
  }
  function toast(m) {
    var t = $("toast"); t.textContent = m; t.hidden = false;
    clearTimeout(t._t); t._t = setTimeout(function () { t.hidden = true; }, 2300);
  }

  function readForm() {
    S.rate = num($("rate").value);
    S.hours = num($("hours").value);
    S.fixed = num($("fixed").value);
    S.mhours = Math.max(1, num($("mhours").value));
    S.margin = num($("margin").value);
    S.vat = num($("vat").value);
    S.discount = num($("discount").value);
    S.risk = num($("risk").value);
  }

  function calc(marginPct) {
    var overheadHour = S.fixed / S.mhours;
    var labor = (S.rate + overheadHour) * S.hours;
    var direct = S.costs.reduce(function (a, c) { return a + num(c.amount); }, 0);
    var base = labor + direct;
    var risk = base * S.risk / 100;
    var cost = base + risk;
    var m = (marginPct == null ? S.margin : marginPct) / 100;
    var net = cost / (1 - Math.min(0.95, Math.max(0, m)));      /* هامش على السعر مش على التكلفة */
    var discount = net * S.discount / 100;
    var afterDiscount = net - discount;
    var vat = afterDiscount * S.vat / 100;
    return {
      overheadHour: overheadHour, labor: labor, direct: direct, risk: risk, cost: cost,
      net: net, discount: discount, afterDiscount: afterDiscount, vat: vat,
      total: afterDiscount + vat, profit: afterDiscount - cost,
      realMargin: afterDiscount ? (afterDiscount - cost) / afterDiscount * 100 : 0
    };
  }

  function renderCosts() {
    var box = $("costs");
    box.innerHTML = "";
    if (!S.costs.length) S.costs.push({ name: "", amount: 0 });
    S.costs.forEach(function (c, i) {
      var row = el("div", "cost-row");
      var name = document.createElement("input");
      name.placeholder = "اسم البند"; name.value = c.name || "";
      name.addEventListener("input", function () { c.name = name.value; save(); render(); });
      var amt = document.createElement("input");
      amt.inputMode = "decimal"; amt.placeholder = "0"; amt.value = c.amount || "";
      amt.addEventListener("input", function () { c.amount = num(amt.value); save(); render(); });
      var del = el("button", "btn btn-sm btn-danger", "×");
      del.type = "button";
      del.addEventListener("click", function () {
        S.costs.splice(i, 1); save(); renderCosts(); render();
      });
      row.appendChild(name); row.appendChild(amt); row.appendChild(del);
      box.appendChild(row);
    });
  }

  function render() {
    var r = calc();
    $("overheadHint").textContent = "مصاريفك الثابتة = " + money(r.overheadHour) + " على كل ساعة شغل (" +
      S.fixed.toLocaleString("en-US") + " ÷ " + S.mhours + " ساعة).";
    $("tLabor").textContent = money(r.labor);
    $("tDirect").textContent = money(r.direct);
    $("tRisk").textContent = money(r.risk);
    $("tNet").textContent = money(r.net) + (r.discount ? " (− " + money(r.discount) + " خصم)" : "");
    $("tVat").textContent = money(r.vat);
    $("tTotal").textContent = money(r.total);
    $("tProfit").textContent = "ربحك الصافي " + money(r.profit) + " · الهامش الفعلي " +
      Math.round(r.realMargin) + "% · تكلفتك الحقيقية " + money(r.cost);

    var tb = $("scen").querySelector("tbody");
    tb.innerHTML = "";
    [[10, "منافس"], [S.margin, "عادي"], [S.margin + 15, "بريميوم"], [0, "آخر رقم (بدون ربح)"]]
      .forEach(function (pair) {
        var m = pair[0], label = pair[1];
        var c = calc(m);
        var tr = document.createElement("tr");
        [label, Math.round(m) + "%", money(c.total), money(c.profit)].forEach(function (v, i) {
          var td = el("td", i ? "n" : "", v);
          tr.appendChild(td);
        });
        tb.appendChild(tr);
      });

    $("quote").value = quoteText(r);
  }

  function quoteText(r) {
    var lines = [];
    lines.push("عرض سعر");
    lines.push("الساعات: " + S.hours + " ساعة");
    if (S.costs.length) {
      lines.push("التكاليف:");
      S.costs.forEach(function (c) { if (c.name || c.amount) lines.push("• " + (c.name || "بند") + ": " + money(num(c.amount))); });
    }
    lines.push("السعر قبل الضريبة: " + money(r.net));
    if (r.discount) lines.push("خصم: " + money(r.discount));
    if (S.vat) lines.push("ضريبة " + S.vat + "%: " + money(r.vat));
    lines.push("الإجمالي: " + money(r.total));
    lines.push("");
    lines.push("العرض ساري 7 أيام، والتعديلات بعد الاتفاق بتتحسب بالساعة.");
    return lines.join("\n");
  }

  function copyText(txt) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () { toast("اتنقل — الصقه في واتساب"); },
        function () { fb(txt); });
    } else fb(txt);
  }
  function fb(txt) {
    var ta = document.createElement("textarea");
    ta.value = txt; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); toast("اتنقل"); } catch (e) { toast("انسخه بإيدك"); }
    ta.remove();
  }

  function bind() {
    ["rate", "hours", "fixed", "mhours", "margin", "vat", "discount", "risk"].forEach(function (id) {
      $(id).value = S[id];
      $(id).addEventListener("input", function () { readForm(); save(); render(); });
    });
    $("btnAddCost").addEventListener("click", function () {
      S.costs.push({ name: "", amount: 0 }); save(); renderCosts(); render();
    });
    $("btnCopy").addEventListener("click", function () { copyText($("quote").value); });
    $("btnText").addEventListener("click", function () { copyText($("quote").value); });
  }

  document.addEventListener("DOMContentLoaded", function () {
    bind(); renderCosts(); render();
  });
})();
