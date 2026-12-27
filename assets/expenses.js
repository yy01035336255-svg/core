/* ============================================================
   مستر يوسف — سجل المصاريف (v3.96.0)
   ------------------------------------------------------------
   كل مصروف بند: المبلغ والملاحظة والتاريخ. وبيوريك مصروف
   النهارده والشهر كله، وتقدر تنسخ القايمة.
   كله على الجهاز: مفيش نت ولا مفتاح.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;
  var KEY = "expenses.v1";

  function fmt(value) {
    var n = Number(value) || 0;
    try { return n.toLocaleString("ar-EG-u-nu-latn", { maximumFractionDigits: 2 }); }
    catch (error) { return String(n); }
  }

  function money(value) { return fmt(value) + " ج.م"; }

  function load() {
    try {
      var parsed = JSON.parse(store.get(KEY, "[]"));
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) { return []; }
  }

  function save(list) { store.set(KEY, JSON.stringify(list.slice(0, 500))); }

  function setStatus(text, tone) {
    var el = $("ex-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  function today() {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + m + "-" + day;
  }

  function totals(list) {
    var t = today();
    var month = t.slice(0, 7);
    var day = 0, mon = 0;
    list.forEach(function (item) {
      var amount = Number(item.amount) || 0;
      if (item.date === t) day += amount;
      if (String(item.date || "").slice(0, 7) === month) mon += amount;
    });
    return { day: day, month: mon };
  }

  function render() {
    var box = $("ex-list");
    if (!box) return;
    var list = load().slice().sort(function (a, b) {
      return (b.date || "") < (a.date || "") ? -1 : (b.date || "") > (a.date || "") ? 1 : 0;
    });
    var t = totals(list);
    var sum = $("ex-total");
    if (sum) {
      sum.innerHTML = "";
      sum.hidden = !list.length;
      if (list.length) {
        var line = document.createElement("p");
        line.className = "st-low-title";
        line.textContent = "النهارده: " + money(t.day) + " · الشهر: " + money(t.month);
        sum.appendChild(line);
      }
    }
    box.innerHTML = "";
    if (!list.length) {
      var empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "لسه مفيش مصاريف. اكتب المبلغ والملاحظة ودوس «ضيف المصروف».";
      box.appendChild(empty);
      return;
    }
    list.forEach(function (item) {
      var row = document.createElement("div");
      row.className = "price-row";
      var main = document.createElement("div");
      main.className = "price-main";
      var name = document.createElement("span");
      name.className = "price-name";
      name.textContent = item.note || "مصروف";
      var meta = document.createElement("span");
      meta.className = "price-meta";
      meta.textContent = item.date || "";
      main.appendChild(name);
      main.appendChild(meta);
      var amount = document.createElement("span");
      amount.className = "st-qty";
      amount.textContent = money(item.amount);
      var del = document.createElement("button");
      del.type = "button";
      del.className = "mini danger";
      del.textContent = "احذف";
      del.addEventListener("click", function () {
        save(load().filter(function (row2) { return row2.id !== item.id; }));
        render();
        setStatus("اتمسح المصروف.", "ok");
      });
      row.appendChild(main);
      row.appendChild(amount);
      row.appendChild(del);
      box.appendChild(row);
    });
  }

  function init() {
    var add = $("ex-add");
    if (!add) return;
    if (!add.dataset.bound) {
      add.dataset.bound = "1";
      var dateEl = $("ex-date");
      if (dateEl && !dateEl.value) dateEl.value = today();
      add.addEventListener("click", function () {
        var amount = parseFloat((($("ex-amount") || {}).value));
        var note = String((($("ex-note") || {}).value || "")).trim();
        var date = String((($("ex-date") || {}).value || "")).trim() || today();
        if (!isFinite(amount) || amount <= 0) { setStatus("اكتب المبلغ الأول.", "bad"); return; }
        var list = load();
        list.push({ id: "e" + Date.now(), amount: amount, note: note.slice(0, 100), date: date });
        save(list);
        ["ex-amount", "ex-note"].forEach(function (id) { if ($(id)) $(id).value = ""; });
        render();
        setStatus("اتضاف مصروف " + money(amount) + ".", "ok");
      });
      var copy = $("ex-copy");
      if (copy) copy.addEventListener("click", function () {
        var list = load();
        if (!list.length) { setStatus("مفيش مصاريف تنسخها.", "bad"); return; }
        var t = totals(list);
        var text = "*مصاريفي*\n• النهارده: " + money(t.day) + "\n• الشهر: " + money(t.month) + "\n" +
          list.map(function (item) { return "— " + (item.date || "") + ": " + (item.note || "مصروف") + " " + money(item.amount); }).join("\n");
        var done = function () { setStatus("قايمة المصاريف اتنسخت ✓", "ok"); };
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(done, function () { setStatus("المتصفح مش سامح بالنسخ.", "bad"); });
            return;
          }
          var temp = document.createElement("textarea");
          temp.value = text;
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

  window.CoreExpenses = { init: init, load: load, totals: totals, today: today };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else setTimeout(init, 0);
})();
