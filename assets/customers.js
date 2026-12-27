/* ============================================================
   مستر يوسف — سجل العملاء (v3.81.0)
   ------------------------------------------------------------
   كل عميل صف: اسمه، رقمه، وملاحظة عنه، وآخر طلب.
   بتدوّر بالاسم أو الرقم، وبتنسخ القايمة كلها في نص واحد.
   كله على الجهاز: مفيش نت ولا مفتاح.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;
  var KEY = "customers.v1";

  function fmt(value) {
    var n = Number(value) || 0;
    try { return n.toLocaleString("ar-EG-u-nu-latn"); }
    catch (error) { return String(n); }
  }

  function load() {
    try {
      var parsed = JSON.parse(store.get(KEY, "[]"));
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) { return []; }
  }

  function save(list) { store.set(KEY, JSON.stringify(list.slice(0, 500))); }

  function setStatus(text, tone) {
    var el = $("cu-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  function digits(value) { return String(value || "").replace(/[^\d]/g, ""); }

  function matches(item, query) {
    if (!query) return true;
    var q = query.toLowerCase();
    return String(item.name || "").toLowerCase().indexOf(q) > -1
      || String(item.phone || "").indexOf(q) > -1
      || String(item.note || "").toLowerCase().indexOf(q) > -1;
  }

  function listText(list) {
    if (!list.length) return "";
    return "*عملائي*\n" + list.map(function (item, index) {
      var line = (index + 1) + ". " + item.name;
      if (item.phone) line += " — " + item.phone;
      if (item.note) line += " (" + item.note + ")";
      return line;
    }).join("\n");
  }

  function copyText(text, done) {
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
  }

  /* زرار تراجع بعد حذف عميل */
  function showUndo(entry) {
    var status = $("cu-status");
    var listBox = $("cu-list");
    var anchor = status || listBox;
    if (!anchor || !anchor.parentElement) return;
    var old = document.getElementById("cust-undo");
    if (old) old.remove();
    var btn = document.createElement("button");
    btn.id = "cust-undo";
    btn.type = "button";
    btn.className = "mini";
    btn.textContent = "تراجع";
    btn.style.marginInlineStart = "8px";
    btn.addEventListener("click", function () {
      var back = window.CoreData && window.CoreData.restoreTrash ? window.CoreData.restoreTrash(entry.id) : null;
      if (back) { render(); setStatus("رجع «" + back.name + "».", "ok"); }
      else setStatus("مقدرتش أرجّعه — يمكن اتمسح من السلة.", "bad");
      btn.remove();
    });
    anchor.parentElement.insertBefore(btn, anchor.nextSibling);
  }

  function render() {
    var box = $("cu-list");
    if (!box) return;
    var all = load();
    var query = String((($("cu-search") || {}).value || "")).trim();
    var list = all.filter(function (item) { return matches(item, query); });

    var count = $("cu-count");
    if (count) {
      count.textContent = all.length
        ? "عندك " + fmt(all.length) + " عميل" + (query ? " — ظاهر " + fmt(list.length) : "")
        : "";
    }

    box.innerHTML = "";
    if (!all.length) {
      var empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "لسه مفيش عملاء. اكتب اسم العميل ودوس «ضيف العميل» — الرقم والملاحظة اختياريين.";
      box.appendChild(empty);
      return;
    }
    if (!list.length) {
      var none = document.createElement("p");
      none.className = "hint";
      none.textContent = "مفيش عميل بالاسم أو الرقم ده.";
      box.appendChild(none);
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
      meta.textContent = [item.phone, item.note].filter(Boolean).join(" · ") || "من غير رقم";
      main.appendChild(name);
      main.appendChild(meta);

      row.appendChild(main);

      var phone = digits(item.phone);
      if (phone.length >= 8) {
        var wa = document.createElement("a");
        wa.className = "mini";
        wa.href = "https://wa.me/" + phone;
        wa.target = "_blank";
        wa.rel = "noopener noreferrer";
        wa.textContent = "واتساب";
        row.appendChild(wa);
      }

      var del = document.createElement("button");
      del.type = "button";
      del.className = "mini danger";
      del.textContent = "احذف";
      del.addEventListener("click", function () {
        var next = load().filter(function (row2) { return row2.id !== item.id; });
        save(next);
        var entry = window.CoreData && window.CoreData.trashPush ? window.CoreData.trashPush("customers", item) : null;
        render();
        setStatus("اتمسح «" + item.name + "».", "ok");
        if (entry) showUndo(entry);
      });
      row.appendChild(del);

      box.appendChild(row);
    });
  }

  function init() {
    var add = $("cu-add");
    if (!add) return;
    if (!add.dataset.bound) {
      add.dataset.bound = "1";
      add.addEventListener("click", function () {
        var name = String((($("cu-name") || {}).value || "")).trim();
        var phone = String((($("cu-phone") || {}).value || "")).trim();
        var note = String((($("cu-note") || {}).value || "")).trim();
        if (name.length < 2) { setStatus("اكتب اسم العميل الأول.", "bad"); return; }
        var list = load();
        list.unshift({ id: "c" + Date.now(), name: name.slice(0, 80), phone: phone.slice(0, 20), note: note.slice(0, 120), added: Date.now() });
        save(list);
        ["cu-name", "cu-phone", "cu-note"].forEach(function (id) { if ($(id)) $(id).value = ""; });
        render();
        setStatus("اتضاف «" + name + "» للسجل.", "ok");
      });
      var search = $("cu-search");
      if (search) search.addEventListener("input", render);
      var copy = $("cu-copy");
      if (copy) copy.addEventListener("click", function () {
        var all = load();
        if (!all.length) { setStatus("مفيش عملاء تنسخهم لسه.", "bad"); return; }
        copyText(listText(all), function () { setStatus("قايمة العملاء اتنسخت ✓", "ok"); });
      });
    }
    render();
  }

  // أي كتابة في التخزين (فاتورة بتسجّل عميل، أو تعديل من المحادثة) بتحدّث القايمة على طول
  document.addEventListener("core:data", function (event) {
    var key = event && event.detail && event.detail.key;
    if (key && String(key).indexOf("customers") !== 0) return;
    try { render(); } catch (error) {}
  });

  window.CoreCustomers = { init: init, load: load, listText: listText, render: render };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else setTimeout(init, 0);
})();
