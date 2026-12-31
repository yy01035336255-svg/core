/* دفتر الديون — كل حاجة على الجهاز */
(function () {
  "use strict";
  var KEY = "dayn.v1";
  var $ = function (id) { return document.getElementById(id); };
  var el = function (t, c, x) { var n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };

  var S = load();
  function load() {
    try {
      var d = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!d) return { debts: [] };
      return { debts: d.debts || [] };
    } catch (e) { return { debts: [] }; }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast("المساحة اتملّت"); }
  }
  var toastT = null;
  function toast(m) {
    var t = $("toast"); t.textContent = m; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, 2300);
  }
  function money(n) {
    return (Number(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ج.م";
  }
  function num(v) { var n = parseFloat(String(v).replace(/[^\d.\-]/g, "")); return isFinite(n) ? n : 0; }
  function today() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function fdate(iso) { if (!iso) return "—"; var p = iso.split("-"); return p[2] + "/" + p[1] + "/" + p[0]; }
  function daysBetween(a, b) {
    var pa = a.split("-"), pb = b.split("-");
    var ua = Date.UTC(+pa[0], +pa[1] - 1, +pa[2]), ub = Date.UTC(+pb[0], +pb[1] - 1, +pb[2]);
    return Math.round((ub - ua) / 86400000);
  }

  function paid(d) { return (d.payments || []).reduce(function (a, p) { return a + (Number(p.amount) || 0); }, 0); }
  function rest(d) { return Math.max(0, (Number(d.amount) || 0) - paid(d)); }
  function isDone(d) { return rest(d) <= 0.009; }
  function isLate(d) { return !isDone(d) && d.due && d.due < today(); }

  /* ---------------- الرسم ---------------- */
  function renderBook() {
    var they = 0, me = 0;
    S.debts.forEach(function (d) {
      if (isDone(d)) return;
      if (d.dir === "they") they += rest(d); else me += rest(d);
    });
    $("kThey").textContent = money(they);
    $("kMe").textContent = money(me);
    var net = they - me;
    $("kNet").textContent = (net >= 0 ? "" : "−") + money(Math.abs(net));
    $("kNet").style.color = net >= 0 ? "#0f7b3f" : "#b91c1c";

    var q = ($("search").value || "").trim().toLowerCase();
    var f = $("filter").value;
    var list = S.debts.filter(function (d) {
      if (f === "open" && isDone(d)) return false;
      if (f === "they" && (d.dir !== "they" || isDone(d))) return false;
      if (f === "me" && (d.dir !== "me" || isDone(d))) return false;
      if (f === "done" && !isDone(d)) return false;
      if (f === "late" && !isLate(d)) return false;
      if (!q) return true;
      return (d.name + " " + (d.note || "") + " " + d.amount).toLowerCase().indexOf(q) > -1;
    }).sort(function (a, b) {
      var ad = isDone(a) ? 1 : 0, bd = isDone(b) ? 1 : 0;
      if (ad !== bd) return ad - bd;
      return (b.date || "").localeCompare(a.date || "");
    });

    var box = $("list");
    box.innerHTML = "";
    if (!list.length) {
      box.appendChild(el("p", "empty", S.debts.length ? "مفيش نتائج للفلتر ده" : "الدفتر فاضي — سجّل أول دين من تاب «+ دين»"));
      return;
    }
    list.forEach(function (d) {
      var row = el("div", "debt " + d.dir + (isDone(d) ? " done" : ""));
      var top = el("div", "d-top");
      top.appendChild(el("b", null, d.name));
      top.appendChild(el("span", "amt", money(rest(d)) + (isDone(d) ? "" : " من " + money(d.amount))));
      row.appendChild(top);

      var sub = el("div", "d-sub", (d.dir === "they" ? "ليه عندي" : "عليّ") + " · " + fdate(d.date) +
        (d.due ? " · استحقاق " + fdate(d.due) : "") + (d.note ? " · " + d.note : ""));
      row.appendChild(sub);

      var tags = el("div", "d-acts");
      if (isDone(d)) tags.appendChild(el("span", "pill done", "خلصت"));
      else if (isLate(d)) tags.appendChild(el("span", "pill late", "متأخر " + Math.abs(daysBetween(d.due, today())) + " يوم"));
      else if (paid(d) > 0) tags.appendChild(el("span", "pill part", "مدفوع " + money(paid(d))));

      var bPay = el("button", "btn btn-sm", "دفعة");
      bPay.type = "button"; bPay.addEventListener("click", function () { openDetail(d.id); });
      tags.appendChild(bPay);

      if (!isDone(d)) {
        var bAll = el("button", "btn btn-sm", "خلصت");
        bAll.type = "button";
        bAll.addEventListener("click", function () {
          d.payments = d.payments || [];
          d.payments.push({ date: today(), amount: rest(d) });
          save(); renderBook(); toast("اتقفلت: " + d.name);
        });
        tags.appendChild(bAll);
      }
      var bOpen = el("button", "btn btn-sm btn-ghost", "تفاصيل");
      bOpen.type = "button"; bOpen.addEventListener("click", function () { openDetail(d.id); });
      tags.appendChild(bOpen);
      row.appendChild(tags);
      box.appendChild(row);
    });
  }

  function openDetail(id) {
    var d = S.debts.find(function (x) { return x.id === id; });
    if (!d) return;
    $("mTitle").textContent = d.name + " · " + money(rest(d));
    var body = $("mBody");
    body.innerHTML = "";

    var info = el("p", "hint", (d.dir === "they" ? "ليه عندي" : "عليّ") + " · المبلغ " + money(d.amount) +
      " · مدفوع " + money(paid(d)) + " · " + fdate(d.date) + (d.note ? " · " + d.note : ""));
    body.appendChild(info);

    var listBox = el("div");
    (d.payments || []).forEach(function (p, i) {
      var row = el("div", "pay");
      row.appendChild(el("span", null, fdate(p.date)));
      row.appendChild(el("b", null, money(p.amount)));
      var del = el("button", "btn btn-sm btn-danger", "×");
      del.type = "button";
      del.addEventListener("click", function () {
        d.payments.splice(i, 1); save(); openDetail(d.id); renderBook();
      });
      row.appendChild(del);
      listBox.appendChild(row);
    });
    if (!(d.payments || []).length) listBox.appendChild(el("p", "hint", "مفيش دفعات لسه."));
    body.appendChild(listBox);

    var fld = el("label", "fld");
    fld.appendChild(el("span", null, "دفعة جديدة (ج.م)"));
    var inp = document.createElement("input");
    inp.inputMode = "decimal"; inp.placeholder = String(Math.round(rest(d)));
    fld.appendChild(inp);
    body.appendChild(fld);

    var acts = el("div", "actions");
    var add = el("button", "btn btn-primary", "سجّل الدفعة");
    add.type = "button";
    add.addEventListener("click", function () {
      var v = num(inp.value);
      if (v <= 0) { toast("اكتب مبلغ أكبر من صفر"); return; }
      d.payments = d.payments || [];
      d.payments.push({ date: today(), amount: Math.min(v, rest(d)) });
      save(); renderBook(); openDetail(d.id);
      toast("اتسجلت دفعة " + money(v));
    });
    acts.appendChild(add);

    if (d.phone) {
      var wa = el("button", "btn", "نص تنبيه");
      wa.type = "button";
      wa.addEventListener("click", function () {
        var txt = "أهلاً " + d.name + "، فاضل " + money(rest(d)) + " من " + (d.note || "الحساب") +
          ". تحب نظبطها امتى؟";
        copyText(txt);
      });
      acts.appendChild(wa);
    }

    var del = el("button", "btn btn-danger", "احذف الدين");
    del.type = "button";
    del.addEventListener("click", function () {
      if (!confirm("تحذف دين " + d.name + " نهائي؟")) return;
      S.debts = S.debts.filter(function (x) { return x.id !== d.id; });
      save(); closeModal(); renderBook();
      toast("اتحذف");
    });
    acts.appendChild(del);
    body.appendChild(acts);

    $("modal").hidden = false;
  }

  function copyText(txt) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () { toast("اتنقل النص — الصقه في واتساب"); },
        function () { fallbackCopy(txt); });
    } else fallbackCopy(txt);
  }
  function fallbackCopy(txt) {
    var ta = document.createElement("textarea");
    ta.value = txt; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); toast("اتنقل النص"); } catch (e) { toast("مقدرتش أنقل — انسخه بإيدك"); }
    ta.remove();
  }

  function closeModal() { $("modal").hidden = true; }

  /* ---------------- إضافة ---------------- */
  function addDebt() {
    var name = $("dName").value.trim();
    var amount = num($("dAmount").value);
    if (!name) { toast("اكتب اسم الشخص"); return; }
    if (amount <= 0) { toast("اكتب مبلغ أكبر من صفر"); return; }
    S.debts.unshift({
      id: "d" + Date.now() + Math.floor(Math.random() * 999),
      dir: $("dDir").value, name: name, phone: $("dPhone").value.trim(),
      amount: amount, date: $("dDate").value || today(), due: $("dDue").value || "",
      note: $("dNote").value.trim(), payments: [], created: Date.now()
    });
    save();
    $("dAmount").value = ""; $("dNote").value = ""; $("dDue").value = "";
    renderBook(); renderPeople(); show("book");
    toast("اتسجل الدين");
  }

  /* ---------------- الناس ---------------- */
  function renderPeople() {
    var map = {};
    S.debts.forEach(function (d) {
      var k = d.name.trim();
      if (!map[k]) map[k] = { name: k, phone: d.phone || "", they: 0, me: 0, count: 0 };
      map[k].count++;
      if (d.phone && !map[k].phone) map[k].phone = d.phone;
      if (!isDone(d)) {
        if (d.dir === "they") map[k].they += rest(d); else map[k].me += rest(d);
      }
    });
    var arr = Object.keys(map).map(function (k) { return map[k]; })
      .sort(function (a, b) { return (b.they + b.me) - (a.they + a.me); });

    var box = $("peopleBox");
    box.innerHTML = "";
    if (!arr.length) { box.appendChild(el("p", "empty", "مفيش أسماء لسه")); return; }
    arr.forEach(function (p) {
      var row = el("div", "row-item debt they");
      var top = el("div", "d-top");
      top.appendChild(el("b", null, p.name));
      var net = p.they - p.me;
      var amt = el("span", "amt", (net >= 0 ? "ليه " : "عليه ") + money(Math.abs(net)));
      amt.style.color = net >= 0 ? "#0f7b3f" : "#b91c1c";
      top.appendChild(amt);
      row.appendChild(top);
      row.appendChild(el("div", "d-sub", p.count + " حركة" + (p.phone ? " · " + p.phone : "")));
      box.appendChild(row);
    });

    var dl = $("peopleList");
    dl.innerHTML = "";
    arr.forEach(function (p) { dl.appendChild(new Option(p.name, p.name)); });

    var restore = el("button", "btn btn-ghost", "استرجاع نسخة احتياطية");
    restore.type = "button";
    restore.style.marginTop = "10px";
    restore.addEventListener("click", function () { $("importFile").click(); });
    box.appendChild(restore);

    var file = document.createElement("input");
    file.type = "file"; file.accept = "application/json,.json"; file.id = "importFile"; file.hidden = true;
    file.addEventListener("change", function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          var d = JSON.parse(r.result);
          if (!d || !d.debts) throw new Error("bad");
          if (!confirm("استرجاع " + d.debts.length + " دين؟ البيانات الحالية هتتستبدل.")) return;
          S = { debts: d.debts }; save(); renderBook(); renderPeople(); toast("تم الاسترجاع");
        } catch (err) { toast("الملف مش نسخة صحيحة"); }
      };
      r.readAsText(f);
      e.target.value = "";
    });
    box.appendChild(file);
  }

  function exportBackup() {
    var blob = new Blob([JSON.stringify(S, null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "dayn-" + today() + ".json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    toast("نزلت النسخة");
  }

  function show(v) {
    Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (b) {
      b.classList.toggle("on", b.dataset.view === v);
    });
    Array.prototype.forEach.call(document.querySelectorAll(".view"), function (s) {
      s.classList.toggle("on", s.id === "view-" + v);
    });
    if (v === "people") renderPeople();
    if (v === "book") renderBook();
    window.scrollTo(0, 0);
  }

  function bind() {
    Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (b) {
      b.addEventListener("click", function () { show(b.dataset.view); });
    });
    $("btnAdd").addEventListener("click", addDebt);
    $("btnClearNew").addEventListener("click", function () {
      ["dName", "dPhone", "dAmount", "dNote", "dDue"].forEach(function (id) { $(id).value = ""; });
    });
    $("search").addEventListener("input", renderBook);
    $("filter").addEventListener("change", renderBook);
    $("btnBackup").addEventListener("click", exportBackup);
    $("mClose").addEventListener("click", closeModal);
    $("modal").addEventListener("click", function (e) { if (e.target === $("modal")) closeModal(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeModal(); });
  }

  document.addEventListener("DOMContentLoaded", function () {
    bind();
    $("dDate").value = today();
    renderBook();
    renderPeople();
  });
})();
