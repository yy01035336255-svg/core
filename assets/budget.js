/* ============================================================
   مستر يوسف — ميزانية الشهر (v3.84.0)
   ------------------------------------------------------------
   دخل الشهر، وبنود بخطط لها ومصروفها الحقيقي، والباقي بيتحسب
   لوحده. كل بند بيبان فيه نسبة اللي اتصرف من المخطط.
   كله على الجهاز: مفيش نت ولا مفتاح.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;
  var KEY = "budget.v1";

  function fmt(value) {
    var n = Number(value) || 0;
    try { return n.toLocaleString("ar-EG-u-nu-latn", { maximumFractionDigits: 2 }); }
    catch (error) { return String(n); }
  }

  function money(value) { return fmt(value) + " ج.م"; }

  function load() {
    try {
      var parsed = JSON.parse(store.get(KEY, "{}"));
      if (!parsed || typeof parsed !== "object") return { income: 0, items: [] };
      return { income: Number(parsed.income) || 0, items: Array.isArray(parsed.items) ? parsed.items : [] };
    } catch (error) { return { income: 0, items: [] }; }
  }

  function save(state) {
    store.set(KEY, JSON.stringify({ income: Number(state.income) || 0, items: state.items.slice(0, 100) }));
  }

  function setStatus(text, tone) {
    var el = $("bud-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  function totals(state) {
    var planned = 0, spent = 0;
    state.items.forEach(function (item) {
      planned += Number(item.planned) || 0;
      spent += Number(item.actual) || 0;
    });
    return { planned: planned, spent: spent, left: (Number(state.income) || 0) - spent };
  }

  function summaryText(state) {
    var t = totals(state);
    var lines = ["*ميزانية الشهر*", "• الدخل: " + money(state.income), "• المخطط: " + money(t.planned), "• المصروف: " + money(t.spent), "• الباقي: " + money(t.left)];
    state.items.forEach(function (item) {
      lines.push("— " + item.name + ": مخطط " + money(item.planned) + " · مصروف " + money(item.actual));
    });
    return lines.join("\n");
  }

  function render() {
    var box = $("bud-list");
    if (!box) return;
    var state = load();
    var t = totals(state);

    var incomeEl = $("bud-income");
    if (incomeEl && document.activeElement !== incomeEl) incomeEl.value = state.income ? String(state.income) : "";

    var total = $("bud-total");
    if (total) {
      total.innerHTML = "";
      var line = document.createElement("p");
      line.className = "st-low-title";
      line.textContent = "الدخل " + money(state.income) + " · مخطط " + money(t.planned) + " · مصروف " + money(t.spent) + " · الباقي " + money(t.left);
      total.appendChild(line);
      var hint = document.createElement("p");
      hint.className = "hint";
      hint.textContent = t.left < 0 ? "صرفت أكتر من دخلك بـ " + money(Math.abs(t.left)) + "." : (t.left === 0 ? "قافل على صفر — مفيش باقي." : "فاضل معاك " + money(t.left) + " لحد آخر الشهر.");
      total.appendChild(hint);
      total.hidden = !state.items.length && !state.income;
    }

    box.innerHTML = "";
    if (!state.items.length) {
      var empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "لسه مفيش بنود. اكتب بند ومخططه والمصروف الحقيقي، ودوس «ضيف البند».";
      box.appendChild(empty);
      return;
    }

    state.items.forEach(function (item) {
      var row = document.createElement("div");
      row.className = "price-row";

      var main = document.createElement("div");
      main.className = "price-main";
      var name = document.createElement("span");
      name.className = "price-name";
      name.textContent = item.name;
      var meta = document.createElement("span");
      meta.className = "price-meta";
      var ratio = Number(item.planned) > 0 ? Math.round((Number(item.actual) || 0) / Number(item.planned) * 100) : 0;
      meta.textContent = "مخطط " + money(item.planned) + " · مصروف " + money(item.actual) + (Number(item.planned) > 0 ? " · " + fmt(ratio) + "%" : "");
      main.appendChild(name);
      main.appendChild(meta);
      row.appendChild(main);

      var del = document.createElement("button");
      del.type = "button";
      del.className = "mini danger";
      del.textContent = "احذف";
      del.addEventListener("click", function () {
        var next = load();
        next.items = next.items.filter(function (row2) { return row2.id !== item.id; });
        save(next);
        render();
        setStatus("اتمسح «" + item.name + "».", "ok");
      });
      row.appendChild(del);

      box.appendChild(row);
    });
  }

  function init() {
    var add = $("bud-add");
    if (!add) return;
    if (!add.dataset.bound) {
      add.dataset.bound = "1";
      var income = $("bud-income");
      if (income) income.addEventListener("input", function () {
        var state = load();
        state.income = parseFloat(income.value) || 0;
        save(state);
        render();
      });
      add.addEventListener("click", function () {
        var name = String((($("bud-name") || {}).value || "")).trim();
        var planned = parseFloat((($("bud-plan") || {}).value));
        var actual = parseFloat((($("bud-actual") || {}).value));
        if (name.length < 2) { setStatus("اكتب اسم البند الأول.", "bad"); return; }
        var state = load();
        state.items.unshift({
          id: "b" + Date.now(),
          name: name.slice(0, 80),
          planned: isFinite(planned) ? planned : 0,
          actual: isFinite(actual) ? actual : 0
        });
        save(state);
        ["bud-name", "bud-plan", "bud-actual"].forEach(function (id) { if ($(id)) $(id).value = ""; });
        render();
        setStatus("اتضاف «" + name + "» للميزانية.", "ok");
      });
      var copy = $("bud-copy");
      if (copy) copy.addEventListener("click", function () {
        var state = load();
        if (!state.items.length && !state.income) { setStatus("الميزانية فاضية.", "bad"); return; }
        var text = summaryText(state);
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () { setStatus("الميزانية اتنسخت ✓", "ok"); }, function () { setStatus("المتصفح مش سامح بالنسخ.", "bad"); });
            return;
          }
          var temp = document.createElement("textarea");
          temp.value = text;
          document.body.appendChild(temp);
          temp.select();
          document.execCommand("copy");
          document.body.removeChild(temp);
          setStatus("الميزانية اتنسخت ✓", "ok");
        } catch (error) { setStatus("المتصفح مش سامح بالنسخ.", "bad"); }
      });
    }
    render();
  }

  window.CoreBudget = { init: init, load: load, totals: totals, summaryText: summaryText };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else setTimeout(init, 0);
})();
