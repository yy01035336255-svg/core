/* ============================================================
   مستر يوسف — قايمة التسوق (v3.97.0)
   ------------------------------------------------------------
   حاجة واحدة كل مرة، وكل ما تشتري حاجة علّم عليها، والباقي
   بيفضل في القايمة. وتقدر تنسخها وتبعتها لحد.
   كله على الجهاز: مفيش نت ولا مفتاح.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;
  var KEY = "shopping.v1";

  function load() {
    try {
      var parsed = JSON.parse(store.get(KEY, "[]"));
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) { return []; }
  }

  function save(list) { store.set(KEY, JSON.stringify(list.slice(0, 200))); }

  function setStatus(text, tone) {
    var el = $("sl-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  function remaining(list) { return list.filter(function (item) { return !item.done; }); }

  function listText(list) {
    var left = remaining(list);
    if (!left.length) return "";
    return "*قايمة التسوق*\n" + left.map(function (item) {
      return "☐ " + item.name + (item.qty ? " — " + item.qty : "");
    }).join("\n");
  }

  function render() {
    var box = $("sl-list");
    if (!box) return;
    var list = load();
    var count = $("sl-count");
    if (count) {
      var left = remaining(list).length;
      count.textContent = list.length ? "فاضل " + left + " من " + list.length : "";
    }
    box.innerHTML = "";
    if (!list.length) {
      var empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "القايمة فاضية. اكتب حاجة ودوس «ضيف» — وعلّم عليها لما تشتريها.";
      box.appendChild(empty);
      return;
    }
    list.forEach(function (item) {
      var row = document.createElement("div");
      row.className = "price-row" + (item.done ? " sl-done" : "");
      var check = document.createElement("button");
      check.type = "button";
      check.className = "mini";
      check.textContent = item.done ? "✓" : "☐";
      check.setAttribute("aria-label", item.done ? "شيل العلامة" : "اشتريت");
      check.addEventListener("click", function () {
        var next = load();
        var found = next.find(function (row2) { return row2.id === item.id; });
        if (found) found.done = !found.done;
        save(next);
        render();
      });
      var main = document.createElement("div");
      main.className = "price-main";
      var name = document.createElement("span");
      name.className = "price-name";
      name.textContent = item.name;
      var meta = document.createElement("span");
      meta.className = "price-meta";
      meta.textContent = item.qty ? item.qty : (item.done ? "اتشترت" : "مستنية");
      main.appendChild(name);
      main.appendChild(meta);
      var del = document.createElement("button");
      del.type = "button";
      del.className = "mini danger";
      del.textContent = "احذف";
      del.addEventListener("click", function () {
        save(load().filter(function (row2) { return row2.id !== item.id; }));
        render();
      });
      row.appendChild(check);
      row.appendChild(main);
      row.appendChild(del);
      box.appendChild(row);
    });
  }

  function init() {
    var add = $("sl-add");
    if (!add) return;
    if (!add.dataset.bound) {
      add.dataset.bound = "1";
      add.addEventListener("click", function () {
        var name = String((($("sl-item") || {}).value || "")).trim();
        var qty = String((($("sl-qty") || {}).value || "")).trim();
        if (name.length < 2) { setStatus("اكتب الحاجة الأول.", "bad"); return; }
        var list = load();
        list.push({ id: "s" + Date.now(), name: name.slice(0, 100), qty: qty.slice(0, 40), done: false });
        save(list);
        ["sl-item", "sl-qty"].forEach(function (id) { if ($(id)) $(id).value = ""; });
        render();
        setStatus("اتضافت «" + name + "».", "ok");
      });
      var clear = $("sl-clear");
      if (clear) clear.addEventListener("click", function () {
        var list = load();
        var left = remaining(list);
        if (left.length === list.length) { setStatus("مفيش حاجة اتعلّمت إنها اتشترت.", "bad"); return; }
        save(left);
        render();
        setStatus("اتمسح اللي اتشترى.", "ok");
      });
      var copy = $("sl-copy");
      if (copy) copy.addEventListener("click", function () {
        var list = load();
        if (!remaining(list).length) { setStatus("مفيش حاجة فاضلة تنسخها.", "bad"); return; }
        var text = listText(list);
        var done = function () { setStatus("القايمة اتنسخت ✓", "ok"); };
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

  window.CoreShopping = { init: init, load: load, listText: listText };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else setTimeout(init, 0);
})();
