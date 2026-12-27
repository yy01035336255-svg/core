/* ============================================================
   مستر يوسف — حاسبة التوصيل (v3.94.0)
   ------------------------------------------------------------
   مناطق التوصيل بسعر كل واحدة، وحد أدنى للطلب المجاني،
   والحساب بيقول التوصيل بكام والإجمالي كام.
   كله على الجهاز: مفيش نت ولا مفتاح.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;
  var KEY = "delivery.zones.v1";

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

  function save(list) { store.set(KEY, JSON.stringify(list.slice(0, 50))); }

  function setStatus(text, tone) {
    var el = $("dl-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  function calc(zonePrice, orderTotal, freeAbove) {
    var price = Number(zonePrice) || 0;
    var order = Number(orderTotal) || 0;
    var free = Number(freeAbove) || 0;
    var fee = free > 0 && order >= free ? 0 : price;
    return { fee: fee, total: Math.round((order + fee) * 100) / 100, free: fee === 0 && price > 0 };
  }

  function render() {
    var list = load();
    var box = $("dl-zones");
    var select = $("dl-zone");
    if (select) {
      var previous = select.value;
      select.innerHTML = "";
      if (!list.length) {
        var none = document.createElement("option");
        none.value = "";
        none.textContent = "ضيف منطقة الأول";
        select.appendChild(none);
      }
      list.forEach(function (zone) {
        var option = document.createElement("option");
        option.value = zone.id;
        option.textContent = zone.name + " — " + money(zone.price);
        select.appendChild(option);
      });
      if (list.some(function (zone) { return zone.id === previous; })) select.value = previous;
    }
    if (!box) return;
    box.innerHTML = "";
    if (!list.length) {
      var empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "لسه مفيش مناطق. اكتب اسم المنطقة وسعر التوصيل، ودوس «ضيف منطقة».";
      box.appendChild(empty);
      return;
    }
    list.forEach(function (zone) {
      var row = document.createElement("div");
      row.className = "price-row";
      var main = document.createElement("div");
      main.className = "price-main";
      var name = document.createElement("span");
      name.className = "price-name";
      name.textContent = zone.name;
      var meta = document.createElement("span");
      meta.className = "price-meta";
      meta.textContent = "التوصيل " + money(zone.price);
      main.appendChild(name);
      main.appendChild(meta);
      var del = document.createElement("button");
      del.type = "button";
      del.className = "mini danger";
      del.textContent = "احذف";
      del.addEventListener("click", function () {
        save(load().filter(function (item) { return item.id !== zone.id; }));
        render();
        setStatus("اتمسحت «" + zone.name + "».", "ok");
      });
      row.appendChild(main);
      row.appendChild(del);
      box.appendChild(row);
    });
  }

  function showResult() {
    var box = $("dl-result");
    if (!box) return;
    var list = load();
    var id = (($("dl-zone") || {}).value) || "";
    var zone = list.find(function (item) { return item.id === id; });
    var order = parseFloat((($("dl-order") || {}).value));
    if (!zone || !isFinite(order) || order <= 0) { box.hidden = true; box.innerHTML = ""; return; }
    var r = calc(zone.price, order, (($("dl-free") || {}).value));
    box.hidden = false;
    box.innerHTML = "";
    var line = document.createElement("p");
    line.className = "st-low-title";
    line.textContent = "التوصيل: " + (r.free ? "مجاني 🎉" : money(r.fee)) + " · الإجمالي: " + money(r.total);
    box.appendChild(line);
    var hint = document.createElement("p");
    hint.className = "hint";
    hint.textContent = zone.name + " — الطلب " + money(order) + (r.free ? " عدّى حد التوصيل المجاني." : " + توصيل " + money(r.fee) + ".");
    box.appendChild(hint);
  }

  function init() {
    var add = $("dl-add-zone");
    if (!add) return;
    if (!add.dataset.bound) {
      add.dataset.bound = "1";
      add.addEventListener("click", function () {
        var name = String((($("dl-zone-name") || {}).value || "")).trim();
        var price = parseFloat((($("dl-zone-price") || {}).value));
        if (name.length < 2) { setStatus("اكتب اسم المنطقة الأول.", "bad"); return; }
        if (!isFinite(price) || price < 0) { setStatus("اكتب سعر التوصيل.", "bad"); return; }
        var list = load();
        list.push({ id: "z" + Date.now(), name: name.slice(0, 60), price: price });
        save(list);
        ["dl-zone-name", "dl-zone-price"].forEach(function (id) { if ($(id)) $(id).value = ""; });
        render();
        setStatus("اتضافت «" + name + "».", "ok");
      });
      ["dl-zone", "dl-order", "dl-free"].forEach(function (id) {
        var el = $(id);
        if (el) { el.addEventListener("input", showResult); el.addEventListener("change", showResult); }
      });
      var calcBtn = $("dl-calc");
      if (calcBtn) calcBtn.addEventListener("click", function () {
        var order = parseFloat((($("dl-order") || {}).value));
        if (!isFinite(order) || order <= 0) { setStatus("اكتب إجمالي الطلب.", "bad"); return; }
        showResult();
        var list = load();
        var zone = list.find(function (item) { return item.id === (($("dl-zone") || {}).value); });
        if (!zone) { setStatus("اختار المنطقة الأول.", "bad"); return; }
        var r = calc(zone.price, order, (($("dl-free") || {}).value));
        setStatus("الإجمالي " + money(r.total) + (r.free ? " — والتوصيل مجاني." : "."), "ok");
      });
      var copy = $("dl-copy");
      if (copy) copy.addEventListener("click", function () {
        var list = load();
        if (!list.length) { setStatus("مفيش مناطق تنسخها.", "bad"); return; }
        var text = "*التوصيل*\n" + list.map(function (zone) { return "• " + zone.name + ": " + money(zone.price); }).join("\n");
        var free = (($("dl-free") || {}).value) || "";
        if (free && Number(free) > 0) text += "\n• التوصيل مجاني للطلبات فوق " + money(free);
        var done = function () { setStatus("أسعار التوصيل اتنسخت ✓", "ok"); };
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
    showResult();
  }

  window.CoreDelivery = { init: init, load: load, calc: calc };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else setTimeout(init, 0);
})();
