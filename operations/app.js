(function () {
  "use strict";
  var LIMIT = "مجاني بلا حد · محلي";
  var page = null;
  var STATUS = ["قيد التحضير", "مع المندوب", "تم التسليم"];

  function read(name, fallback) {
    /* المواعيد: مصدرها الوحيد CoreData (مجموعة appointments) */
    if (name === "ops.appts") { try { var ca = CoreData.appts(); if (ca && ca.length) return ca; } catch (e) {} }
    try { var raw = CoreTenant.get(name, null); return raw == null ? fallback : raw; }
    catch (e) { return fallback; }
  }
  function write(name, value) {
    if (name === "ops.appts") { try { if (window.CoreData && CoreData.write) { CoreData.write("ops.appts", value); return; } } catch (e) {} }
    CoreTenant.set(name, value);
  }
  /* ترحيل مرة واحدة: مواعيد قديمة في tool_state والمجموعة فاضية */
  function migrateAppts() {
    try {
      /* الترحيل مرة واحدة بس: من غير كده النسخة القديمة بترجّع الصفوف اللي اتمسحت */
      if (localStorage.getItem("core.legacy.done.ops.appts")) return 0;
      localStorage.setItem("core.legacy.done.ops.appts", "1");
      if (((JSON.parse(localStorage.getItem("core.api.state.v1") || "{}") || {})["appointments"] || {}).seeded) return 0;
      if (!window.CoreData || !CoreData.appts) return 0;
      if (CoreData.appts().length) return 0;
      var old = CoreTenant.get("ops.appts", []);
      if (old && old.length) { CoreData.write("ops.appts", old); return old.length; }
    } catch (e) {}
    return 0;
  }
  try { migrateAppts(); } catch (e) {}
  function money(n) { return (Number(n) || 0).toLocaleString("ar-EG", { maximumFractionDigits: 2 }); }
  function esc(v) { return String(v == null ? "" : v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }
  function today() {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + m + "-" + day;
  }


  /* ---------------- المواعيد ---------------- */
  function panelAppts() {
    var list = read("ops.appts", []).slice().sort(function (a, b) {
      return (a.date + " " + (a.time || "")).localeCompare(b.date + " " + (b.time || ""));
    });
    var day = today();
    var rows = list.map(function (row, index) {
      var late = !row.done && row.date < day;
      var chip = row.done ? "<span class='op-chip'>تم</span>" : (late ? "<span class='op-chip op-chip--bad'>فات</span>" : "<span class='op-chip op-chip--warn'>جاي</span>");
      return "<tr class='" + (row.done ? "op-done" : "") + "'><td>" + esc(row.title) + "</td><td>" + esc(row.date) + "</td><td class='op-num'>" + esc(row.time || "—") + "</td>" +
        "<td>" + chip + "</td>" +
        "<td><button class='op-btn op-btn--g op-btn--sm' type='button' data-adone='" + index + "'>" + (row.done ? "رجّع" : "تم") + "</button> " +
        "<button class='op-btn op-btn--g op-btn--sm' type='button' data-adel='" + index + "'>حذف</button></td></tr>";
    }).join("");
    var todayCount = list.filter(function (r) { return r.date === day && !r.done; }).length;
    var lateCount = list.filter(function (r) { return !r.done && r.date < day; }).length;
    return '<section class="op-card"><div class="op-head"><h2>المواعيد</h2><span class="op-chip">' + list.length + ' موعد</span></div><div class="op-body">' +
      '<div class="op-form"><input class="op-in" id="op-a-title" placeholder="الموعد / الشخص"><input class="op-in" id="op-a-date" type="date" value="' + day + '"><input class="op-in" id="op-a-time" type="time"><button class="op-btn" type="button" id="op-a-add">أضف موعد</button></div>' +
      '<div class="op-form op-form--2"><input class="op-in" id="op-a-note" placeholder="ملاحظة (اختياري)"><span class="op-hint">النهارده: ' + money(todayCount) + ' موعد — فايت: ' + money(lateCount) + '</span></div>' +
      (list.length ? '<table class="op-table"><thead><tr><th>الموعد</th><th>التاريخ</th><th>الساعة</th><th>الحالة</th><th></th></tr></thead><tbody>' + rows + "</tbody></table>" : '<p class="op-empty">مفيش مواعيد — ضيف أول موعد.</p>') +
      '</div></section>';
  }

  /* ---------------- قائمة التسوق ---------------- */
  function panelShop() {
    var list = read("ops.shop", []);
    var rows = list.map(function (row, index) {
      return "<tr class='" + (row.done ? "op-done" : "") + "'><td><input type='checkbox' data-scheck='" + index + "'" + (row.done ? " checked" : "") + "></td>" +
        "<td>" + esc(row.name) + "</td><td class='op-num'>" + money(row.qty) + "</td><td class='op-num'>" + money(row.price) + "</td>" +
        "<td class='op-num'>" + money((Number(row.qty) || 0) * (Number(row.price) || 0)) + "</td>" +
        "<td><button class='op-btn op-btn--g op-btn--sm' type='button' data-sdel='" + index + "'>حذف</button></td></tr>";
    }).join("");
    var open = list.filter(function (r) { return !r.done; });
    var total = open.reduce(function (sum, r) { return sum + (Number(r.qty) || 0) * (Number(r.price) || 0); }, 0);
    return '<section class="op-card"><div class="op-head"><h2>قائمة التسوق</h2><span class="op-chip">' + open.length + ' لسه</span></div><div class="op-body">' +
      '<div class="op-form"><input class="op-in" id="op-s-name" placeholder="الصنف"><input class="op-in op-num" id="op-s-qty" type="number" placeholder="الكمية" value="1"><input class="op-in op-num" id="op-s-price" type="number" placeholder="سعر الوحدة"><button class="op-btn" type="button" id="op-s-add">أضف</button></div>' +
      (list.length ? '<table class="op-table"><thead><tr><th>✓</th><th>الصنف</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th><th></th></tr></thead><tbody>' + rows + "</tbody></table>" : '<p class="op-empty">القايمة فاضية.</p>') +
      '<div class="op-out">إجمالي اللي لسه: ' + money(total) + '</div>' +
      (list.some(function (r) { return r.done; }) ? '<p class="op-hint"><button class="op-btn op-btn--g op-btn--sm" type="button" id="op-s-clear">امسح اللي خلص</button></p>' : "") +
      '</div></section>';
  }

  /* ---------------- حاسبة الأجور ---------------- */
  function panelWage() {
    var s = read("ops.wage", { rate: 0, hours: 8, days: 26, ot: 0, otRate: 1.5 });
    return '<section class="op-card"><div class="op-head"><h2>حاسبة الأجور</h2><span class="op-chip">أجر بالساعة</span></div><div class="op-body">' +
      '<div class="op-form"><input class="op-in op-num" id="op-w-rate" type="number" placeholder="أجر الساعة" value="' + s.rate + '"><input class="op-in op-num" id="op-w-hours" type="number" placeholder="ساعات اليوم" value="' + s.hours + '"><input class="op-in op-num" id="op-w-days" type="number" placeholder="أيام الشهر" value="' + s.days + '"><button class="op-btn" type="button" id="op-w-calc">احسب</button></div>' +
      '<div class="op-form op-form--2"><input class="op-in op-num" id="op-w-ot" type="number" placeholder="ساعات إضافي في الشهر" value="' + s.ot + '"><input class="op-in op-num" id="op-w-otrate" type="number" step="0.1" placeholder="معامل الإضافي" value="' + s.otRate + '"></div>' +
      '<div class="op-out" id="op-w-out">—</div>' +
      '<p class="op-hint">الشهري = (أجر الساعة × ساعات اليوم × أيام الشهر) + (ساعات الإضافي × أجر الساعة × معامل الإضافي).</p>' +
      '</div></section>';
  }

  /* ---------------- التوصيل ---------------- */
  function panelDeliv() {
    var list = read("ops.deliv", []);
    var rows = list.map(function (row, index) {
      var cls = row.status === "تم التسليم" ? "op-chip" : (row.status === "مع المندوب" ? "op-chip op-chip--warn" : "op-chip op-chip--bad");
      var next = STATUS[(STATUS.indexOf(row.status) + 1) % STATUS.length];
      return "<tr><td>" + esc(row.code) + "</td><td>" + esc(row.customer) + "</td><td>" + esc(row.area) + "</td><td class='op-num'>" + money(row.fee) + "</td>" +
        "<td><span class='" + cls + "'>" + esc(row.status) + "</span></td>" +
        "<td><button class='op-btn op-btn--g op-btn--sm' type='button' data-dnext='" + index + "'>" + esc(next) + "</button> " +
        "<button class='op-btn op-btn--g op-btn--sm' type='button' data-ddel='" + index + "'>حذف</button></td></tr>";
    }).join("");
    var pending = list.filter(function (r) { return r.status !== "تم التسليم"; });
    var fees = list.filter(function (r) { return r.status === "تم التسليم"; }).reduce(function (sum, r) { return sum + (Number(r.fee) || 0); }, 0);
    return '<section class="op-card"><div class="op-head"><h2>التوصيل</h2><span class="op-chip">' + pending.length + ' في الطريق</span></div><div class="op-body">' +
      '<div class="op-form"><input class="op-in" id="op-d-code" placeholder="رقم الطلب"><input class="op-in" id="op-d-cust" placeholder="العميل"><input class="op-in" id="op-d-area" placeholder="المنطقة"><button class="op-btn" type="button" id="op-d-add">أضف طلب</button></div>' +
      '<div class="op-form op-form--2"><input class="op-in op-num" id="op-d-fee" type="number" placeholder="رسوم التوصيل"><input class="op-in" id="op-d-phone" placeholder="تليفون (اختياري)"></div>' +
      (list.length ? '<table class="op-table"><thead><tr><th>الطلب</th><th>العميل</th><th>المنطقة</th><th>الرسوم</th><th>الحالة</th><th></th></tr></thead><tbody>' + rows + "</tbody></table>" : '<p class="op-empty">مفيش طلبات توصيل.</p>') +
      '<div class="op-out">رسوم اتسلّمت: ' + money(fees) + '</div>' +
      '</div></section>';
  }

  /* ---------------- تقرير سريع ---------------- */
  function panelReport() {
    var day = today();
    var appts = read("ops.appts", []);
    var shop = read("ops.shop", []);
    var deliv = read("ops.deliv", []);
    var wage = read("ops.wage", { rate: 0, hours: 8, days: 26, ot: 0, otRate: 1.5 });
    var month = (Number(wage.rate) || 0) * (Number(wage.hours) || 0) * (Number(wage.days) || 0) +
      (Number(wage.ot) || 0) * (Number(wage.rate) || 0) * (Number(wage.otRate) || 0);
    var openShop = shop.filter(function (r) { return !r.done; });
    var shopTotal = openShop.reduce(function (sum, r) { return sum + (Number(r.qty) || 0) * (Number(r.price) || 0); }, 0);
    var pending = deliv.filter(function (r) { return r.status !== "تم التسليم"; });
    var late = appts.filter(function (r) { return !r.done && r.date < day; });
    var lines = [
      "تقرير " + day,
      "• مواعيد النهارده: " + money(appts.filter(function (r) { return r.date === day && !r.done; }).length),
      "• مواعيد فايتة: " + money(late.length),
      "• طلبات توصيل مفتوحة: " + money(pending.length),
      "• رسوم توصيل اتسلّمت: " + money(deliv.filter(function (r) { return r.status === "تم التسليم"; }).reduce(function (s, r) { return s + (Number(r.fee) || 0); }, 0)),
      "• قايمة التسوق: " + money(openShop.length) + " صنف بإجمالي " + money(shopTotal),
      "• الشهري المتوقع من الأجور: " + money(month)
    ];
    return '<section class="op-card"><div class="op-head"><h2>تقرير سريع</h2><span class="op-chip">من بيانات التابات</span></div><div class="op-body">' +
      '<div class="op-report" id="op-r-text">' + esc(lines.join("\n")) + '</div>' +
      '<p class="op-hint"><button class="op-btn" type="button" id="op-r-copy">انسخ التقرير</button> <span id="op-r-msg"></span></p>' +
      '</div></section>';
  }

  function render() { if (page && page.reopen) page.reopen(); }

  function wire() {
    var aAdd = document.getElementById("op-a-add");
    if (aAdd) aAdd.addEventListener("click", function () {
      var title = document.getElementById("op-a-title").value.trim();
      if (!title) return;
      var list = read("ops.appts", []);
      list.push({
        title: title,
        date: document.getElementById("op-a-date").value || today(),
        time: document.getElementById("op-a-time").value || "",
        note: document.getElementById("op-a-note").value.trim(),
        done: false
      });
      write("ops.appts", list);
      /* التكرار في الأتمتة: نفس اللي CoreData.addTask كان بيعمله،
         من غير ما يضيف الموعد تاني (كان بيطلع صفّين لنفس الموعد). */
      try {
        if (window.CoreData && CoreData.repeat && CoreData.write) {
          var due = document.getElementById("op-a-date").value || today();
          var rep = CoreData.repeat();
          var exists = rep.some(function (r) { return String(r.title || "").trim() === title; });
          if (!exists) {
            rep.push({ title: title, every: "كل يوم", due: due, lastDone: "", from: "التشغيل" });
            CoreData.write("auto.repeat", rep);
          }
        }
      } catch (e) {}
      render();
    });
    document.querySelectorAll("[data-adone]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var list = read("ops.appts", []); var i = Number(btn.getAttribute("data-adone"));
        if (list[i]) list[i].done = !list[i].done;
        write("ops.appts", list); render();
      });
    });
    document.querySelectorAll("[data-adel]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var list = read("ops.appts", []); list.splice(Number(btn.getAttribute("data-adel")), 1); write("ops.appts", list); render();
      });
    });
    var sAdd = document.getElementById("op-s-add");
    if (sAdd) sAdd.addEventListener("click", function () {
      var name = document.getElementById("op-s-name").value.trim();
      if (!name) return;
      var list = read("ops.shop", []);
      list.push({ name: name, qty: Number(document.getElementById("op-s-qty").value) || 0, price: Number(document.getElementById("op-s-price").value) || 0, done: false });
      write("ops.shop", list); render();
    });
    document.querySelectorAll("[data-scheck]").forEach(function (box) {
      box.addEventListener("change", function () {
        var list = read("ops.shop", []); var i = Number(box.getAttribute("data-scheck"));
        if (list[i]) list[i].done = box.checked;
        write("ops.shop", list); render();
      });
    });
    document.querySelectorAll("[data-sdel]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var list = read("ops.shop", []); list.splice(Number(btn.getAttribute("data-sdel")), 1); write("ops.shop", list); render();
      });
    });
    var sClear = document.getElementById("op-s-clear");
    if (sClear) sClear.addEventListener("click", function () {
      write("ops.shop", read("ops.shop", []).filter(function (r) { return !r.done; })); render();
    });
    var wCalc = document.getElementById("op-w-calc");
    if (wCalc) wCalc.addEventListener("click", calcWage);
    ["op-w-rate", "op-w-hours", "op-w-days", "op-w-ot", "op-w-otrate"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener("input", calcWage);
    });
    var dAdd = document.getElementById("op-d-add");
    if (dAdd) dAdd.addEventListener("click", function () {
      var code = document.getElementById("op-d-code").value.trim();
      if (!code) return;
      var list = read("ops.deliv", []);
      list.push({
        code: code,
        customer: document.getElementById("op-d-cust").value.trim(),
        area: document.getElementById("op-d-area").value.trim(),
        phone: document.getElementById("op-d-phone").value.trim(),
        fee: Number(document.getElementById("op-d-fee").value) || 0,
        status: STATUS[0]
      });
      write("ops.deliv", list); render();
    });
    document.querySelectorAll("[data-dnext]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var list = read("ops.deliv", []); var i = Number(btn.getAttribute("data-dnext"));
        if (list[i]) {
          var at = STATUS.indexOf(list[i].status);
          list[i].status = STATUS[(at + 1) % STATUS.length];
        }
        write("ops.deliv", list); render();
      });
    });
    document.querySelectorAll("[data-ddel]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var list = read("ops.deliv", []); list.splice(Number(btn.getAttribute("data-ddel")), 1); write("ops.deliv", list); render();
      });
    });
    var copy = document.getElementById("op-r-copy");
    if (copy) copy.addEventListener("click", function () {
      var text = (document.getElementById("op-r-text") || {}).textContent || "";
      var msg = document.getElementById("op-r-msg");
      function done() { if (msg) msg.textContent = "اتنسخ ✓"; }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { if (msg) msg.textContent = "مش قادر أنسخ — علّم وانسخ بإيدك."; });
      } else if (msg) msg.textContent = "النسخ مش متاح في المتصفح ده — علّم وانسخ بإيدك.";
    });
  }

  function calcWage() {
    var rate = Number((document.getElementById("op-w-rate") || {}).value) || 0;
    var hours = Number((document.getElementById("op-w-hours") || {}).value) || 0;
    var days = Number((document.getElementById("op-w-days") || {}).value) || 0;
    var ot = Number((document.getElementById("op-w-ot") || {}).value) || 0;
    var otRate = Number((document.getElementById("op-w-otrate") || {}).value) || 0;
    var base = rate * hours * days;
    var extra = ot * rate * otRate;
    write("ops.wage", { rate: rate, hours: hours, days: days, ot: ot, otRate: otRate });
    var out = document.getElementById("op-w-out");
    if (out) out.textContent = "الشهري: " + money(base + extra) + " — اليومي: " + money(rate * hours) + " — الإضافي: " + money(extra);
  }

  var TOOLS = [
    { id: "appts", icon: "📅", name: "المواعيد", desc: "مواعيدك مرتّبة، وعلّم اللي خلص.", limit: LIMIT, html: panelAppts, wire: wire },
    { id: "shop", icon: "🛒", name: "قائمة التسوق", desc: "قائمة مشترياتك وتكلفتها.", limit: LIMIT, html: panelShop, wire: wire },
    { id: "wage", icon: "💵", name: "حاسبة الأجور", desc: "الأجر اليومي والشهري والإضافي.", limit: LIMIT, html: panelWage, wire: function () { wire(); calcWage(); } },
    { id: "deliv", icon: "🚚", name: "التوصيل", desc: "طلبات التوصيل وحالتها ورسومها.", limit: LIMIT, html: panelDeliv, wire: wire },
    { id: "report", icon: "⚡", name: "تقرير سريع", desc: "ملخّص النهاردة في نظرة واحدة.", limit: LIMIT, html: panelReport, wire: wire },
    { id: "weather", name: "الطقس", icon: "🌤", desc: "حرارة ورياح دلوقتي — قبل ما تخطّط توصيل.", limit: "مجاني · بدون مفتاح · ١٠٬٠٠٠ طلب/يوم", daily: 0, api: true,
      fields: [{ id: "lat", label: "خط العرض", placeholder: "30.01" }, { id: "lon", label: "خط الطول", placeholder: "31.20" }],
      run: function (v) {
        var lat = Number(v.lat) || 30.01, lon = Number(v.lon) || 31.2;
        var url = "https://api.open-meteo.com/v1/forecast?latitude=" + lat + "&longitude=" + lon + "&current=temperature_2m,wind_speed_10m,relative_humidity_2m";
        return fetch(url, { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("الخدمة ردّت بـ " + r.status); return r.json(); }).then(function (j) {
          var c = j.current || {};
          return "الحرارة: " + c.temperature_2m + "°\nالرطوبة: " + c.relative_humidity_2m + "%\nالرياح: " + c.wind_speed_10m + " كم/س\n\n— المصدر: open-meteo.com (مجاني بدون مفتاح).";
        });
      } }
  ];

  page = CoreToolkit.mountPage({
    site: "operations",
    title: "التشغيل",
    note: "كل أداة شاشتها لوحدها، ومعاها تشغيل وإيقاف، ونسخ وحذف لصاحب الصلاحية، والليميت مكتوب على كل أداة.",
    tools: TOOLS
  });
  if (window.CoreShell) CoreShell.mount({ name: "التشغيل", logo: "../shared/logo.svg", hub: "../hub/" });
  if (window.CoreSkills) CoreSkills.register({ id: "operations", name: "التشغيل", icon: "⚡", href: "../operations/", group: "التشغيل" });
})();
