(function () {
  "use strict";
  var LIMIT = "مجاني بلا حد · محلي";
  var page = null;
  var buffer = { name: "", text: "", facts: "" };

  function read(name, fallback) {
    try { var raw = CoreTenant.get(name, null); return raw == null ? fallback : raw; }
    catch (e) { return fallback; }
  }
  function write(name, value) { CoreTenant.set(name, value); }
  function esc(v) { return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function money(n) { return (Number(n) || 0).toLocaleString("ar-EG", { maximumFractionDigits: 0 }); }
  function fmtSize(b) { b = Number(b) || 0; return b < 1024 ? money(b) + " بايت" : (b < 1048576 ? money(b / 1024) + " كيلو" : money(b / 1048576) + " ميجا"); }

  async function inflate(bytes) {
    if (typeof DecompressionStream === "undefined") return null;
    var formats = ["deflate", "deflate-raw"];
    for (var i = 0; i < formats.length; i += 1) {
      try {
        var ds = new DecompressionStream(formats[i]);
        var stream = new Blob([bytes]).stream().pipeThrough(ds);
        return new Uint8Array(await new Response(stream).arrayBuffer());
      } catch (e) {}
    }
    return null;
  }
  function zipEntries(bytes) {
    var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var out = [];
    for (var i = 0; i < bytes.length - 4; i += 1) {
      if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x03 && bytes[i + 3] === 0x04) {
        var method = view.getUint16(i + 8, true);
        var compSize = view.getUint32(i + 18, true);
        var nameLen = view.getUint16(i + 26, true);
        var extraLen = view.getUint16(i + 28, true);
        var nameStart = i + 30 + extraLen;
        var name = new TextDecoder("utf-8").decode(bytes.subarray(nameStart, nameStart + nameLen));
        var dataStart = nameStart + nameLen;
        if (name) out.push({ name: name, method: method, compSize: compSize, dataStart: dataStart });
        if (nameLen) i = dataStart - 1;
      }
    }
    return out;
  }
  async function pdfRead(bytes) {
    var lib = window.pdfjsLib;
    if (!lib) return { text: "", pages: 0 };
    try {
      if (lib.GlobalWorkerOptions && !lib.GlobalWorkerOptions.workerSrc) {
        lib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
      }
      var doc = await lib.getDocument({ data: bytes.slice(0), isEvalSupported: false }).promise;
      var out = [];
      for (var p = 1; p <= Math.min(doc.numPages, 20); p += 1) {
        var page = await doc.getPage(p);
        var content = await page.getTextContent();
        var line = content.items.map(function (it) { return it.str || ""; }).join(" ").replace(/\s+/g, " ").trim();
        if (line) out.push(line);
      }
      return { text: out.join("\n").trim(), pages: doc.numPages };
    } catch (e) { return { text: "", pages: 0 }; }
  }

  async function handleFile(file) {
    var name = file.name || "ملف";
    var facts = name + " — " + fmtSize(file.size);
    var text = "";
    try {
      if (/\.zip$/i.test(name)) {
        var zbuf = new Uint8Array(await file.arrayBuffer());
        var entries = zipEntries(zbuf);
        var parts = ["ملفات داخل الـ ZIP:", entries.map(function (e) { return "• " + e.name; }).join("\n")];
        var wanted = entries.filter(function (e) { return /\.(txt|csv|md|json|html?)$/i.test(e.name); }).slice(0, 5);
        for (var i = 0; i < wanted.length; i += 1) {
          var raw = zbuf.subarray(wanted[i].dataStart, wanted[i].dataStart + wanted[i].compSize);
          var body = wanted[i].method === 0 ? new TextDecoder("utf-8").decode(raw) : "";
          if (!body) { var inf = await inflate(raw); if (inf) body = new TextDecoder("utf-8").decode(inf); }
          if (body) parts.push("\n[" + wanted[i].name + "]\n" + body.slice(0, 1500));
        }
        text = parts.join("\n");
        facts += " — " + entries.length + " ملف جواه";
      } else if (/\.pdf$/i.test(name)) {
        var info = await pdfRead(new Uint8Array(await file.arrayBuffer()));
        text = info.text;
        facts += info.pages ? " — " + info.pages + " صفحة" : "";
        facts += info.text ? "، ونص مقروء: " + info.text.split(/\s+/).filter(Boolean).length + " كلمة" : "، ومفيش طبقة نص (سكانر)";
      } else if (/\.(txt|csv|md|json|html?)$/i.test(name) || /^text\//.test(file.type || "")) {
        text = (await file.text()).slice(0, 20000);
        facts += " — " + text.split(/\s+/).filter(Boolean).length + " كلمة";
      } else {
        facts += " — نوع مش مقروء كنص";
      }
    } catch (e) { facts += " — مقدرتش أقراه"; }
    buffer = { name: name, text: text, facts: facts };
    write("files.last", buffer);
    render();
  }


  function panelRead() {
    var last = buffer.facts ? buffer : read("files.last", { name: "", text: "", facts: "" });
    return '<section class="fs-card"><div class="fs-head"><h2>اقرا ملف</h2><span class="fs-chip">PDF · ZIP · نص</span></div><div class="fs-body">' +
      '<div class="fs-row"><input class="fs-in" id="fs-file" type="file"></div>' +
      '<p class="fs-hint" id="fs-facts">' + (last.facts ? "✔ " + esc(last.facts) : "اختار ملف — بيتقرأ على جهازك، والنص المستخرج بيتحفظ على السيرفر عشان ترجعله بعد الريفريش.") + '</p>' +
      '<div class="fs-out" id="fs-out">' + esc((last.text || "").slice(0, 6000) || "النص هيظهر هنا.") + '</div>' +
      '<p class="fs-hint"><button class="fs-btn fs-btn--g fs-btn--sm" type="button" id="fs-copy">انسخ النص</button></p></div></section>';
  }

  function panelMerge() {
    var s = read("files.merge", { a: "", b: "", out: "" });
    return '<section class="fs-card"><div class="fs-head"><h2>دمج نصوص</h2><span class="fs-chip">نصّين في واحد</span></div><div class="fs-body">' +
      '<div class="fs-row"><textarea class="fs-area" id="fs-m-a" placeholder="النص الأول">' + esc(s.a) + '</textarea></div>' +
      '<div class="fs-row"><textarea class="fs-area" id="fs-m-b" placeholder="النص التاني">' + esc(s.b) + '</textarea></div>' +
      '<div class="fs-row"><button class="fs-btn" type="button" id="fs-m-go">ادمج</button>' +
      '<button class="fs-btn fs-btn--g" type="button" id="fs-m-fromfile">هات نص الملف الأخير</button></div>' +
      '<div class="fs-out" id="fs-m-out">' + esc(s.out || "الناتج هيظهر هنا.") + '</div></div></section>';
  }

  function panelCsv() {
    var s = read("files.csv", { raw: "", rows: [] });
    var rows = s.rows || [];
    var head = rows[0] || [];
    var body = rows.slice(1, 30);
    var table = rows.length
      ? '<table class="fs-table"><thead><tr>' + head.map(function (h) { return "<th>" + esc(h) + "</th>"; }).join("") + "</tr></thead><tbody>" +
        body.map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + esc(c) + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table>"
      : "";
    return '<section class="fs-card"><div class="fs-head"><h2>CSV ← جدول</h2><span class="fs-chip">' + money(rows.length) + ' صف</span></div><div class="fs-body">' +
      '<div class="fs-row"><textarea class="fs-area fs-area--code" id="fs-c-raw" placeholder="اسم,كمية,سعر">' + esc(s.raw) + '</textarea></div>' +
      '<div class="fs-row"><button class="fs-btn" type="button" id="fs-c-go">حوّل لجدول</button></div>' +
      table + '</div></section>';
  }

  function panelTable() {
    var s = read("files.table", { rows: [["الصنف", "الكمية"], ["عسل", "12"]], out: "" });
    return '<section class="fs-card"><div class="fs-head"><h2>جدول ← CSV</h2><span class="fs-chip">عكس الاتجاه</span></div><div class="fs-body">' +
      '<div class="fs-row"><textarea class="fs-area fs-area--code" id="fs-t-rows" placeholder="الصنف,الكمية&#10;عسل,12">' + esc((s.rows || []).map(function (r) { return r.join(","); }).join("\n")) + '</textarea></div>' +
      '<div class="fs-row"><button class="fs-btn" type="button" id="fs-t-go">اعمل CSV</button></div>' +
      '<div class="fs-out" id="fs-t-out">' + esc(s.out || "الناتج هيظهر هنا.") + '</div></div></section>';
  }

  function panelSave() {
    var last = read("files.last", { name: "", text: "" });
    var size = (last.text || "").length;
    return '<section class="fs-card"><div class="fs-head"><h2>نزّل الناتج</h2><span class="fs-chip">' + money(size) + ' حرف</span></div><div class="fs-body">' +
      '<div class="fs-row"><button class="fs-btn" type="button" id="fs-d-txt">نزّل كنص</button>' +
      '<button class="fs-btn fs-btn--g" type="button" id="fs-d-html">نزّل كصفحة HTML</button></div>' +
      '<p class="fs-hint">الملف بيتعمل من نص الملف الأخير اللي قريته، وبيتنزّل على جهازك مباشرة.</p></div></section>';
  }

  function render() { if (page && page.reopen) page.reopen(); }

  function download(text, name, type) {
    var blob = new Blob([text], { type: (type || "text/plain") + ";charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
  }

  function wire() {
    var file = document.getElementById("fs-file");
    if (file) file.addEventListener("change", function () {
      var f = this.files && this.files[0];
      if (f) handleFile(f);
    });
    var copy = document.getElementById("fs-copy");
    if (copy) copy.addEventListener("click", function () {
      var text = (document.getElementById("fs-out") || {}).textContent || "";
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text);
    });
    var mgo = document.getElementById("fs-m-go");
    if (mgo) mgo.addEventListener("click", function () {
      var a = document.getElementById("fs-m-a").value;
      var b = document.getElementById("fs-m-b").value;
      var out = [a.trim(), b.trim()].filter(Boolean).join("\n\n");
      write("files.merge", { a: a, b: b, out: out });
      document.getElementById("fs-m-out").textContent = out || "الناتج هيظهر هنا.";
    });
    var mfrom = document.getElementById("fs-m-fromfile");
    if (mfrom) mfrom.addEventListener("click", function () {
      var last = read("files.last", { text: "" });
      document.getElementById("fs-m-b").value = last.text || "";
    });
    var cgo = document.getElementById("fs-c-go");
    if (cgo) cgo.addEventListener("click", function () {
      var raw = document.getElementById("fs-c-raw").value;
      var rows = raw.split(/\r?\n/).filter(function (l) { return l.trim(); }).map(function (line) { return line.split(",").map(function (c) { return c.trim(); }); });
      write("files.csv", { raw: raw, rows: rows });
      render();
    });
    var tgo = document.getElementById("fs-t-go");
    if (tgo) tgo.addEventListener("click", function () {
      var lines = document.getElementById("fs-t-rows").value.split(/\r?\n/).filter(function (l) { return l.trim(); });
      var rows = lines.map(function (l) { return l.split(","); });
      var out = lines.join("\n");
      write("files.table", { rows: rows, out: out });
      document.getElementById("fs-t-out").textContent = out;
    });
    var dtxt = document.getElementById("fs-d-txt");
    if (dtxt) dtxt.addEventListener("click", function () {
      var last = read("files.last", { text: "", name: "نص" });
      download(last.text || "", "نص-مستخرج.txt");
    });
    var dhtml = document.getElementById("fs-d-html");
    if (dhtml) dhtml.addEventListener("click", function () {
      var last = read("files.last", { text: "", name: "ملف" });
      var doc = "<!doctype html><html lang=\"ar\" dir=\"rtl\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>نص الملف</title><style>body{font-family:system-ui;line-height:1.9;padding:24px;max-width:800px;margin:auto}</style></head><body><pre style=\"white-space:pre-wrap\">" + esc(last.text || "") + "</pre></body></html>";
      download(doc, "نص-الملف.html", "text/html");
    });
    var libFile = document.getElementById("fs-lib-file");
    if (libFile) libFile.addEventListener("change", function () {
      var picked = [].slice.call(this.files || []);
      if (picked.length) libAddFiles(picked);
    });
    document.querySelectorAll("[data-lib-get]").forEach(function (b) {
      b.addEventListener("click", function () { libGet(b.getAttribute("data-lib-get")); });
    });
    document.querySelectorAll("[data-lib-del]").forEach(function (b) {
      b.addEventListener("click", function () { libDelete(b.getAttribute("data-lib-del")); });
    });
  }

  /* ---------- مكتبة الملفات: رفع · قايمة · تنزيل · حذف ----------
     الفهرس (اسم/حجم/تاريخ) بيتحفظ في tool_state مع CoreTenant،
     والبايتات نفسها في مجموعة files على السيرفر، فالقايمة بترجع بعد
     الريفريش من أي جهاز، والتنزيل بيجيب الملف من السيرفر وقت الضغط. */
  var LIB_KEY = "files.lib";
  var LIB_COL = "files";
  var LIB_MAX = 500 * 1024;

  /* المستأجر من الدالة المركزية في data-api (نفس ترتيب shared/tenancy.js):
     uid → معرّف الجهاز → معرّف جديد. ممنوع "owner" — كان بيخلي مكتبة الملفات
     تتكتب تحت مستأجر مختلف عن باقي الصفحات. */
  function libTenant() {
    try { if (window.YC && YC.data && YC.data.tenant) return String(YC.data.tenant()); } catch (e) {}
    try { if (window.CoreTenant && CoreTenant.current) return String(CoreTenant.current()); } catch (e) {}
    try {
      var d = localStorage.getItem("core.tenant.owner");
      if (d) return String(d);
      var made = "device-" + Math.random().toString(36).slice(2, 10);
      localStorage.setItem("core.tenant.owner", made);
      return made;
    } catch (e) { return "device-unknown"; }
  }
  function libDocId(id) { return libTenant() + "__" + id; }
  function libIndex() { var v = read(LIB_KEY, []); return Array.isArray(v) ? v : []; }
  function libSave(list) { write(LIB_KEY, list); }
  function libWhen(iso) {
    try { return new Date(iso).toLocaleString("ar-EG-u-nu-latn", { dateStyle: "short", timeStyle: "short" }); }
    catch (e) { return iso || ""; }
  }
  function libB64(buf) {
    var out = "", step = 0x8000;
    for (var i = 0; i < buf.length; i += step) out += String.fromCharCode.apply(null, buf.subarray(i, i + step));
    return btoa(out);
  }
  function libBytes(s) {
    var bin = atob(String(s || "")), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  }
  function libApi() { try { return window.YC && YC.rest ? YC.rest : null; } catch (e) { return null; } }
  function libSay(text, bad) {
    var el = document.getElementById("fs-lib-msg");
    if (!el) return;
    el.textContent = text || "";
    el.style.color = bad ? "var(--my-danger)" : "";
  }

  async function libAddFiles(files) {
    var api = libApi();
    if (!api) { libSay("طبقة السيرفر مش متحمّلة — الملف مش هيتحفظ.", true); return; }
    for (var i = 0; i < files.length; i += 1) {
      var file = files[i];
      var name = file.name || "ملف";
      var size = Number(file.size) || 0;
      if (size > LIB_MAX) { libSay(name + " أكبر من " + fmtSize(LIB_MAX) + " — مش هينفع يتحفظ.", true); continue; }
      libSay("برفع " + name + "…");
      var id = "f" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      var at = new Date().toISOString();
      try {
        var bytes = new Uint8Array(await file.arrayBuffer());
        var row = {
          id: libDocId(id), tenant: libTenant(), name: name, size: size,
          type: file.type || "", data: libB64(bytes), updated_at: at, deleted: false
        };
        await api("/rest/v1/" + LIB_COL, { method: "POST", body: [row] });
      } catch (e) {
        libSay("مقدرتش أحفظ " + name + ": " + (e && e.message ? e.message : e), true);
        return;
      }
      var list = libIndex();
      list.unshift({ id: id, name: name, size: size, type: file.type || "", at: at });
      libSave(list);
    }
    libSay("اتحفظ. القايمة موجودة على السيرفر وهترجع بعد الريفريش.");
    render();
  }

  async function libGet(id) {
    var box = document.getElementById("fs-lib-link");
    var api = libApi();
    var entry = libIndex().filter(function (f) { return f.id === id; })[0];
    if (!entry) return;
    if (!api) { if (box) box.textContent = "طبقة السيرفر مش متحمّلة."; return; }
    if (box) { box.style.display = "block"; box.textContent = "بجيب " + entry.name + " من السيرفر…"; }
    try {
      var rows = await api("/rest/v1/" + LIB_COL + "?select=*&id=eq." + encodeURIComponent(libDocId(id)));
      var row = (rows || [])[0];
      if (!row || !row.data) throw new Error("الملف مش موجود على السيرفر");
      var bytes = libBytes(row.data);
      var blob = new Blob([bytes], { type: row.type || "application/octet-stream" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url; a.download = entry.name;
      document.body.appendChild(a); a.click(); a.remove();
      if (box) {
        box.innerHTML = '<a href="' + url + '" download="' + esc(entry.name) + '">لينك تنزيل ' + esc(entry.name) + '</a> — ' + fmtSize(bytes.length);
      }
      setTimeout(function () { URL.revokeObjectURL(url); }, 600000);
    } catch (e) {
      if (box) box.textContent = "مقدرتش أنزّل: " + (e && e.message ? e.message : e);
    }
  }

  async function libDelete(id) {
    var list = libIndex().filter(function (f) { return f.id !== id; });
    libSave(list);
    var api = libApi();
    try {
      if (api) await api("/rest/v1/" + LIB_COL + "?id=eq." + encodeURIComponent(libDocId(id)), {
        method: "PATCH", body: { deleted: true, updated_at: new Date().toISOString() }
      });
    } catch (e) {}
    libSay("اتشال من القايمة.");
    render();
  }

  function panelLib() {
    var list = libIndex();
    var rows = list.map(function (f) {
      return '<tr><td>' + esc(f.name) + '</td><td>' + fmtSize(f.size) + '</td><td>' + esc(libWhen(f.at)) + '</td>' +
        '<td><button class="fs-btn fs-btn--sm" type="button" data-lib-get="' + esc(f.id) + '">تنزيل</button> ' +
        '<button class="fs-btn fs-btn--g fs-btn--sm" type="button" data-lib-del="' + esc(f.id) + '">حذف</button></td></tr>';
    }).join("");
    return '<section class="fs-card"><div class="fs-head"><h2>مكتبة الملفات</h2><span class="fs-chip">' + money(list.length) + ' ملف محفوظ</span></div><div class="fs-body">' +
      '<div class="fs-row"><input class="fs-in" id="fs-lib-file" type="file" multiple></div>' +
      '<p class="fs-hint" id="fs-lib-msg">الملف بيتحفظ على السيرفر، والقايمة بترجع بعد الريفريش، والتنزيل بيشتغل من أي جهاز. الحد: ' + fmtSize(LIB_MAX) + ' للملف الواحد.</p>' +
      (list.length
        ? '<table class="fs-table"><thead><tr><th>الملف</th><th>الحجم</th><th>اتحفظ</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>'
        : '<p class="fs-hint">مفيش ملفات محفوظة لسه — اختار ملف من فوق.</p>') +
      '<div class="fs-out" id="fs-lib-link" style="display:none"></div></div></section>';
  }

  var TOOLS = [
    { id: "read", icon: "📄", name: "اقرا ملف", desc: "نص من PDF أو ملف نصي — على جهازك.", limit: LIMIT, html: panelRead, wire: wire },
    { id: "merge", icon: "🔗", name: "دمج نصوص", desc: "اجمع أكتر من نص في ملف واحد.", limit: LIMIT, html: panelMerge, wire: wire },
    { id: "csv", icon: "📊", name: "CSV ← جدول", desc: "حوّل CSV لجدول منظّم.", limit: LIMIT, html: panelCsv, wire: wire },
    { id: "table", icon: "🧾", name: "جدول ← CSV", desc: "حوّل جدول لـ CSV جاهز لإكسل.", limit: LIMIT, html: panelTable, wire: wire },
    { id: "save", icon: "💾", name: "نزّل الناتج", desc: "نزّل اللي عملته كملف.", limit: LIMIT, html: panelSave, wire: wire },
    { id: "lib", icon: "🗂", name: "مكتبة الملفات", desc: "ارفع ملف، يتخزن على السيرفر، وتنزّله تاني في أي وقت.", limit: "مجاني · حد " + fmtSize(LIB_MAX) + " للملف", html: panelLib, wire: wire },

    { id: "domain", name: "معلومات دومين", icon: "🌐", desc: "مين مسجّل الدومين وامتى — من RDAP.", limit: "مجاني · بدون مفتاح · حد غير معلن", daily: 0, api: true,
      fields: [{ id: "d", label: "الدومين", placeholder: "example.com" }],
      run: function (v) {
        var d = String(v.d || "").trim().replace(/^https?:\/\//, "").split("/")[0];
        if (!d) return "اكتب الدومين الأول.";
        return fetch("https://rdap.org/domain/" + encodeURIComponent(d), { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("مفيش معلومات للدومين ده (" + r.status + ")"); return r.json(); }).then(function (j) {
          var ev = (j.events || []).map(function (e) { return "• " + e.eventAction + ": " + String(e.eventDate).slice(0, 10); });
          var ns = (j.nameservers || []).map(function (n) { return n.ldhName; }).join(" · ");
          return "الدومين: " + (j.ldhName || d) + "\nالحالة: " + ((j.status || []).join(" · ") || "—") + "\n" + (ev.join("\n") || "") + (ns ? "\nالسيرفرات: " + ns : "") + "\n\n— المصدر: rdap.org (مجاني بدون مفتاح).";
        });
      } }
  ];

  page = CoreToolkit.mountPage({
    site: "files",
    title: "الملفات",
    note: "كل أداة شاشتها لوحدها، ومعاها تشغيل وإيقاف، ونسخ وحذف لصاحب الصلاحية، والليميت مكتوب على كل أداة.",
    tools: TOOLS
  });
  if (window.CoreShell) CoreShell.mount({ name: "الملفات", logo: "../shared/logo.svg", hub: "../hub/" });
})();
