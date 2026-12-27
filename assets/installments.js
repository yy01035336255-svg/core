/* ============================================================
   مستر يوسف — حاسبة الأقساط (v3.83.0)
   ------------------------------------------------------------
   المبلغ والمقدم وعدد الشهور ونسبة الفايدة، وبيطلع القسط
   الشهري والإجمالي وجدول الأقساط شهر بشهر.
   الحساب كله على الجهاز: مفيش نت ولا مفتاح.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;

  function fmt(value) {
    var n = Number(value) || 0;
    try { return n.toLocaleString("ar-EG-u-nu-latn", { maximumFractionDigits: 2 }); }
    catch (error) { return String(n); }
  }

  function money(value) { return fmt(value) + " ج.م"; }

  function setStatus(text, tone) {
    var el = $("inst-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  // القسط الشهري: لو الفايدة صفر بنقسم على الشهور، ولو فيه فايدة بنستخدم معادلة القرض
  function plan(total, down, months, annualRate) {
    var principal = Math.max(0, Number(total) - Number(down));
    var n = Math.max(1, Math.round(Number(months) || 1));
    var rate = (Number(annualRate) || 0) / 100 / 12;
    var monthly;
    if (rate <= 0) monthly = principal / n;
    else monthly = principal * rate / (1 - Math.pow(1 + rate, -n));
    monthly = Math.round(monthly * 100) / 100;
    var paid = Math.round(monthly * n * 100) / 100;
    var rows = [];
    var left = principal;
    var pay = monthly;
    for (var i = 1; i <= n; i++) {
      var interest = Math.round(left * rate * 100) / 100;
      // الشهر الأخير بياخد الباقي بالظبط عشان الجنيهات ماتضيعش
      var body = i === n ? Math.round(left * 100) / 100 : Math.round((pay - interest) * 100) / 100;
      if (body < 0) body = 0;
      var due = Math.round((body + interest) * 100) / 100;
      left = Math.round((left - body) * 100) / 100;
      if (left < 0.01) left = 0;
      rows.push({ month: i, amount: due, interest: interest, left: left });
    }
    var sum = Math.round(rows.reduce(function (acc, row) { return acc + row.amount; }, 0) * 100) / 100;
    return {
      principal: principal,
      months: n,
      monthly: rows[0] ? rows[0].amount : 0,
      first: rows[0] ? rows[0].amount : 0,
      total: Math.round((sum + Number(down)) * 100) / 100,
      interestTotal: Math.round((sum - principal) * 100) / 100,
      rows: rows
    };
  }

  function planText(p, down) {
    return "*خطة الأقساط*\n• المبلغ: " + money(p.principal) + (Number(down) ? " بعد مقدم " + money(down) : "") +
      "\n• القسط الشهري: " + money(p.first) + "\n• عدد الشهور: " + fmt(p.months) +
      "\n• الإجمالي المدفوع: " + money(p.total) + "\n• الفايدة: " + money(p.interestTotal);
  }

  function render() {
    var amount = parseFloat((($("inst-amount") || {}).value));
    var down = parseFloat((($("inst-down") || {}).value));
    var months = parseFloat((($("inst-months") || {}).value));
    var rate = parseFloat((($("inst-rate") || {}).value));
    var box = $("inst-result");
    var list = $("inst-list");
    if (!box) return;
    if (!isFinite(amount) || amount <= 0 || !isFinite(months) || months < 1) {
      box.innerHTML = "";
      box.hidden = true;
      if (list) list.innerHTML = "";
      return;
    }
    var p = plan(amount, isFinite(down) ? down : 0, months, isFinite(rate) ? rate : 0);
    box.hidden = false;
    box.innerHTML = "";
    var line = document.createElement("p");
    line.className = "st-low-title";
    line.textContent = "القسط الشهري: " + money(p.first) + " · الإجمالي: " + money(p.total) + " · الفايدة: " + money(p.interestTotal);
    box.appendChild(line);
    var sub = document.createElement("p");
    sub.className = "hint";
    sub.textContent = "بتدفع " + money(p.principal) + " على " + fmt(p.months) + " شهر" + (isFinite(down) && down > 0 ? " بعد مقدم " + money(down) : "") + ".";
    box.appendChild(sub);

    if (!list) return;
    list.innerHTML = "";
    p.rows.forEach(function (row) {
      var el = document.createElement("div");
      el.className = "price-row";
      var main = document.createElement("div");
      main.className = "price-main";
      var name = document.createElement("span");
      name.className = "price-name";
      name.textContent = "شهر " + fmt(row.month);
      var meta = document.createElement("span");
      meta.className = "price-meta";
      meta.textContent = "باقي " + money(row.left) + (row.interest ? " · فايدة " + money(row.interest) : "");
      main.appendChild(name);
      main.appendChild(meta);
      var qty = document.createElement("span");
      qty.className = "st-qty";
      qty.textContent = money(row.amount);
      el.appendChild(main);
      el.appendChild(qty);
      list.appendChild(el);
    });
  }

  function init() {
    var btn = $("inst-calc");
    if (!btn) return;
    if (!btn.dataset.bound) {
      btn.dataset.bound = "1";
      btn.addEventListener("click", function () {
        var amount = parseFloat((($("inst-amount") || {}).value));
        var months = parseFloat((($("inst-months") || {}).value));
        if (!isFinite(amount) || amount <= 0) { setStatus("اكتب المبلغ الأول.", "bad"); return; }
        if (!isFinite(months) || months < 1) { setStatus("اكتب عدد الشهور.", "bad"); return; }
        render();
        var p = plan(amount, parseFloat((($("inst-down") || {}).value)) || 0, months, parseFloat((($("inst-rate") || {}).value)) || 0);
        setStatus("القسط " + money(p.first) + " على " + fmt(p.months) + " شهر.", "ok");
      });
      var copy = $("inst-copy");
      if (copy) copy.addEventListener("click", function () {
        var amount = parseFloat((($("inst-amount") || {}).value));
        var months = parseFloat((($("inst-months") || {}).value));
        if (!isFinite(amount) || !isFinite(months)) { setStatus("احسب الأول.", "bad"); return; }
        var down = parseFloat((($("inst-down") || {}).value)) || 0;
        var text = planText(plan(amount, down, months, parseFloat((($("inst-rate") || {}).value)) || 0), down);
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () { setStatus("الخطة اتنسخت ✓", "ok"); }, function () { setStatus("المتصفح مش سامح بالنسخ.", "bad"); });
            return;
          }
          var temp = document.createElement("textarea");
          temp.value = text;
          document.body.appendChild(temp);
          temp.select();
          document.execCommand("copy");
          document.body.removeChild(temp);
          setStatus("الخطة اتنسخت ✓", "ok");
        } catch (error) { setStatus("المتصفح مش سامح بالنسخ.", "bad"); }
      });
    }
    render();
  }

  window.CoreInstallments = { init: init, plan: plan, planText: planText };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else setTimeout(init, 0);
})();
