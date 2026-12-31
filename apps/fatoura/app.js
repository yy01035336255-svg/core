/* ============================================================
   فواتيري — فاتورة وعرض سعر بالعربي
   كل حاجة على الجهاز: localStorage بس. مفيش سيرفر ومفيش مفاتيح.
   ============================================================ */
(function () {
  "use strict";

  var KEY = "fatoura.v1";
  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, txt) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt != null) n.textContent = txt;
    return n;
  };

  var DEFAULT = {
    settings: {
      name: "", phone: "", addr: "", currency: "ج.م", tax: "", prefix: "INV-",
      footer: "شكرًا لتعاملكم معنا.", logo: ""
    },
    clients: [],
    invoices: [],
    seq: 1
  };

  var S = load();
  var draft = null;      // الفاتورة اللي بتتكتب دلوقتي
  var editingId = null;  // لو بنعدّل فاتورة محفوظة
  var NATIVE = (typeof window !== "undefined" && window.AndroidBridge) ? window.AndroidBridge : null;

  /* الطبع: جوه تطبيق أندرويد بنادي طبع النظام، وفي المتصفح window.print */
  function doPrint() {
    if (NATIVE && NATIVE.printPage) { try { NATIVE.printPage(); return; } catch (e) {} }
    window.print();
  }
  function b64(str) {
    var bytes = new TextEncoder().encode(str), bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return JSON.parse(JSON.stringify(DEFAULT));
      var d = JSON.parse(raw);
      return {
        settings: Object.assign({}, DEFAULT.settings, d.settings || {}),
        clients: d.clients || [],
        invoices: d.invoices || [],
        seq: d.seq || 1
      };
    } catch (e) { return JSON.parse(JSON.stringify(DEFAULT)); }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch (e) { toast("المساحة على الجهاز اتملّت — نزّل نسخة احتياطية"); }
  }

  /* ---------- أرقام بالعربي اللاتيني ---------- */
  function money(n) {
    n = Number(n) || 0;
    return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function num(v) { var n = parseFloat(String(v).replace(/[^\d.\-]/g, "")); return isFinite(n) ? n : 0; }
  /* العملة مع علامة اتجاه عشان "ج.م" ما تطلعش معكوسة بعد الأرقام */
  function C() { return "\u200F" + (S.settings.currency || "ج.م"); }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function addDays(iso, days) {
    var p = String(iso).split("-");
    var d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }
  function fmtDate(iso) {
    if (!iso) return "—";
    var p = iso.split("-");
    return p[2] + "/" + p[1] + "/" + p[0];
  }

  /* ---------- تفقيط: تحويل الرقم لكلام عربي ---------- */
  var ONES = ["", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة"];
  var TEENS = ["عشرة", "أحد عشر", "اثنا عشر", "ثلاثة عشر", "أربعة عشر", "خمسة عشر",
    "ستة عشر", "سبعة عشر", "ثمانية عشر", "تسعة عشر"];
  var TENS = ["", "", "عشرون", "ثلاثون", "أربعون", "خمسون", "ستون", "سبعون", "ثمانون", "تسعون"];
  var HUND = ["", "مئة", "مئتان", "ثلاثمئة", "أربعمئة", "خمسمئة", "ستمئة", "سبعمئة", "ثمانمئة", "تسعمئة"];

  function three(n) {
    var out = [];
    var h = Math.floor(n / 100), r = n % 100;
    if (h) out.push(HUND[h]);
    if (r >= 10 && r < 20) out.push(TEENS[r - 10]);
    else {
      var t = Math.floor(r / 10), o = r % 10;
      if (o) out.push(ONES[o]);
      if (t) out.push(TENS[t]);
    }
    return out.join(" و");
  }
  function groupName(n, one, two, few) {
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return three(n) + " " + few;
    return three(n) + " " + one;
  }
  function tafqeet(amount, currency) {
    var n = Math.floor(Math.abs(amount));
    var cents = Math.round((Math.abs(amount) - n) * 100);
    var parts = [];
    if (n === 0) parts.push("صفر");
    else {
      var millions = Math.floor(n / 1e6);
      var thousands = Math.floor((n % 1e6) / 1e3);
      var rest = n % 1e3;
      if (millions) parts.push(groupName(millions, "مليون", "مليونان", "ملايين"));
      if (thousands) parts.push(groupName(thousands, "ألف", "ألفان", "آلاف"));
      if (rest) parts.push(three(rest));
    }
    var s = parts.join(" و") + " " + (currency === "ج.م" ? "جنيهًا مصريًا"
      : currency === "ر.س" ? "ريالًا سعوديًا"
      : currency === "د.إ" ? "درهمًا إماراتيًا" : currency);
    if (cents) s += " و" + three(cents) + " قرشًا";
    return "فقط " + s + " لا غير";
  }

  /* ---------- توست ---------- */
  var toastT = null;
  function toast(msg) {
    var t = $("toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(function () { t.hidden = true; }, 2400);
  }

  /* ---------- تابات ---------- */
  function show(view) {
    Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (b) {
      b.classList.toggle("on", b.dataset.view === view);
    });
    Array.prototype.forEach.call(document.querySelectorAll(".view"), function (v) {
      v.classList.toggle("on", v.id === "view-" + view);
    });
    if (view === "list") renderList();
    if (view === "clients") renderClients();
    window.scrollTo(0, 0);
  }

  /* ---------- محرر الفاتورة ---------- */
  function newDraft() {
    var d = new Date();
    var no = String(S.seq).padStart(4, "0");
    if (S.settings.prefix) no = S.settings.prefix + no;
    return {
      id: null,
      type: "invoice",
      no: no,
      date: todayISO(),
      due: addDays(todayISO(), 7),
      clientId: "",
      items: [{ desc: "", qty: 1, price: 0 }],
      discount: 0,
      vatRate: 14,
      notes: ""
    };
  }

  function renderEditor() {
    var d = draft;
    $("docType").value = d.type;
    $("docNo").value = d.no;
    $("docDate").value = d.date;
    $("docDue").value = d.due;
    $("discount").value = d.discount || 0;
    $("vatRate").value = d.vatRate;
    $("notes").value = d.notes || "";

    var sel = $("clientSel");
    sel.innerHTML = "";
    sel.appendChild(new Option("— اختر عميل —", ""));
    S.clients.forEach(function (c) { sel.appendChild(new Option(c.name + (c.phone ? " · " + c.phone : ""), c.id)); });
    sel.value = d.clientId || "";

    renderItems();
    recalc();
    $("btnSave").textContent = editingId ? "حفظ التعديل" : "حفظ الفاتورة";
    $("editorHint").textContent = editingId
      ? "بتعدّل فاتورة محفوظة — الحفظ بيستبدل القديمة."
      : "البيانات بتتحفظ على جهازك بس. مفيش نت، ومفيش حساب.";
  }

  function renderItems() {
    var box = $("items");
    box.innerHTML = "";
    var head = el("div", "item-head");
    ["البيان", "كمية", "سعر", ""].forEach(function (t) { head.appendChild(el("div", null, t)); });
    box.appendChild(head);

    draft.items.forEach(function (it, i) {
      var row = el("div", "item");

      var desc = el("input");
      desc.type = "text"; desc.placeholder = "اسم الصنف أو الخدمة"; desc.value = it.desc || "";
      desc.addEventListener("input", function () { it.desc = desc.value; });

      var qty = el("input");
      qty.type = "text"; qty.inputMode = "decimal"; qty.value = it.qty;
      qty.addEventListener("input", function () { it.qty = num(qty.value); recalc(); });

      var price = el("input");
      price.type = "text"; price.inputMode = "decimal"; price.value = it.price;
      price.addEventListener("input", function () { it.price = num(price.value); recalc(); });

      var del = el("button", "del", "×");
      del.type = "button"; del.title = "احذف البند";
      del.addEventListener("click", function () {
        if (draft.items.length === 1) { draft.items = [{ desc: "", qty: 1, price: 0 }]; }
        else { draft.items.splice(i, 1); }
        renderItems(); recalc();
      });

      row.appendChild(desc); row.appendChild(qty); row.appendChild(price); row.appendChild(del);
      box.appendChild(row);
    });
  }

  function totals(d) {
    var sub = 0;
    (d.items || []).forEach(function (it) { sub += (Number(it.qty) || 0) * (Number(it.price) || 0); });
    var disc = Math.min(Number(d.discount) || 0, sub);
    var base = sub - disc;
    var vat = base * (Number(d.vatRate) || 0) / 100;
    return { sub: sub, disc: disc, vat: vat, total: base + vat };
  }

  function recalc() {
    var t = totals(draft);
    var cur = C();
    $("tSub").textContent = money(t.sub) + " " + cur;
    $("tDisc").textContent = money(t.disc) + " " + cur;
    $("tVat").textContent = money(t.vat) + " " + cur;
    $("tTotal").textContent = money(t.total) + " " + cur;
    $("tWords").textContent = t.total > 0 ? tafqeet(t.total, cur) : "—";
  }

  function collectDraft() {
    draft.type = $("docType").value;
    draft.no = $("docNo").value.trim() || String(S.seq).padStart(4, "0");
    draft.date = $("docDate").value || todayISO();
    draft.due = $("docDue").value || "";
    draft.clientId = $("clientSel").value;
    draft.discount = num($("discount").value);
    draft.vatRate = num($("vatRate").value);
    draft.notes = $("notes").value;
  }

  function saveInvoice() {
    collectDraft();
    if (!draft.clientId) { toast("اختار العميل الأول (أو ضيفه من + عميل)"); return; }
    var hasItem = draft.items.some(function (it) { return (it.desc || "").trim() && (Number(it.price) || 0) > 0; });
    if (!hasItem) { toast("ضيف بند واحد على الأقل بسعر"); return; }

    var t = totals(draft);
    if (editingId) {
      var idx = S.invoices.findIndex(function (x) { return x.id === editingId; });
      if (idx > -1) {
        S.invoices[idx] = Object.assign({}, S.invoices[idx], draft, { total: t.total, updated: Date.now() });
      }
    } else {
      S.invoices.unshift({
        id: "inv" + Date.now() + Math.floor(Math.random() * 999),
        type: draft.type, no: draft.no, date: draft.date, due: draft.due,
        clientId: draft.clientId, items: JSON.parse(JSON.stringify(draft.items)),
        discount: draft.discount, vatRate: draft.vatRate, notes: draft.notes,
        total: t.total, status: "draft", created: Date.now()
      });
      S.seq = (parseInt(draft.no, 10) || S.seq) + 1;
    }
    save();
    toast(editingId ? "تم تعديل الفاتورة" : "تم حفظ الفاتورة");
    editingId = null;
    draft = newDraft();
    renderEditor();
    renderList();
    show("list");
  }

  /* ---------- قائمة الفواتير ---------- */
  function clientName(id) {
    var c = S.clients.find(function (x) { return x.id === id; });
    return c ? c.name : "عميل محذوف";
  }
  function statusChip(st) {
    var map = { draft: ["draft", "مسودة"], sent: ["sent", "مرسلة"], paid: ["paid", "مدفوعة"] };
    var m = map[st] || map.draft;
    return el("span", "chip " + m[0], m[1]);
  }

  function renderList() {
    var cur = C();
    var paid = 0, due = 0, all = 0;
    S.invoices.forEach(function (v) {
      all += v.total;
      if (v.status === "paid") paid += v.total; else due += v.total;
    });
    var k = $("listKpis");
    k.innerHTML = "";
    [[ "إجمالي المفوتر", money(all) ], [ "مدفوع", money(paid) ], [ "متأخر/غير مدفوع", money(due) ]]
      .forEach(function (p) {
        var d = el("div", "kpi");
        d.appendChild(el("span", null, p[0]));
        d.appendChild(el("b", null, p[1] + " " + cur));
        k.appendChild(d);
      });

    var q = ($("search").value || "").trim().toLowerCase();
    var st = $("filterStatus").value;
    var box = $("invoiceList");
    box.innerHTML = "";

    var list = S.invoices.filter(function (v) {
      if (st !== "all" && v.status !== st) return false;
      if (!q) return true;
      return (v.no + " " + clientName(v.clientId)).toLowerCase().indexOf(q) > -1;
    });

    $("tabCount").textContent = S.invoices.length;

    if (!list.length) {
      box.appendChild(el("p", "empty", S.invoices.length ? "مفيش نتائج للبحث ده" : "مفيش فواتير لسه — اعمل أول فاتورة من تاب «فاتورة»"));
      return;
    }

    list.forEach(function (v) {
      var row = el("div", "row-item");
      var top = el("div", "ri-top");
      top.appendChild(el("b", null, clientName(v.clientId)));
      top.appendChild(el("span", "num", (v.type === "quote" ? "عرض سعر " : "فاتورة ") + v.no));
      top.appendChild(statusChip(v.status));
      var amt = el("span", "amt", money(v.total) + " " + cur);
      top.appendChild(amt);
      row.appendChild(top);

      var sub = el("div", "ri-sub", fmtDate(v.date) + " · " + (v.items || []).length + " بند" +
        (v.due ? " · استحقاق " + fmtDate(v.due) : ""));
      row.appendChild(sub);

      var acts = el("div", "ri-acts");
      acts.appendChild(btn("فتح", "btn-sm", function () {
        editingId = v.id;
        draft = JSON.parse(JSON.stringify({
          id: v.id, type: v.type, no: v.no, date: v.date, due: v.due, clientId: v.clientId,
          items: v.items, discount: v.discount, vatRate: v.vatRate, notes: v.notes
        }));
        renderEditor(); show("editor");
      }));
      acts.appendChild(btn("طبع", "btn-sm", function () { openSheet(v); }));
      acts.appendChild(btn(v.status === "paid" ? "تسجيل كمسودة" : "تم الدفع", "btn-sm", function () {
        v.status = v.status === "paid" ? "draft" : "paid"; save(); renderList();
      }));
      acts.appendChild(btn("نسخة", "btn-sm", function () {
        var copy = JSON.parse(JSON.stringify(v));
        copy.id = "inv" + Date.now() + Math.floor(Math.random() * 999);
        copy.no = String(S.seq).padStart(4, "0"); S.seq++;
        copy.date = todayISO(); copy.status = "draft"; copy.created = Date.now();
        S.invoices.unshift(copy); save(); renderList(); toast("اتعملت نسخة جديدة");
      }));
      acts.appendChild(btn("حذف", "btn-sm btn-danger", function () {
        if (!confirm("تحذف فاتورة " + v.no + "؟ مفيش رجوع إلا من نسخة احتياطية.")) return;
        S.invoices = S.invoices.filter(function (x) { return x.id !== v.id; });
        save(); renderList();
      }));
      row.appendChild(acts);
      box.appendChild(row);
    });
  }

  function btn(label, cls, fn) {
    var b = el("button", "btn " + cls, label);
    b.type = "button"; b.addEventListener("click", fn);
    return b;
  }

  /* ---------- العملاء ---------- */
  function renderClients() {
    var box = $("clientList");
    box.innerHTML = "";
    $("tabClients").textContent = S.clients.length;
    if (!S.clients.length) {
      box.appendChild(el("p", "empty", "مفيش عملاء — ضيف أول عميل من الفورم فوق"));
      return;
    }
    S.clients.forEach(function (c) {
      var row = el("div", "row-item");
      var top = el("div", "ri-top");
      top.appendChild(el("b", null, c.name));
      if (c.phone) top.appendChild(el("span", "num", c.phone));
      var invs = S.invoices.filter(function (v) { return v.clientId === c.id; });
      var sum = invs.reduce(function (a, v) { return a + v.total; }, 0);
      top.appendChild(el("span", "amt", money(sum) + " " + C()));
      row.appendChild(top);
      if (c.addr) row.appendChild(el("div", "ri-sub", c.addr));
      row.appendChild(el("div", "ri-sub", invs.length + " مستند · " +
        invs.filter(function (v) { return v.status !== "paid"; }).length + " غير مدفوع"));

      var acts = el("div", "ri-acts");
      acts.appendChild(btn("فاتورة جديدة", "btn-sm", function () {
        draft = newDraft(); editingId = null; draft.clientId = c.id;
        renderEditor(); show("editor");
      }));
      acts.appendChild(btn("حذف", "btn-sm btn-danger", function () {
        if (!confirm("تحذف العميل " + c.name + "؟ فواتيره تفضل محفوظة.")) return;
        S.clients = S.clients.filter(function (x) { return x.id !== c.id; });
        save(); renderClients();
      }));
      row.appendChild(acts);
      box.appendChild(row);
    });
  }

  function addClient() {
    var name = $("cName").value.trim();
    if (!name) { toast("اكتب اسم العميل"); return; }
    var c = { id: "c" + Date.now(), name: name, phone: $("cPhone").value.trim(), addr: $("cAddr").value.trim() };
    S.clients.push(c);
    save();
    $("cName").value = ""; $("cPhone").value = ""; $("cAddr").value = "";
    renderClients();
    renderEditor();
    toast("تمت إضافة " + c.name);
  }

  /* ---------- الإعدادات ---------- */
  function fillSettings() {
    var s = S.settings;
    $("sName").value = s.name || "";
    $("sPhone").value = s.phone || "";
    $("sAddr").value = s.addr || "";
    $("sCurrency").value = s.currency || "ج.م";
    $("sTax").value = s.tax || "";
    $("sPrefix").value = s.prefix || "";
    $("sFooter").value = s.footer || "";
    var img = $("logoPrev");
    if (s.logo) { img.src = s.logo; img.hidden = false; $("btnDelLogo").hidden = false; }
    else { img.hidden = true; $("btnDelLogo").hidden = true; }
  }
  function saveSettings() {
    S.settings = {
      name: $("sName").value.trim(), phone: $("sPhone").value.trim(), addr: $("sAddr").value.trim(),
      currency: $("sCurrency").value, tax: $("sTax").value.trim(), prefix: $("sPrefix").value.trim(),
      footer: $("sFooter").value.trim(), logo: S.settings.logo || ""
    };
    save(); fillSettings(); toast("اتحفظت الإعدادات");
  }

  /* ---------- ورقة الطبع ---------- */
  var sheetInvoice = null;

  function openSheet(v) {
    sheetInvoice = v;
    var s = S.settings, cur = C();
    var t = totals(v);
    var c = S.clients.find(function (x) { return x.id === v.clientId; }) || { name: "—" };

    $("shTitle").textContent = v.type === "quote" ? "عرض سعر" : "فاتورة";
    $("shNo").textContent = v.no;
    $("shDate").textContent = fmtDate(v.date);
    $("shDue").textContent = fmtDate(v.due);
    $("shName").textContent = s.name || "اسم النشاط";
    $("shContact").textContent = [s.phone, s.addr].filter(Boolean).join(" · ") || "—";
    var logo = $("shLogo");
    if (s.logo) { logo.src = s.logo; logo.hidden = false; } else { logo.hidden = true; }
    $("shClientName").textContent = c.name;
    $("shClientPhone").textContent = c.phone || "";
    $("shClientAddr").textContent = c.addr || "";
    $("shNotes").textContent = v.notes || "—";
    $("shSub").textContent = money(t.sub) + " " + cur;
    $("shDisc").textContent = money(t.disc) + " " + cur;
    $("shVat").textContent = money(t.vat) + " (" + (v.vatRate || 0) + "%) " + cur;
    $("shTotal").textContent = money(t.total) + " " + cur;
    $("shWords").textContent = tafqeet(t.total, cur);
    $("shFooter").textContent = s.footer || "";
    $("shTaxLine").textContent = s.tax ? "الرقم الضريبي: " + s.tax : "";

    var tb = $("shItems");
    tb.innerHTML = "";
    (v.items || []).forEach(function (it, i) {
      if (!(it.desc || "").trim() && !Number(it.price)) return;
      var tr = el("tr");
      tr.appendChild(el("td", null, String(i + 1)));
      tr.appendChild(el("td", null, it.desc || ""));
      tr.appendChild(el("td", null, String(it.qty)));
      tr.appendChild(el("td", null, money(it.price)));
      tr.appendChild(el("td", null, money((Number(it.qty) || 0) * (Number(it.price) || 0))));
      tb.appendChild(tr);
    });

    /* كود QR: رقم الفاتورة + الإجمالي + التاريخ */
    var qrBox = $("qrBox");
    qrBox.innerHTML = "";
    try {
      var qr = qrcode(0, "M");
      qr.addData("INV " + v.no + " | " + money(t.total) + " " + cur + " | " + fmtDate(v.date) + " | " + (s.name || ""));
      qr.make();
      qrBox.innerHTML = qr.createSvgTag({ cellSize: 3, margin: 0, scalable: true });
    } catch (e) { qrBox.textContent = ""; }

    $("sheet").classList.add("on");
    $("sheet").setAttribute("aria-hidden", "false");
    $("printBar").classList.add("on");
    document.body.style.overflow = "hidden";
    $("sheet").scrollTop = 0;
  }

  function closeSheet() {
    $("sheet").classList.remove("on");
    $("sheet").setAttribute("aria-hidden", "true");
    $("printBar").classList.remove("on");
    document.body.style.overflow = "";
  }

  /* ---------- نسخة احتياطية ---------- */
  function exportBackup() {
    var json = JSON.stringify(S, null, 2);
    var name = "fatoura-backup-" + todayISO() + ".json";
    if (NATIVE && NATIVE.saveText) {
      try { NATIVE.saveText(name, b64(json)); toast("اتحفظت النسخة على الجهاز"); return; } catch (e) {}
    }
    var blob = new Blob([json], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    toast("نزلت النسخة الاحتياطية");
  }
  function importBackup(file) {
    var r = new FileReader();
    r.onload = function () {
      try {
        var d = JSON.parse(r.result);
        if (!d || (!d.invoices && !d.clients)) throw new Error("bad");
        if (!confirm("استرجاع نسخة فيها " + ((d.invoices || []).length) + " فاتورة و" +
          ((d.clients || []).length) + " عميل؟ البيانات الحالية هتتستبدل.")) return;
        S = {
          settings: Object.assign({}, DEFAULT.settings, d.settings || {}),
          clients: d.clients || [], invoices: d.invoices || [], seq: d.seq || 1
        };
        save(); fillSettings(); renderEditor(); renderList(); renderClients();
        toast("تم استرجاع النسخة");
      } catch (e) { toast("الملف مش نسخة صحيحة"); }
    };
    r.readAsText(file);
  }

  /* ---------- ربط الأحداث ---------- */
  function bind() {
    Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (b) {
      b.addEventListener("click", function () { show(b.dataset.view); });
    });

    $("btnAddItem").addEventListener("click", function () {
      draft.items.push({ desc: "", qty: 1, price: 0 });
      renderItems(); recalc();
    });
    ["docType", "docNo", "docDate", "docDue", "clientSel", "discount", "vatRate", "notes"]
      .forEach(function (id) {
        $(id).addEventListener("input", function () { collectDraft(); recalc(); });
        $(id).addEventListener("change", function () { collectDraft(); recalc(); });
      });

    $("btnSave").addEventListener("click", saveInvoice);
    $("btnPreview").addEventListener("click", function () {
      collectDraft();
      var t = totals(draft);
      var tmp = JSON.parse(JSON.stringify(draft));
      tmp.total = t.total;
      if (!tmp.clientId) { toast("اختار العميل الأول"); return; }
      openSheet(tmp);
    });
    $("btnClear").addEventListener("click", function () {
      if (!confirm("تفريغ الفاتورة الحالية؟")) return;
      editingId = null; draft = newDraft(); renderEditor();
    });
    $("btnPrintTop").addEventListener("click", function () {
      if (sheetInvoice && $("sheet").classList.contains("on")) { doPrint(); return; }
      if (S.invoices.length) { openSheet(S.invoices[0]); } else { toast("مفيش فاتورة محفوظة لسه"); }
    });
    $("btnDoPrint").addEventListener("click", doPrint);
    $("btnClosePrint").addEventListener("click", closeSheet);

    $("btnNewClient").addEventListener("click", function () {
      show("clients"); setTimeout(function () { $("cName").focus(); }, 120);
    });
    $("btnAddClient").addEventListener("click", addClient);
    $("search").addEventListener("input", renderList);
    $("filterStatus").addEventListener("change", renderList);

    $("btnSaveSettings").addEventListener("click", saveSettings);
    $("sLogo").addEventListener("change", function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      if (f.size > 700 * 1024) { toast("اللوجو كبير — اختار صورة أصغر من 700 كيلو"); return; }
      var r = new FileReader();
      r.onload = function () { S.settings.logo = r.result; save(); fillSettings(); toast("اتحفظ اللوجو"); };
      r.readAsDataURL(f);
    });
    $("btnDelLogo").addEventListener("click", function () {
      S.settings.logo = ""; save(); fillSettings(); toast("اتحذف اللوجو");
    });

    $("btnExport").addEventListener("click", exportBackup);
    $("btnImport").addEventListener("click", function () { $("importFile").click(); });
    $("importFile").addEventListener("change", function (e) {
      if (e.target.files && e.target.files[0]) importBackup(e.target.files[0]);
      e.target.value = "";
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && $("sheet").classList.contains("on")) closeSheet();
    });
  }

  /* ---------- أول تشغيل ---------- */
  function boot() {
    draft = newDraft();
    if (S.settings.prefix) draft.no = S.settings.prefix + String(S.seq).padStart(4, "0");
    bind();
    fillSettings();
    renderEditor();
    renderList();
    renderClients();
    /* أول مرة: نضيف بيانات نشاط مبدئية لو فاضية، من غير ما نكتب حاجة غلط */
    if (!S.settings.name) { show("settings"); }
  }

  document.addEventListener("DOMContentLoaded", boot);
})();
