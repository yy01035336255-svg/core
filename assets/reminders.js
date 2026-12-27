/* ============================================================
   مستر يوسف — تذكيرات المواعيد (v3.95.0)
   ------------------------------------------------------------
   مواعيدك في قايمة واحدة مرتبة بالتاريخ: اللي فات بيبان أحمر،
   واللي جاي بيبان بالتاريخ. «تم» بيشيل الميعاد من القايمة.
   كله على الجهاز: مفيش نت ولا مفتاح.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;
  var KEY = "reminders.v1";

  function load() {
    try {
      var parsed = JSON.parse(store.get(KEY, "[]"));
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) { return []; }
  }

  function save(list) { store.set(KEY, JSON.stringify(list.slice(0, 200))); }

  function setStatus(text, tone) {
    var el = $("rm-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  function when(item) {
    var date = item.date || "";
    var time = item.time || "";
    var text = date;
    try {
      if (date) {
        var d = new Date(date + "T" + (time || "00:00") + ":00");
        if (!isNaN(d.getTime())) {
          text = d.toLocaleDateString("ar-EG-u-nu-latn", { weekday: "long", day: "2-digit", month: "2-digit" });
          if (time) text += " — " + d.toLocaleTimeString("ar-EG-u-nu-latn", { hour: "2-digit", minute: "2-digit" });
        }
      }
    } catch (error) {}
    return text;
  }

  function isPast(item) {
    if (!item.date) return false;
    var d = new Date(item.date + "T" + (item.time || "23:59") + ":00");
    if (isNaN(d.getTime())) return false;
    return d.getTime() < Date.now();
  }

  function sorted(list) {
    return list.slice().sort(function (a, b) {
      var ka = (a.date || "9999") + " " + (a.time || "00:00");
      var kb = (b.date || "9999") + " " + (b.time || "00:00");
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
  }

  function listText(list) {
    if (!list.length) return "";
    return "*مواعيدي*\n" + sorted(list).map(function (item) {
      return "• " + item.title + " — " + when(item) + (item.note ? " (" + item.note + ")" : "");
    }).join("\n");
  }

  function render() {
    var box = $("rm-list");
    if (!box) return;
    var list = sorted(load());
    var count = $("rm-count");
    if (count) {
      var upcoming = list.filter(function (item) { return !isPast(item); }).length;
      count.textContent = list.length ? "عندك " + list.length + " ميعاد — " + upcoming + " جاي و" + (list.length - upcoming) + " فات." : "";
    }
    box.innerHTML = "";
    if (!list.length) {
      var empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "لسه مفيش مواعيد. اكتب الميعاد والتاريخ ودوس «ضيف الميعاد».";
      box.appendChild(empty);
      return;
    }
    list.forEach(function (item) {
      var past = isPast(item);
      var row = document.createElement("div");
      row.className = "price-row" + (past ? " st-row-low" : "");
      var main = document.createElement("div");
      main.className = "price-main";
      var name = document.createElement("span");
      name.className = "price-name";
      name.textContent = item.title;
      var meta = document.createElement("span");
      meta.className = "price-meta";
      meta.textContent = when(item) + (item.note ? " · " + item.note : "") + (past ? " · فات" : "");
      main.appendChild(name);
      main.appendChild(meta);
      var done = document.createElement("button");
      done.type = "button";
      done.className = "mini";
      done.textContent = "تم";
      done.addEventListener("click", function () {
        save(load().filter(function (row2) { return row2.id !== item.id; }));
        render();
        setStatus("اتشال «" + item.title + "» — تمام.", "ok");
      });
      var del = document.createElement("button");
      del.type = "button";
      del.className = "mini danger";
      del.textContent = "احذف";
      del.addEventListener("click", function () {
        save(load().filter(function (row2) { return row2.id !== item.id; }));
        render();
        setStatus("اتمسح «" + item.title + "».", "ok");
      });
      row.appendChild(main);
      row.appendChild(done);
      row.appendChild(del);
      box.appendChild(row);
    });
  }

  function init() {
    var add = $("rm-add");
    if (!add) return;
    if (!add.dataset.bound) {
      add.dataset.bound = "1";
      add.addEventListener("click", function () {
        var title = String((($("rm-title") || {}).value || "")).trim();
        var date = String((($("rm-date") || {}).value || "")).trim();
        var time = String((($("rm-time") || {}).value || "")).trim();
        var note = String((($("rm-note") || {}).value || "")).trim();
        if (title.length < 2) { setStatus("اكتب اسم الميعاد الأول.", "bad"); return; }
        if (!date) { setStatus("اختار التاريخ.", "bad"); return; }
        var list = load();
        list.push({ id: "r" + Date.now(), title: title.slice(0, 100), date: date, time: time, note: note.slice(0, 100) });
        save(list);
        ["rm-title", "rm-date", "rm-time", "rm-note"].forEach(function (id) { if ($(id)) $(id).value = ""; });
        render();
        setStatus("اتضاف «" + title + "».", "ok");
      });
      var copy = $("rm-copy");
      if (copy) copy.addEventListener("click", function () {
        var list = load();
        if (!list.length) { setStatus("مفيش مواعيد تنسخها.", "bad"); return; }
        var text = listText(list);
        var done = function () { setStatus("المواعيد اتنسخت ✓", "ok"); };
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

  window.CoreReminders = { init: init, load: load, isPast: isPast, listText: listText };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else setTimeout(init, 0);
})();
