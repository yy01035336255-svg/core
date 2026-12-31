/* مخطط المشروع — مهام على خط زمني */
(function () {
  "use strict";
  var KEY = "gantt.v1";
  var $ = function (id) { return document.getElementById(id); };
  var el = function (t, c, x) { var n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };

  var S = load();
  function load() {
    try {
      var d = JSON.parse(localStorage.getItem(KEY) || "null");
      if (d && d.tasks) return d;
    } catch (e) {}
    return { name: "", tasks: [] };
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  function toast(m) {
    var t = $("toast"); t.textContent = m; t.hidden = false;
    clearTimeout(t._t); t._t = setTimeout(function () { t.hidden = true; }, 2300);
  }
  function today() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function toUTC(iso) {
    var p = String(iso).split("-");
    return Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }
  function addDays(iso, n) {
    var d = new Date(toUTC(iso));
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function dayDiff(a, b) { return Math.round((toUTC(b) - toUTC(a)) / 86400000); }
  function fdate(iso) { if (!iso) return "—"; var p = iso.split("-"); return p[2] + "/" + p[1]; }

  /* جدولة: كل مهمة ليها تبعية بتبدأ بعد ما اللي قبلها يخلص */
  function schedule() {
    var byId = {};
    S.tasks.forEach(function (t) { byId[t.id] = t; });
    var out = [];
    S.tasks.forEach(function (t) {
      var start = t.start || today();
      if (t.dep && byId[t.dep]) {
        var dep = out.find(function (x) { return x.id === t.dep; });
        if (dep) {
          var after = addDays(dep.end, 1);
          if (after > start) start = after;
        }
      }
      var days = Math.max(1, Number(t.days) || 1);
      out.push({
        id: t.id, name: t.name || "(مهمة)", owner: t.owner || "",
        start: start, days: days, end: addDays(start, days - 1),
        progress: Math.max(0, Math.min(100, Number(t.progress) || 0)),
        dep: t.dep || ""
      });
    });
    return out;
  }

  function render() {
    $("pname").value = S.name || "";
    renderTasks();
    renderGantt();
  }

  function renderTasks() {
    var box = $("taskList");
    box.innerHTML = "";
    if (!S.tasks.length) {
      box.appendChild(el("p", "empty", "مفيش مهام — اضغط «+ مهمة» أو «مثال جاهز»"));
      return;
    }
    S.tasks.forEach(function (t, i) {
      var card = el("div", "task");
      var head = el("div", "t-head");
      head.appendChild(el("b", null, (i + 1) + ". " + (t.name || "مهمة جديدة")));
      var del = el("button", "btn btn-sm btn-danger", "×");
      del.type = "button";
      del.addEventListener("click", function () {
        S.tasks.splice(i, 1);
        S.tasks.forEach(function (x) { if (x.dep === t.id) x.dep = ""; });
        save(); render();
      });
      head.appendChild(del);
      card.appendChild(head);

      var g = el("div", "row2");
      function fld(label, node) {
        var l = el("label", "fld");
        l.appendChild(el("span", null, label));
        l.appendChild(node);
        g.appendChild(l);
        return node;
      }
      var name = document.createElement("input");
      name.value = t.name || ""; name.placeholder = "اسم المهمة";
      name.addEventListener("input", function () { t.name = name.value; save(); renderGantt(); });
      fld("المهمة", name);

      var owner = document.createElement("input");
      owner.value = t.owner || ""; owner.placeholder = "مين مسؤول";
      owner.addEventListener("input", function () { t.owner = owner.value; save(); renderGantt(); });
      fld("المسؤول", owner);

      var start = document.createElement("input");
      start.type = "date"; start.value = t.start || today();
      start.addEventListener("change", function () { t.start = start.value; save(); renderGantt(); });
      fld("البداية", start);

      var days = document.createElement("input");
      days.inputMode = "numeric"; days.value = t.days || 1;
      days.addEventListener("input", function () { t.days = Math.max(1, Number(days.value) || 1); save(); renderGantt(); });
      fld("المدة (يوم)", days);

      var prog = document.createElement("input");
      prog.type = "range"; prog.min = "0"; prog.max = "100"; prog.step = "5"; prog.value = t.progress || 0;
      prog.addEventListener("input", function () { t.progress = Number(prog.value); save(); renderGantt(); });
      fld("الإنجاز " + (t.progress || 0) + "%", prog);

      var dep = document.createElement("select");
      dep.appendChild(new Option("— مفيش —", ""));
      S.tasks.forEach(function (o) { if (o.id !== t.id) dep.appendChild(new Option(o.name || "مهمة", o.id)); });
      dep.value = t.dep || "";
      dep.addEventListener("change", function () { t.dep = dep.value; save(); renderGantt(); });
      fld("بعد", dep);

      card.appendChild(g);
      box.appendChild(card);
    });
  }

  function renderGantt() {
    var g = $("gantt");
    g.innerHTML = "";
    var rows = schedule();
    if (!rows.length) {
      g.appendChild(el("p", "empty", "الخط الزمني هيظهر لما تضيف مهام"));
      $("sumTag").textContent = "—";
      $("rangeTag").textContent = "—";
      return;
    }
    var min = rows.reduce(function (a, r) { return r.start < a ? r.start : a; }, rows[0].start);
    var max = rows.reduce(function (a, r) { return r.end > a ? r.end : a; }, rows[0].end);
    var span = Math.max(1, dayDiff(min, addDays(max, 1)));
    var totalProg = rows.reduce(function (a, r) { return a + r.progress; }, 0) / rows.length;

    $("sumTag").textContent = rows.length + " مهمة · " + Math.round(totalProg) + "%";
    $("rangeTag").textContent = fdate(min) + " → " + fdate(max) + " · " + span + " يوم";

    /* رأس الأسابيع */
    var head = el("div", "g-head");
    var labelCol = el("div", "g-labels");
    labelCol.appendChild(el("span", "g-h", "المهمة"));
    head.appendChild(labelCol);
    var track = el("div", "g-track");
    track.dir = "ltr";
    var weeks = Math.ceil(span / 7);
    for (var w = 0; w < weeks; w++) {
      var cell = el("div", "g-week");
      cell.style.left = (w * 7 / span * 100) + "%";
      cell.style.width = (7 / span * 100) + "%";
      cell.textContent = fdate(addDays(min, w * 7));
      track.appendChild(cell);
    }
    head.appendChild(track);
    g.appendChild(head);

    var todayStr = today();
    var todayPct = null;
    if (todayStr >= min && todayStr <= max) todayPct = dayDiff(min, todayStr) / span * 100;

    rows.forEach(function (r) {
      var row = el("div", "g-row");
      var lab = el("div", "g-labels");
      var b = el("b", null, r.name);
      lab.appendChild(b);
      lab.appendChild(el("small", null, (r.owner ? r.owner + " · " : "") + r.days + " يوم · " + r.progress + "%"));
      row.appendChild(lab);

      var tr = el("div", "g-track");
      tr.dir = "ltr";
      var bar = el("div", "g-bar");
      bar.style.left = (dayDiff(min, r.start) / span * 100) + "%";
      bar.style.width = Math.max(1.5, r.days / span * 100) + "%";
      var fill = el("i");
      fill.style.width = r.progress + "%";
      bar.appendChild(fill);
      bar.title = r.name + ": " + fdate(r.start) + " → " + fdate(r.end);
      tr.appendChild(bar);
      if (todayPct != null) {
        var tl = el("div", "g-today");
        tl.style.left = todayPct + "%";
        tr.appendChild(tl);
      }
      row.appendChild(tr);
      g.appendChild(row);
    });
  }

  function sample() {
    var base = today();
    S.name = "موقع عميل — متجر ملابس";
    S.tasks = [
      { id: "t1", name: "اتفاق وتحديد المتطلبات", owner: "يوسف", start: base, days: 2, progress: 100, dep: "" },
      { id: "t2", name: "تصميم الواجهات", owner: "يوسف", start: base, days: 4, progress: 60, dep: "t1" },
      { id: "t3", name: "بناء الصفحات", owner: "يوسف", start: base, days: 6, progress: 20, dep: "t2" },
      { id: "t4", name: "المحتوى والصور", owner: "العميل", start: base, days: 3, progress: 0, dep: "t1" },
      { id: "t5", name: "الاختبار على الموبايل", owner: "يوسف", start: base, days: 2, progress: 0, dep: "t3" },
      { id: "t6", name: "التسليم والتدريب", owner: "يوسف", start: base, days: 1, progress: 0, dep: "t5" }
    ];
    save(); render(); toast("مثال جاهز — عدّل زي ما تحب");
  }

  function planText() {
    var rows = schedule();
    var lines = [S.name || "خطة مشروع", ""];
    rows.forEach(function (r, i) {
      lines.push((i + 1) + ") " + r.name + (r.owner ? " — " + r.owner : ""));
      lines.push("   من " + fdate(r.start) + " لمدة " + r.days + " يوم · إنجاز " + r.progress + "%");
    });
    var min = rows.reduce(function (a, r) { return r.start < a ? r.start : a; }, rows[0].start);
    var max = rows.reduce(function (a, r) { return r.end > a ? r.end : a; }, rows[0].end);
    lines.push("");
    lines.push("إجمالي المدة: " + Math.max(1, dayDiff(min, addDays(max, 1))) + " يوم (حتى " + fdate(max) + ")");
    return lines.join("\n");
  }

  function copy(txt) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () { toast("اتنقلت الخطة"); }, function () { fb(txt); });
    } else fb(txt);
  }
  function fb(txt) {
    var ta = document.createElement("textarea");
    ta.value = txt; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); toast("اتنقلت"); } catch (e) { toast("انسخها بإيدك"); }
    ta.remove();
  }

  function bind() {
    $("pname").addEventListener("input", function () { S.name = $("pname").value; save(); });
    $("btnAdd").addEventListener("click", function () {
      S.tasks.push({
        id: "t" + Date.now() + Math.floor(Math.random() * 99),
        name: "", owner: "", start: today(), days: 2, progress: 0, dep: ""
      });
      save(); render();
    });
    $("btnSample").addEventListener("click", sample);
    $("btnPrint").addEventListener("click", function () { window.print(); });
    $("btnPlanText").addEventListener("click", function () {
      if (!S.tasks.length) { toast("ضيف مهام الأول"); return; }
      copy(planText());
    });
    $("btnClear").addEventListener("click", function () {
      if (!confirm("تمسح كل المهام؟")) return;
      S = { name: "", tasks: [] }; save(); render();
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    bind();
    render();
  });
})();
