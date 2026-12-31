/* الاشتراكات */
(function () {
  "use strict";
  var KEY = "subs.v1";
  var $ = function (id) { return document.getElementById(id); };
  var el = function (t, c, x) { var n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };

  var S = load();
  function load() {
    try {
      var d = JSON.parse(localStorage.getItem(KEY) || "null");
      if (d && d.items) return d;
    } catch (e) {}
    return { items: [] };
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  function toast(m) {
    var t = $("toast"); t.textContent = m; t.hidden = false;
    clearTimeout(t._t); t._t = setTimeout(function () { t.hidden = true; }, 2300);
  }
  function num(v) { var n = parseFloat(String(v).replace(/[^\d.\-]/g, "")); return isFinite(n) ? n : 0; }
  function money(n) { return (Math.round(n * 100) / 100).toLocaleString("en-US") + " ج.م"; }
  function today() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function toUTC(iso) { var p = String(iso).split("-"); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function addDays(iso, n) {
    var d = new Date(toUTC(iso)); d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function addMonths(iso, n) {
    var p = iso.split("-");
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    d.setUTCMonth(d.getUTCMonth() + n);
    return d.toISOString().slice(0, 10);
  }
  function daysTo(iso) { return Math.round((toUTC(iso) - toUTC(today())) / 86400000); }
  function fdate(iso) { if (!iso) return "—"; var p = iso.split("-"); return p[2] + "/" + p[1] + "/" + p[0]; }
  function monthly(i) {
    var a = Number(i.amount) || 0;
    if (i.cycle === "yearly") return a / 12;
    if (i.cycle === "weekly") return a * 52 / 12;
    return a;
  }

  function render() {
    var active = S.items.filter(function (i) { return i.active !== false; });
    var m = active.reduce(function (a, i) { return a + monthly(i); }, 0);
    $("kMonth").textContent = money(m);
    $("kYear").textContent = money(m * 12);
    $("kCount").textContent = active.length;

    var q = ($("search").value || "").trim().toLowerCase();
    var f = $("filter").value;
    var list = S.items.filter(function (i) {
      if (f === "active" && i.active === false) return false;
      if (f === "soon" && (i.active === false || daysTo(i.next) > 7)) return false;
      if (!q) return true;
      return (i.name + " " + (i.cat || "")).toLowerCase().indexOf(q) > -1;
    }).sort(function (a, b) { return (a.next || "9999") < (b.next || "9999") ? -1 : 1; });

    var box = $("list");
    box.innerHTML = "";
    if (!list.length) {
      box.appendChild(el("p", "empty", S.items.length ? "مفيش نتائج" : "مفيش اشتراكات — ضيف أول واحد من فوق"));
    }
    list.forEach(function (i) {
      var row = el("div", "debt they" + (i.active === false ? " done" : ""));
      var top = el("div", "d-top");
      top.appendChild(el("b", null, i.name));
      top.appendChild(el("span", "amt", money(monthly(i)) + "/شهر"));
      row.appendChild(top);
      var d = daysTo(i.next);
      var sub = el("div", "d-sub", money(i.amount) + " كل " + ({ monthly: "شهر", yearly: "سنة", weekly: "أسبوع" }[i.cycle] || "شهر") +
        " · تجديد " + fdate(i.next) + (i.cat ? " · " + i.cat : ""));
      row.appendChild(sub);

      var acts = el("div", "d-acts");
      if (i.active !== false) {
        var tag = el("span", "pill " + (d < 0 ? "late" : d <= 7 ? "part" : ""),
          d < 0 ? "فات " + Math.abs(d) + " يوم" : d === 0 ? "النهاردة" : "باقي " + d + " يوم");
        acts.appendChild(tag);
      } else acts.appendChild(el("span", "pill done", "متوقف"));

      var paid = el("button", "btn btn-sm", "جدد");
      paid.type = "button";
      paid.addEventListener("click", function () {
        i.next = i.cycle === "yearly" ? addMonths(i.next || today(), 12)
          : i.cycle === "weekly" ? addDays(i.next || today(), 7)
          : addMonths(i.next || today(), 1);
        save(); render(); toast("اتجدد " + i.name + " لحد " + fdate(i.next));
      });
      acts.appendChild(paid);

      var stop = el("button", "btn btn-sm btn-ghost", i.active === false ? "شغّله" : "وقفه");
      stop.type = "button";
      stop.addEventListener("click", function () {
        i.active = i.active === false; save(); render();
      });
      acts.appendChild(stop);

      var del = el("button", "btn btn-sm btn-danger", "×");
      del.type = "button";
      del.addEventListener("click", function () {
        if (!confirm("تحذف " + i.name + "؟")) return;
        S.items = S.items.filter(function (x) { return x !== i; });
        save(); render();
      });
      acts.appendChild(del);
      row.appendChild(acts);
      box.appendChild(row);
    });

    var soon = S.items.filter(function (i) { return i.active !== false && daysTo(i.next) <= 7; }).length;
    $("hint").textContent = soon ? soon + " اشتراك بيتجدد خلال أسبوع · التكلفة الشهرية " + money(m) : "مفيش تجديد خلال أسبوع · التكلفة الشهرية " + money(m);
  }

  function add() {
    var name = $("sName").value.trim();
    var amount = num($("sAmount").value);
    if (!name) { toast("اكتب اسم الاشتراك"); return; }
    if (amount <= 0) { toast("اكتب مبلغ"); return; }
    S.items.push({
      id: "s" + Date.now(),
      name: name, amount: amount, cycle: $("sCycle").value,
      next: $("sNext").value || addMonths(today(), 1),
      cat: $("sCat").value.trim(), active: true
    });
    save();
    $("sName").value = ""; $("sAmount").value = ""; $("sCat").value = "";
    render(); toast("اتضاف");
  }

  function exportJson() {
    var blob = new Blob([JSON.stringify(S, null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "subs-" + today() + ".json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    toast("نزلت النسخة");
  }

  document.addEventListener("DOMContentLoaded", function () {
    $("sNext").value = addMonths(today(), 1);
    $("btnAdd").addEventListener("click", add);
    $("btnExport").addEventListener("click", exportJson);
    $("btnImport").addEventListener("click", function () { $("file").click(); });
    $("file").addEventListener("change", function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          var d = JSON.parse(r.result);
          if (!d || !d.items) throw new Error("bad");
          if (!confirm("استرجاع " + d.items.length + " اشتراك؟")) return;
          S = { items: d.items }; save(); render(); toast("تم");
        } catch (err) { toast("الملف مش نسخة صحيحة"); }
      };
      r.readAsText(f); e.target.value = "";
    });
    $("search").addEventListener("input", render);
    $("filter").addEventListener("change", render);
    render();
  });
})();
