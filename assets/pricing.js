/* ============================================================
   مستر يوسف — حاسبة التكاليف والسعر (v3.76.0)
   ------------------------------------------------------------
   تكلفة الخام + التغليف + مصاريف = التكلفة.
   نسبة المكسب بتتحسب على التكلفة، والسعر النهائي بيطلع منها.
   كل حاجة محلية على الجهاز، من غير نت ولا مفاتيح.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;
  var KEY = "pricing.items.v1";

  function fmt(value) {
    var n = Number(value);
    if (!isFinite(n)) return "٠";
    var rounded = Math.round(n * 100) / 100;
    try {
      return rounded.toLocaleString("ar-EG-u-nu-latn", { maximumFractionDigits: 2 });
    } catch (error) {
      return String(rounded);
    }
  }

  function num(id) {
    var el = $(id);
    if (!el) return 0;
    var value = parseFloat(String(el.value || "").replace(/[^\d.]/g, ""));
    return isFinite(value) && value > 0 ? value : 0;
  }

  function load() {
    try {
      var parsed = JSON.parse(store.get(KEY, "[]"));
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) { return []; }
  }

  function save(list) { store.set(KEY, JSON.stringify(list.slice(0, 60))); }

  function compute(input) {
    var cost = (input.material || 0) + (input.pack || 0) + (input.extra || 0);
    var margin = Math.min(Math.max(input.margin || 0, 0), 500);
    var price = cost * (1 + margin / 100);
    var profit = price - cost;
    var realMargin = price > 0 ? (profit / price) * 100 : 0;
    return {
      cost: cost,
      price: price,
      profit: profit,
      realMargin: realMargin,
      perUnit: input.units > 0 ? price / input.units : price
    };
  }

  function readInputs() {
    return {
      name: ($("pr-name") && $("pr-name").value.trim()) || "منتج من غير اسم",
      material: num("pr-material"),
      pack: num("pr-pack"),
      extra: num("pr-extra"),
      units: num("pr-units"),
      margin: num("pr-margin")
    };
  }

  function setStatus(text, tone) {
    var el = $("pr-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  function renderResult(input, result) {
    var box = $("pr-result");
    if (!box) return;
    box.hidden = false;
    var html = "";
    html += "<div class='price-big'>" + fmt(result.price) + " <span class='price-cur'>ج.م</span></div>";
    html += "<p class='hint'>التكلفة " + fmt(result.cost) + " ج.م · الربح " + fmt(result.profit) + " ج.م · هامش الربح " + fmt(result.realMargin) + "٪ من سعر البيع</p>";
    if (input.units > 1) html += "<p class='hint'>لو الكمية " + fmt(input.units) + " وحدة: " + fmt(result.perUnit) + " ج.م للوحدة.</p>";
    html += "<p class='hint'>لو عايز تخصم ١٠٪: السعر " + fmt(result.price * 0.9) + " ج.م، والربح " + fmt(result.price * 0.9 - result.cost) + " ج.م.</p>";
    box.innerHTML = html;
  }

  function renderList() {
    var box = $("pr-list");
    if (!box) return;
    var list = load();
    box.innerHTML = "";
    if (!list.length) {
      var empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "لسه مفيش منتجات محفوظة. احسب سعر، وبعدها دوس «احفظ المنتج».";
      box.appendChild(empty);
      return;
    }
    list.forEach(function (item, index) {
      var result = compute(item);
      var row = document.createElement("div");
      row.className = "price-row";

      var main = document.createElement("div");
      main.className = "price-main";
      var name = document.createElement("span");
      name.className = "price-name";
      name.textContent = item.name;
      var meta = document.createElement("span");
      meta.className = "price-meta";
      meta.textContent = "تكلفة " + fmt(result.cost) + " · مكسب " + fmt(item.margin) + "٪";
      main.appendChild(name);
      main.appendChild(meta);

      var price = document.createElement("span");
      price.className = "price-tag";
      price.textContent = fmt(result.price) + " ج.م";

      var open = document.createElement("button");
      open.type = "button";
      open.className = "mini";
      open.textContent = "افتح";
      open.addEventListener("click", function () {
        if ($("pr-name")) $("pr-name").value = item.name;
        if ($("pr-material")) $("pr-material").value = item.material;
        if ($("pr-pack")) $("pr-pack").value = item.pack;
        if ($("pr-extra")) $("pr-extra").value = item.extra;
        if ($("pr-units")) $("pr-units").value = item.units;
        if ($("pr-margin")) $("pr-margin").value = item.margin;
        renderResult(item, result);
        setStatus("فتحت «" + item.name + "».", "ok");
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
      row.appendChild(open);
      row.appendChild(del);
      box.appendChild(row);
    });
  }

  function init() {
    var calc = $("pr-calc"), saveBtn = $("pr-save");
    if (!calc) return;
    if (!calc.dataset.bound) {
      calc.dataset.bound = "1";
      calc.addEventListener("click", function () {
        var input = readInputs();
        if (!input.material && !input.pack && !input.extra) {
          setStatus("اكتب تكلفة الخام الأول (أو التغليف أو المصاريف).", "bad");
          return;
        }
        renderResult(input, compute(input));
        setStatus("", "");
      });
    }
    if (saveBtn && !saveBtn.dataset.bound) {
      saveBtn.dataset.bound = "1";
      saveBtn.addEventListener("click", function () {
        var input = readInputs();
        if (!input.material && !input.pack && !input.extra) {
          setStatus("مفيش تكلفة تحفظها — اكتب الخام الأول.", "bad");
          return;
        }
        var list = load();
        list.unshift(input);
        save(list);
        renderList();
        renderResult(input, compute(input));
        setStatus("اتحفظ «" + input.name + "».", "ok");
      });
    }
    renderList();
  }

  window.CorePricing = { init: init, compute: compute, load: load };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else setTimeout(init, 0);
})();
