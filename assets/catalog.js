/* ============================================================
   مستر يوسف — كتالوج الأسعار (v3.78.0)
   ------------------------------------------------------------
   قايمة منتجات بأسعارها، وبنطلع منها نص جاهز للواتساب بضغطة.
   كله محلي على الجهاز: مفيش نت ولا مفتاح.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;
  var KEY = "catalog.items.v1";

  function fmt(value) {
    var n = Number(value) || 0;
    var rounded = Math.round(n * 100) / 100;
    try { return rounded.toLocaleString("ar-EG-u-nu-latn", { maximumFractionDigits: 2 }); }
    catch (error) { return String(rounded); }
  }

  function load() {
    try {
      var parsed = JSON.parse(store.get(KEY, "[]"));
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) { return []; }
  }

  function save(list) { store.set(KEY, JSON.stringify(list.slice(0, 200))); }

  function setStatus(text, tone) {
    var el = $("cat-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  function catalogText(list) {
    if (!list.length) return "";
    var lines = ["*كتالوج الأسعار*"];
    list.forEach(function (item) {
      var line = "• " + item.name + " — " + fmt(item.price) + " ج.م";
      if (item.unit) line += " / " + item.unit;
      lines.push(line);
    });
    return lines.join("\n");
  }

  function renderList() {
    var box = $("cat-list");
    if (!box) return;
    var list = load();
    box.innerHTML = "";
    if (!list.length) {
      var empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "لسه مفيش منتجات. اكتب اسم وسعر ودوس «ضيف للكتالوج».";
      box.appendChild(empty);
      var preview = $("cat-preview");
      if (preview) preview.textContent = "";
      return;
    }
    list.forEach(function (item, index) {
      var row = document.createElement("div");
      row.className = "price-row";
      var main = document.createElement("div");
      main.className = "price-main";
      var name = document.createElement("span");
      name.className = "price-name";
      name.textContent = item.name;
      var meta = document.createElement("span");
      meta.className = "price-meta";
      meta.textContent = item.unit ? "الوحدة: " + item.unit : "من غير وحدة";
      main.appendChild(name);
      main.appendChild(meta);

      var price = document.createElement("input");
      price.type = "number";
      price.inputMode = "decimal";
      price.className = "cat-price-input";
      price.value = item.price;
      price.setAttribute("aria-label", "سعر " + item.name);
      price.addEventListener("change", function () {
        var next = load();
        next[index].price = parseFloat(price.value) || 0;
        save(next);
        renderList();
        setStatus("اتحدّث سعر «" + item.name + "».", "ok");
      });

      var del = document.createElement("button");
      del.type = "button";
      del.className = "mini danger";
      del.textContent = "احذف";
      del.addEventListener("click", function () {
        var next = load();
        next.splice(index, 1);
        save(next);
        renderList();
        setStatus("اتمسح «" + item.name + "».", "ok");
      });

      row.appendChild(main);
      row.appendChild(price);
      row.appendChild(del);
      box.appendChild(row);
    });
    var preview = $("cat-preview");
    if (preview) preview.textContent = catalogText(list);
  }

  function copyText(text) {
    if (!text) { setStatus("مفيش منتجات تنسخها.", "bad"); return; }
    var done = function () { setStatus("الكتالوج اتنسخ ✓ — الصقه في واتساب.", "ok"); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { setStatus("المتصفح مش سامح بالنسخ — حدد النص وانسخه بإيدك.", "bad"); });
        return;
      }
      var temp = document.createElement("textarea");
      temp.value = text;
      document.body.appendChild(temp);
      temp.select();
      document.execCommand("copy");
      document.body.removeChild(temp);
      done();
    } catch (error) {
      setStatus("المتصفح مش سامح بالنسخ — حدد النص وانسخه بإيدك.", "bad");
    }
  }

  function init() {
    var add = $("cat-add"), copy = $("cat-copy");
    if (!add) return;
    if (!add.dataset.bound) {
      add.dataset.bound = "1";
      add.addEventListener("click", function () {
        var name = ($("cat-name") || {}).value || "";
        var price = parseFloat(($("cat-price") || {}).value) || 0;
        var unit = ($("cat-unit") || {}).value || "";
        name = name.trim();
        if (!name) { setStatus("اكتب اسم المنتج الأول.", "bad"); return; }
        if (price <= 0) { setStatus("اكتب سعر أكبر من صفر.", "bad"); return; }
        var list = load();
        list.unshift({ name: name, price: price, unit: unit.trim() });
        save(list);
        if ($("cat-name")) $("cat-name").value = "";
        if ($("cat-price")) $("cat-price").value = "";
        if ($("cat-unit")) $("cat-unit").value = "";
        renderList();
        setStatus("اتضاف «" + name + "».", "ok");
      });
    }
    if (copy && !copy.dataset.bound) {
      copy.dataset.bound = "1";
      copy.addEventListener("click", function () { copyText(catalogText(load())); });
    }
    renderList();
  }

  window.CoreCatalog = { init: init, load: load, text: catalogText };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else setTimeout(init, 0);
})();
