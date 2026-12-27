/* ============================================================
   مستر يوسف — دفتر الديون (v3.82.0)
   ------------------------------------------------------------
   مين عليه فلوس ومين ليه فلوس، والمجموع والصافي في سطر واحد.
   كل سطر بيتسدد أو بيتشال، والدفتر كله على الجهاز.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;
  var KEY = "debts.v1";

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
    var el = $("debt-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  function totals(list) {
    var onMe = 0, forMe = 0;
    list.forEach(function (item) {
      var amount = Number(item.amount) || 0;
      if (item.dir === "for") forMe += amount; else onMe += amount;
    });
    return { onMe: onMe, forMe: forMe, net: forMe - onMe };
  }

  function summaryText(list) {
    var t = totals(list);
    if (!list.length) return "";
    var lines = ["*دفتر الديون*", "• عليّا: " + money(t.onMe), "• ليّا: " + money(t.forMe), "• الصافي: " + (t.net >= 0 ? "ليّا " : "عليّا ") + money(Math.abs(t.net))];
    list.forEach(function (item) {
      lines.push("— " + item.name + ": " + money(item.amount) + (item.dir === "for" ? " (ليّا)" : " (عليّا)"));
    });
    return lines.join("\n");
  }

  function render() {
    var box = $("debt-list");
    if (!box) return;
    var list = load();
    var t = totals(list);

    var total = $("debt-total");
    if (total) {
      total.innerHTML = "";
      if (list.length) {
        var line = document.createElement("p");
        line.className = "st-low-title";
        line.textContent = "عليّا " + money(t.onMe) + " · ليّا " + money(t.forMe) + " · الصافي: " + (t.net >= 0 ? "ليّا " : "عليّا ") + money(Math.abs(t.net));
        total.appendChild(line);
      }
      total.hidden = !list.length;
    }

    box.innerHTML = "";
    if (!list.length) {
      var empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "الدفتر فاضي. اكتب الاسم والمبلغ واختار «عليّا» أو «ليّا»، ودوس «ضيف».";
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
      name.textContent = item.name;
      var meta = document.createElement("span");
      meta.className = "price-meta";
      meta.textContent = (item.dir === "for" ? "ليّا" : "عليّا") + " · " + money(item.amount) + (item.note ? " · " + item.note : "");
      main.appendChild(name);
      main.appendChild(meta);
      row.appendChild(main);

      var settle = document.createElement("button");
      settle.type = "button";
      settle.className = "mini";
      settle.textContent = "سدّد";
      settle.addEventListener("click", function () {
        var next = load().filter(function (row2) { return row2.id !== item.id; });
        save(next);
        render();
        setStatus("اتسدد «" + item.name + "» — اتشال من الدفتر.", "ok");
      });
      row.appendChild(settle);

      var del = document.createElement("button");
      del.type = "button";
      del.className = "mini danger";
      del.textContent = "احذف";
      del.addEventListener("click", function () {
        var next = load().filter(function (row2) { return row2.id !== item.id; });
        save(next);
        render();
        setStatus("اتمسح «" + item.name + "».", "ok");
      });
      row.appendChild(del);

      box.appendChild(row);
    });
  }

  function init() {
    var add = $("debt-add");
    if (!add) return;
    if (!add.dataset.bound) {
      add.dataset.bound = "1";
      add.addEventListener("click", function () {
        var name = String((($("debt-name") || {}).value || "")).trim();
        var amount = parseFloat((($("debt-amount") || {}).value));
        var dir = (($("debt-dir") || {}).value) === "for" ? "for" : "on";
        var note = String((($("debt-note") || {}).value || "")).trim();
        if (name.length < 2) { setStatus("اكتب اسم الشخص الأول.", "bad"); return; }
        if (!isFinite(amount) || amount <= 0) { setStatus("اكتب مبلغ أكبر من صفر.", "bad"); return; }
        var list = load();
        list.unshift({ id: "d" + Date.now(), name: name.slice(0, 80), amount: amount, dir: dir, note: note.slice(0, 120), added: Date.now() });
        save(list);
        ["debt-name", "debt-amount", "debt-note"].forEach(function (id) { if ($(id)) $(id).value = ""; });
        render();
        setStatus("اتضاف «" + name + "» للدفتر.", "ok");
      });
      var copy = $("debt-copy");
      if (copy) copy.addEventListener("click", function () {
        var list = load();
        if (!list.length) { setStatus("الدفتر فاضي.", "bad"); return; }
        var text = summaryText(list);
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () { setStatus("الملخص اتنسخ ✓", "ok"); }, function () { setStatus("المتصفح مش سامح بالنسخ.", "bad"); });
            return;
          }
          var temp = document.createElement("textarea");
          temp.value = text;
          document.body.appendChild(temp);
          temp.select();
          document.execCommand("copy");
          document.body.removeChild(temp);
          setStatus("الملخص اتنسخ ✓", "ok");
        } catch (error) { setStatus("المتصفح مش سامح بالنسخ.", "bad"); }
      });
    }
    render();
  }

  // فاتورة آجلة بتتحول دين هنا — القايمة تتحدث لوحدها
  document.addEventListener("core:data", function (event) {
    var key = event && event.detail && event.detail.key;
    if (key && String(key).indexOf("debts") !== 0) return;
    try { render(); } catch (error) {}
  });

  window.CoreDebts = { init: init, load: load, totals: totals, summaryText: summaryText, render: render };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else setTimeout(init, 0);
})();
