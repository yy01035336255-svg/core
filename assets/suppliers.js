/* ============================================================
   مستر يوسف — مقارنة أسعار الموردين (v3.89.0)
   ------------------------------------------------------------
   نفس الصنف من أكتر من مورد، والأرخص بيتعلّم لوحده،
   وقايمة «أرخص سعر لكل صنف» جاهزة للنسخ.
   كله على الجهاز: مفيش نت ولا مفتاح.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;
  var KEY = "suppliers.v1";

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

  function save(list) { store.set(KEY, JSON.stringify(list.slice(0, 300))); }

  function setStatus(text, tone) {
    var el = $("sp-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  // بنجمع كل صنف مع أسعاره، وأرخص سعر هو اللي بنعلّم عليه
  function groups(list) {
    var map = {};
    var order = [];
    list.forEach(function (row) {
      var key = String(row.item || "").trim();
      if (!key) return;
      if (!map[key]) { map[key] = []; order.push(key); }
      map[key].push(row);
    });
    return order.map(function (key) {
      var rows = map[key].slice().sort(function (a, b) { return Number(a.price) - Number(b.price); });
      return { item: key, rows: rows, best: rows[0], worst: rows[rows.length - 1] };
    });
  }

  function summaryText(list) {
    var g = groups(list);
    if (!g.length) return "";
    return "*أرخص الأسعار*\n" + g.map(function (group) {
      var line = "• " + group.item + ": " + money(group.best.price) + " — " + group.best.supplier;
      if (group.rows.length > 1 && Number(group.worst.price) > Number(group.best.price)) {
        line += " (أوفر " + money(Number(group.worst.price) - Number(group.best.price)) + ")";
      }
      return line;
    }).join("\n");
  }

  function render() {
    var box = $("sp-list");
    if (!box) return;
    var list = load();
    var g = groups(list);

    var best = $("sp-best");
    if (best) {
      best.innerHTML = "";
      best.hidden = !g.length;
      if (g.length) {
        var title = document.createElement("p");
        title.className = "st-low-title";
        title.textContent = "أرخص سعر لكل صنف (" + fmt(g.length) + ")";
        best.appendChild(title);
        g.forEach(function (group) {
          var line = document.createElement("div");
          line.className = "st-low-row";
          line.textContent = group.item + ": " + money(group.best.price) + " — " + group.best.supplier;
          best.appendChild(line);
        });
        var copy = document.createElement("button");
        copy.type = "button";
        copy.className = "mini";
        copy.textContent = "📋 انسخ أرخص الأسعار";
        copy.addEventListener("click", function () {
          var text = summaryText(load());
          var done = function () { setStatus("قايمة الأسعار اتنسخت ✓", "ok"); };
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
        best.appendChild(copy);
      }
    }

    box.innerHTML = "";
    if (!list.length) {
      var empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "لسه مفيش أسعار. اكتب المورد والصنف والسعر، ودوس «ضيف السعر» — كرّر نفس الصنف مع مورد تاني وهتشوف الأرخص.";
      box.appendChild(empty);
      return;
    }

    g.forEach(function (group) {
      var head = document.createElement("p");
      head.className = "st-low-title";
      head.textContent = group.item + " — " + fmt(group.rows.length) + " مورد";
      box.appendChild(head);
      group.rows.forEach(function (row, index) {
        var el = document.createElement("div");
        el.className = "price-row" + (index === 0 ? " st-row-low" : "");
        var main = document.createElement("div");
        main.className = "price-main";
        var name = document.createElement("span");
        name.className = "price-name";
        name.textContent = row.supplier;
        var meta = document.createElement("span");
        meta.className = "price-meta";
        meta.textContent = index === 0 ? "الأرخص ✓" : "أغلى بـ " + money(Number(row.price) - Number(group.best.price));
        main.appendChild(name);
        main.appendChild(meta);
        var price = document.createElement("span");
        price.className = "st-qty";
        price.textContent = money(row.price);
        var del = document.createElement("button");
        del.type = "button";
        del.className = "mini danger";
        del.textContent = "احذف";
        del.addEventListener("click", function () {
          save(load().filter(function (r) { return r.id !== row.id; }));
          render();
          setStatus("اتمسح «" + row.supplier + "» لـ «" + row.item + "».", "ok");
        });
        el.appendChild(main);
        el.appendChild(price);
        el.appendChild(del);
        box.appendChild(el);
      });
    });
  }

  function init() {
    var add = $("sp-add");
    if (!add) return;
    if (!add.dataset.bound) {
      add.dataset.bound = "1";
      add.addEventListener("click", function () {
        var supplier = String((($("sp-supplier") || {}).value || "")).trim();
        var item = String((($("sp-item") || {}).value || "")).trim();
        var price = parseFloat((($("sp-price") || {}).value));
        if (supplier.length < 2) { setStatus("اكتب اسم المورد الأول.", "bad"); return; }
        if (item.length < 2) { setStatus("اكتب اسم الصنف.", "bad"); return; }
        if (!isFinite(price) || price <= 0) { setStatus("اكتب السعر.", "bad"); return; }
        var list = load();
        list.unshift({ id: "s" + Date.now(), supplier: supplier.slice(0, 80), item: item.slice(0, 80), price: price });
        save(list);
        ["sp-supplier", "sp-item", "sp-price"].forEach(function (id) { if ($(id)) $(id).value = ""; });
        render();
        setStatus("اتضاف سعر «" + supplier + "» لـ «" + item + "».", "ok");
      });
    }
    render();
  }

  window.CoreSuppliers = { init: init, load: load, groups: groups, summaryText: summaryText };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else setTimeout(init, 0);
})();
