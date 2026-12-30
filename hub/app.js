(function () {
  "use strict";
  var grid = document.getElementById("hb-grid");

  function countLine(id) {
    if (!window.CoreData) return "—";
    var c = CoreData.counts();
    if (id === "stock") return c.stock ? (c.stock + " صنف" + (c.stockLow ? " · " + c.stockLow + " تحت الحد" : "")) : "فاضي";
    if (id === "books") return c.books ? (c.books + " فاتورة · متأخر " + c.booksDue) : "فاضي";
    if (id === "operations") return c.operations ? (c.operations + " مهمة مفتوحة") : "فاضي";
    if (id === "automation") return (c.automation || c.rules) ? (c.automation + " مستنية · " + c.rules + " قاعدة") : "فاضي";
    if (id === "data") return (c.customers || c.expenses) ? (c.customers + " عميل · مصاريف " + c.expenses) : "فاضي";
    if (id === "progress") return "٢٠ بند";
    if (id === "dev") return "١٩ أداة";
    return "شغال";
  }

  function card(site) {
    var href = site.dir ? "../" + site.dir + "/" : "../";
    var icon = '<span class="hb-card__icon" style="background:' + site.color + '">' +
      '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><g fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
      CoreSites.glyphPath(site.glyph) + "</g></svg></span>";
    return '<a class="hb-card" href="' + href + '">' +
      '<div class="hb-card__top">' + icon +
      '<div class="hb-card__names"><b>' + site.ar + "</b><span>" + site.en + "</span></div></div>" +
      '<p class="hb-card__role">' + site.role + "</p></a>";
  }

  /* ---------- hub.state: مين مقفول ومين مفتوح ----------
     الحالة كانت على الجهاز بس، فالقفل ماكانش بيوصل لجهاز تاني.
     بنسيب الكتابة المحلية زي ما هي وبنرفع نفس الحالة على الـAPI،
     والسحب بيرجّعها على أي جهاز. */
  function state() { try { return JSON.parse(localStorage.getItem("hub.state") || "{}") || {}; } catch (e) { return {}; } }
  function save(st) {
    try { localStorage.setItem("hub.state", JSON.stringify(st || {})); } catch (e) {}
    pushState();
  }
  var pushTimer = null;
  function pushState() {
    if (!window.YC || !YC.data || typeof YC.data.kvSet !== "function") return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(function () {
      try { YC.data.kvSet("hub.state", state(), "g"); } catch (e) {}
    }, 600);
  }
  /* أي قفل أو فتح بيعدي من CoreSites.setOpen — بنرفعه على طول */
  try {
    if (window.CoreSites && typeof CoreSites.setOpen === "function" && !CoreSites.__hubSynced) {
      var setOpenOrig = CoreSites.setOpen;
      CoreSites.setOpen = function (id, open) {
        var r = setOpenOrig.apply(this, arguments);
        pushState();
        return r;
      };
      CoreSites.__hubSynced = true;
    }
  } catch (e) {}
  function esc(v) { return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }







  /* ---------- منفّذ الأوامر: كلام مصري → شغل حقيقي في البرنامج الصح ---------- */
  function normDigits(t) { return String(t || "").replace(/[٠-٩]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩".indexOf(d); }); }
  function dayWord(w) {
    var t = normDigits(String(w || ""));
    var d = new Date();
    if (/بعد\s*بكرة/.test(t)) d.setDate(d.getDate() + 2);
    else if (/بكرة|غدا|غدًا/.test(t)) d.setDate(d.getDate() + 1);
    else if (/أمس|امبارح/.test(t)) d.setDate(d.getDate() - 1);
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  }
  function firstNumber(t) { var m = normDigits(t).match(/(\d+(?:\.\d+)?)/); return m ? Number(m[1]) : 0; }
  function cleanName(t) {
    return normDigits(t).replace(/^(اسمه|اسمها|اسم|بتاع|لـ|ل)\s+/g, "").replace(/\s+(بـ|ب)\s*\d+.*$/, "").replace(/[.،,]+$/, "").trim();
  }

  function stepItem(text) {
    var body = text.replace(/^(?:ضيف|أضف|اضف)\s+صنف\s+/, "");
    var qty = firstNumber(body) || 1;
    var unit = "قطعة";
    ["كيلو", "لتر", "متر", "كرتونة", "علبة", "كيس"].forEach(function (u) { if (new RegExp(u).test(body)) unit = u; });
    var price = 0;
    var pm = normDigits(body).match(/(?:بـ|ب)\s*(\d+(?:\.\d+)?)/);
    if (pm) price = Number(pm[1]);
    var name = cleanName(body.replace(/(?:بـ|ب)\s*\d+(?:\.\d+)?.*$/, "").replace(/\d+\s*(كيلو|لتر|متر|قطعة|علبة|كرتونة|كيس)?/, "").replace(/(كيلو|لتر|متر|قطعة|علبة|كرتونة|كيس)/g, ""));
    if (!name) return null;
    var list = CoreData.items();
    var hit = list.filter(function (x) { return String(x.name || "").trim() === name; })[0];
    if (hit) { hit.qty = Number(hit.qty || 0) + qty; if (price) hit.price = price; }
    else list.push({ name: name, qty: qty, unit: unit, price: price, min: 0 });
    CoreData.write(CoreData.keys.items, list);
    return { app: "المخزون", what: (hit ? "زوّدت " : "ضفت ") + name + " " + qty + " " + unit + (price ? " بـ" + price : "") };
  }

  function stepInvoice(text) {
    var cust = "";
    var pats = [/لعميل\s*(?:اسمه\s*)?([^\s،,]+)/, /لـ\s*([^\s،,]+)/, /ل([^\s،,]{2,})/, /اسمه\s*([^\s،,]+)/];
    for (var pi = 0; pi < pats.length; pi += 1) {
      var mm = text.match(pats[pi]);
      if (mm) { cust = cleanName(mm[1]); if (cust) break; }
    }
    var amount = firstNumber(text.replace(/[٠-٩]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩".indexOf(d); }));
    var countMatch = text.match(/(\d+)\s*(?:أصناف|اصناف|صنف)/);
    var count = countMatch ? Number(countMatch[1]) : 1;
    var items = CoreData.items().slice(0, count);
    var total = amount || items.reduce(function (n, it) { return n + (Number(it.price) || 0) * (Number(it.qty) || 1); }, 0) || 100;
    var row = CoreData.addInvoice({
      customer: cust || "عميل نقدي",
      item: items.length ? items.map(function (i) { return i.name; }).join(" + ") : "بنود متنوعة",
      qty: count, price: Math.round(total / count), total: total, source: "المركز"
    });
    return { app: "الحسابات", what: "عملت فاتورة رقم " + row.number + " لـ" + row.customer + " بإجمالي " + row.total + (cust ? " (والعميل بقى في سجل العملاء)" : "") };
  }

  function stepExpense(text) {
    var body = text.replace(/^(?:سجّل|سجل|اضف|ضيف)\s+مصروف\s*/, "");
    var amount = firstNumber(body);
    var name = cleanName(body.replace(/(\d+(?:\.\d+)?)/, "").replace(/جنيه|ج\.م/g, ""));
    var row = CoreData.addExpense({ name: name || "مصروف", amount: amount });
    return { app: "الحسابات", what: "سجّلت مصروف " + row.amount + " — " + row.name };
  }

  function stepTask(text) {
    var body = text.replace(/^(?:ضيف|أضف|اضف)\s+(?:موعد|مهمة)\s*/, "");
    var when = dayWord(body);
    var title = cleanName(body.replace(/(النهارده|بكرة|بعد بكرة|امبارح|أمس)/g, "").replace(/\d{1,2}\s*(?:الصبح|الظهر|العصر|المغرب|بالليل|مساء|صباحا)?/g, "").replace(/(الساعة|الساعه)/g, ""));
    if (!title) return null;
    CoreData.addTask({ title: title, date: when, from: "المركز" });
    return { app: "التشغيل + الأتمتة", what: "ضفت «" + title + "» يوم " + when + " — وباينة كمان في المهام المتكررة" };
  }

  function stepScript(text) {
    var topic = cleanName(text.replace(/.*(?:سكريبت|محتوى|محتوي)\s*(?:عن|على|بخصوص)?\s*/, ""));
    if (!topic) topic = "موضوعك";
    var draft = {
      topic: topic,
      beats: [
        { at: 0, label: "هوك", text: "خد بالك: " + topic + " فيه حاجة محدش بيقولها." },
        { at: 3, label: "مشكلة", text: "أكيد حصلك إنك دفعت أكتر من اللازم أو استنيت كتير." },
        { at: 11, label: "حل", text: topic + " بيحل ده في خطوة واحدة." },
        { at: 18, label: "دليل", text: "اللي جربوه رجعوا تاني." },
        { at: 26, label: "دعوة", text: "ابعت رسالة بكلمة عايز وأنا أرد عليك." }
      ],
      at: new Date().toISOString()
    };
    CoreData.write("content.draft", draft);
    return { app: "المحتوى", what: "كتبت سكريبت " + draft.beats.length + " مقاطع عن «" + topic + "» وحفظته في مسودة المحتوى" };
  }

  function execOne(text) {
    var t = normDigits(text).trim();
    if (!t) return null;
    if (/(?:ضيف|أضف|اضف)\s+صنف/.test(t)) return stepItem(t);
    if (/(?:سجّل|سجل|ضيف|أضف)\s+مصروف/.test(t)) return stepExpense(t);
    if (/(?:فاتورة)/.test(t)) return stepInvoice(t);
    if (/(?:ضيف|أضف|اضف)\s+(?:موعد|مهمة)/.test(t)) return stepTask(t);
    if (/(?:سكريبت|محتوى|محتوي)/.test(t)) return stepScript(t);
    return null;
  }

  function runSteps(cmd) {
    if (!window.CoreData) return false;
    var parts = String(cmd).split(/\s+و\s*(?=(?:ضيف|أضف|اضف|اعمل|سجّل|سجل|سجلها|ضيفها))|،\s*|\s+ثم\s+/).map(function (x) { return x.trim(); }).filter(Boolean);
    var done = [];
    parts.forEach(function (part) {
      var r = execOne(part);
      if (r) done.push(r);
    });
    if (!done.length) return false;
    var out = document.getElementById("hb-cmd-out");
    if (out) {
      out.innerHTML = "✅ اتنفّذ " + done.length + " خطوة:<br>" + done.map(function (r, i) {
        return "<b>" + (i + 1) + ".</b> " + esc(r.app) + " — " + esc(r.what);
      }).join("<br>") + "<br><span style=\"opacity:.75\">البيانات اتحدّثت فعلًا في البرامج دي.</span>";
    }
    if (typeof render === "function") { try { render(); } catch (e) {} }
    return true;
  }

  function runCommand(text) {
    var out = document.getElementById("hb-cmd-out");
    var cmd = String(text || "").trim();
    if (!cmd) { out.textContent = "اكتب طلبك الأول."; return; }
    if (runSteps(cmd)) return;
    out.textContent = "مش فاهم الطلب ده لسه. جرّب: «ضيف صنف كفته ٤ كيلو بـ٥٠» · «سجّل مصروف ٢٠٠ بنزين» · «اعمل فاتورة لأحمد بـ٣٠٠» · «ضيف موعد بكرة» · «اعمل سكريبت عن القهوة»";
  }

  function render() {
    if (!grid) return;
    grid.innerHTML = CoreSites.list().map(card).join("");
  }

  var cmdInput = document.getElementById("hb-cmd");
  var cmdGo = document.getElementById("hb-cmd-go");
  if (cmdGo) cmdGo.addEventListener("click", function () { runCommand(cmdInput.value); });
  if (cmdInput) cmdInput.addEventListener("keydown", function (e) { if (e.key === "Enter") runCommand(cmdInput.value); });

  render();
  try { window.addEventListener("core:auth-changed", render); window.addEventListener("storage", render); } catch (e) {}

  /* اسحب آخر حالة من السيرفر قبل ما ترسم، عشان القفل يبان على أي جهاز */
  try {
    if (window.YC && YC.data && typeof YC.data.pullAll === "function") {
      YC.data.pullAll(false).then(function () { render(); }, function () {});
    }
  } catch (e) {}

  if (window.CoreShell) CoreShell.mount({ name: "المركز", logo: "../shared/logo.svg", hub: "../hub/" });
})();
