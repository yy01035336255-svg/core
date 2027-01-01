/* ============================================================
   مستر يوسف — محرر المستندات (v3.54.0)
   ------------------------------------------------------------
   محرر نصوص بصفحة A4، وتصدير PDF من نافذة الطباعة نفسها
   (اطبع → احفظ كـ PDF) بصفحة نضيفة من غير أي حاجة من التطبيق.
   كمان تصدير Word (.doc) ونص (.txt). كل حاجة محلية على الجهاز.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;

  var KEY = "doc.editor.v1";
  var MAX_HISTORY_SAVE = 400000;

  var ALLOWED = {
    P: 1, DIV: 1, BR: 1, B: 1, STRONG: 1, I: 1, EM: 1, U: 1,
    H1: 1, H2: 1, H3: 1, UL: 1, OL: 1, LI: 1, BLOCKQUOTE: 1,
    HR: 1, SPAN: 1, A: 1, TABLE: 1, THEAD: 1, TBODY: 1, TR: 1, TD: 1, TH: 1
  };
  var DROP_WITH_CONTENT = { SCRIPT: 1, STYLE: 1, IFRAME: 1, OBJECT: 1, EMBED: 1, LINK: 1, META: 1, FORM: 1, INPUT: 1, SVG: 1, MATH: 1 };

  /* ---------- تنضيف HTML: بنسمح بالوسوم الشكلية بس ---------- */
  function sanitizeHtml(html) {
    var src = String(html || "");
    if (!src.trim()) return "";
    var doc;
    try {
      doc = new DOMParser().parseFromString("<div id='root'>" + src + "</div>", "text/html");
    } catch (error) {
      return escapeHtml(stripTags(src));
    }
    var root = doc.getElementById("root");
    if (!root) return escapeHtml(stripTags(src));
    cleanNode(root);
    return root.innerHTML;
  }

  function cleanNode(node) {
    var kids = Array.prototype.slice.call(node.childNodes);
    kids.forEach(function (child) {
      if (child.nodeType === 3) return;
      if (child.nodeType !== 1) { node.removeChild(child); return; }
      var tag = String(child.tagName || "").toUpperCase();
      if (DROP_WITH_CONTENT[tag]) { node.removeChild(child); return; }
      if (!ALLOWED[tag]) {
        cleanNode(child);
        while (child.firstChild) node.insertBefore(child.firstChild, child);
        node.removeChild(child);
        return;
      }
      var attrs = Array.prototype.slice.call(child.attributes || []);
      attrs.forEach(function (attr) {
        var name = String(attr.name || "").toLowerCase();
        var keep = tag === "A" && name === "href" && /^https?:\/\//i.test(String(attr.value || ""));
        if (!keep) child.removeAttribute(attr.name);
      });
      if (tag === "A") {
        child.setAttribute("rel", "noopener noreferrer");
        child.setAttribute("target", "_blank");
      }
      cleanNode(child);
    });
  }

  function stripTags(html) {
    return String(html || "").replace(/<[^>]*>/g, " ");
  }

  function escapeHtml(text) {
    return String(text || "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function textOf(html) {
    return stripTags(String(html || "").replace(/<br\s*\/?>/gi, " ").replace(/<\/(p|div|li|h1|h2|h3|tr)>/gi, " "))
      .replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  }

  function countWords(text) {
    var clean = String(text || "").trim();
    if (!clean) return 0;
    return clean.split(/\s+/).filter(Boolean).length;
  }

  function arNum(n) {
    return String(n).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[Number(d)]; });
  }

  /* ---------- تصدير Word ---------- */
  function buildWordDoc(title, bodyHtml, opts) {
    var settings = opts || {};
    var dir = settings.dir === "ltr" ? "ltr" : "rtl";
    var font = settings.font || "Tahoma";
    var size = settings.size || 16;
    var safeTitle = escapeHtml(title || "مستند");
    return "<html xmlns:o='urn:schemas-microsoft-com:office:office' " +
      "xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>" +
      "<head><meta charset='utf-8'><title>" + safeTitle + "</title>" +
      "<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View>" +
      "<w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->" +
      "<style>@page{size:A4;margin:18mm 16mm}" +
      "body{font-family:'" + escapeHtml(font) + "',Tahoma,Arial;font-size:" + Number(size) + "pt;direction:" + dir + ";line-height:1.7;color:var(--ink, #1c1c1c)}" +
      "h1{font-size:22pt}h2{font-size:17pt}h3{font-size:14pt}" +
      "table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:6px 8px}" +
      "blockquote{border-" + (dir === "rtl" ? "right" : "left") + ":3px solid #ccc;margin:8px 0;padding-" +
      (dir === "rtl" ? "right" : "left") + ":10px;color:var(--ink, #1c1c1c)}" +
      "</style></head><body dir='" + dir + "'>" + String(bodyHtml || "") + "</body></html>";
  }

  function initEditorPanel() {
    var titleEl = $("ed-title"), fontEl = $("ed-font"), sizeEl = $("ed-size"), dirEl = $("ed-direction");
    var paper = $("ed-paper"), statusEl = $("ed-status"), countEl = $("ed-count");
    var printBtn = $("ed-print"), docBtn = $("ed-doc"), txtBtn = $("ed-txt"), resetBtn = $("ed-reset");
    var toolbar = $("ed-toolbar");
    if (!paper || !printBtn) return;

    var saveTimer = null;
    var saved = null;

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function updateCount() {
      if (!countEl) return;
      var text = textOf(paper.innerHTML);
      countEl.textContent = arNum(countWords(text)) + " كلمة · " + arNum(text.replace(/\s/g, "").length) + " حرف";
    }

    function applyLook() {
      var font = fontEl ? fontEl.value : "Tahoma";
      var size = sizeEl ? Number(sizeEl.value) || 16 : 16;
      var dir = dirEl ? dirEl.value : "rtl";
      paper.style.fontFamily = font + ", Tahoma, Arial, sans-serif";
      paper.style.fontSize = size + "px";
      paper.setAttribute("dir", dir);
    }

    function snapshot() {
      return {
        title: titleEl ? titleEl.value : "",
        html: paper.innerHTML,
        font: fontEl ? fontEl.value : "Tahoma",
        size: sizeEl ? sizeEl.value : "16",
        dir: dirEl ? dirEl.value : "rtl",
        at: Date.now()
      };
    }

    function saveNow() {
      var data = snapshot();
      if (data.html.length > MAX_HISTORY_SAVE) { setStatus("المستند كبير أوي للحفظ التلقائي.", "bad"); return; }
      var ok = store.set(KEY, JSON.stringify(data));
      setStatus(ok ? "اتحفظ ✓" : "مش قادر أحفظ على الجهاز.", ok ? "ok" : "bad");
    }

    function scheduleSave() {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(saveNow, 700);
    }

    function loadSaved() {
      try {
        var raw = store.get(KEY, "");
        if (!raw) return null;
        var data = JSON.parse(raw);
        if (!data || typeof data !== "object") return null;
        return data;
      } catch (error) { return null; }
    }

    function restore() {
      var data = loadSaved();
      if (!data) { updateCount(); return; }
      saved = data;
      if (titleEl && data.title) titleEl.value = data.title;
      if (fontEl && data.font) fontEl.value = data.font;
      if (sizeEl && data.size) sizeEl.value = data.size;
      if (dirEl && data.dir) dirEl.value = data.dir;
      paper.innerHTML = sanitizeHtml(data.html || "");
      applyLook();
      updateCount();
      setStatus("رجّعت آخر نسخة محفوظة ✓", "ok");
    }

    /* ---------- شريط الأدوات ---------- */
    function exec(cmd, value) {
      paper.focus();
      try { document.execCommand(cmd, false, value || null); } catch (error) { /* متصفح قديم */ }
      afterChange();
    }

    function afterChange() {
      updateCount();
      scheduleSave();
    }

    function insertHtml(html) {
      paper.focus();
      var ok = false;
      try { ok = document.execCommand("insertHTML", false, html); } catch (error) { ok = false; }
      if (!ok) paper.innerHTML += html;
      afterChange();
    }

    function insertTable(rows, cols) {
      var out = "<table><tbody>";
      for (var r = 0; r < rows; r += 1) {
        out += "<tr>";
        for (var c = 0; c < cols; c += 1) out += "<td>&nbsp;</td>";
        out += "</tr>";
      }
      out += "</tbody></table><p><br></p>";
      insertHtml(out);
    }

    if (toolbar) {
      toolbar.addEventListener("click", function (event) {
        var btn = event.target.closest ? event.target.closest("[data-ed-cmd]") : null;
        if (!btn) return;
        event.preventDefault();
        var cmd = btn.getAttribute("data-ed-cmd");
        if (cmd === "h1") exec("formatBlock", "<h1>");
        else if (cmd === "h2") exec("formatBlock", "<h2>");
        else if (cmd === "p") exec("formatBlock", "<p>");
        else if (cmd === "quote") exec("formatBlock", "<blockquote>");
        else if (cmd === "ul") exec("insertUnorderedList");
        else if (cmd === "ol") exec("insertOrderedList");
        else if (cmd === "hr") insertHtml("<hr><p><br></p>");
        else if (cmd === "table") insertTable(2, 2);
        else if (cmd === "clear") exec("removeFormat");
        else exec(cmd);
      });
    }

    paper.addEventListener("input", afterChange);
    paper.addEventListener("keyup", updateCount);
    paper.addEventListener("blur", saveNow);

    paper.addEventListener("paste", function (event) {
      var clip = event.clipboardData || window.clipboardData;
      if (!clip) return;
      var html = "";
      try { html = clip.getData("text/html"); } catch (error) { html = ""; }
      var text = "";
      try { text = clip.getData("text/plain"); } catch (error) { text = ""; }
      if (!html && !text) return;
      event.preventDefault();
      if (html) {
        insertHtml(sanitizeHtml(html));
      } else {
        insertHtml(escapeHtml(text).replace(/\r?\n/g, "<br>"));
      }
      setStatus("اتلزق من غير أي كود غريب ✓", "ok");
    });

    if (titleEl) titleEl.addEventListener("input", scheduleSave);
    if (fontEl) fontEl.addEventListener("change", function () { applyLook(); scheduleSave(); });
    if (sizeEl) sizeEl.addEventListener("change", function () { applyLook(); scheduleSave(); });
    if (dirEl) dirEl.addEventListener("change", function () { applyLook(); scheduleSave(); });

    /* ---------- الطباعة / PDF ---------- */
    function printRoot() {
      var root = document.getElementById("ed-print-root");
      if (root) return root;
      root = document.createElement("div");
      root.id = "ed-print-root";
      document.body.appendChild(root);
      return root;
    }

    function finishPrint() {
      document.documentElement.classList.remove("ed-print-mode");
      var root = document.getElementById("ed-print-root");
      if (root) root.innerHTML = "";
      setStatus("لو ما اتحفظش، اختار «حفظ كـ PDF» في نافذة الطباعة.", "ok");
    }

    printBtn.addEventListener("click", function () {
      var title = titleEl ? String(titleEl.value || "").trim() : "";
      var body = sanitizeHtml(paper.innerHTML);
      if (!textOf(body)) { setStatus("اكتب حاجة الأول.", "bad"); return; }
      var root = printRoot();
      root.setAttribute("dir", dirEl ? dirEl.value : "rtl");
      root.style.fontFamily = (fontEl ? fontEl.value : "Tahoma") + ", Tahoma, Arial, sans-serif";
      root.style.fontSize = ((sizeEl ? Number(sizeEl.value) : 16) || 16) + "px";
      root.innerHTML = (title ? "<h1 class='ed-print-title'>" + escapeHtml(title) + "</h1>" : "") + body;
      document.documentElement.classList.add("ed-print-mode");
      setStatus("بيفتح نافذة الطباعة…", "ok");
      var printed = false;
      function fire() {
        if (printed) return;
        printed = true;
        try { window.print(); } catch (error) { setStatus("المتصفح مش سامح بالطباعة هنا.", "bad"); }
        setTimeout(finishPrint, 800);
      }
      setTimeout(fire, 120);
    });

    window.addEventListener("afterprint", function () {
      if (document.documentElement.classList.contains("ed-print-mode")) finishPrint();
    });

    /* ---------- التنزيل ---------- */
    function download(text, name, mime) {
      try {
        var blob = new Blob([text], { type: mime });
        var url = URL.createObjectURL(blob);
        var link = document.createElement("a");
        link.href = url;
        link.download = name;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        return true;
      } catch (error) { return false; }
    }

    function safeName(base, ext) {
      var name = String(base || "مستند").replace(/[\\/:*?"<>|]+/g, "-").trim().slice(0, 60) || "مستند";
      return name + ext;
    }

    if (docBtn) {
      docBtn.addEventListener("click", function () {
        var html = sanitizeHtml(paper.innerHTML);
        if (!textOf(html)) { setStatus("اكتب حاجة الأول.", "bad"); return; }
        var doc = buildWordDoc(titleEl ? titleEl.value : "مستند", html, {
          font: fontEl ? fontEl.value : "Tahoma",
          size: sizeEl ? Number(sizeEl.value) || 16 : 16,
          dir: dirEl ? dirEl.value : "rtl"
        });
        var ok = download(doc, safeName(titleEl && titleEl.value, ".doc"), "application/msword;charset=utf-8");
        setStatus(ok ? "نزل ملف Word ✓ — تفتحه وتحفظه PDF من جواه." : "التنزيل اتمنع.", ok ? "ok" : "bad");
      });
    }

    if (txtBtn) {
      txtBtn.addEventListener("click", function () {
        var text = textOf(paper.innerHTML);
        if (!text) { setStatus("اكتب حاجة الأول.", "bad"); return; }
        var ok = download(text, safeName(titleEl && titleEl.value, ".txt"), "text/plain;charset=utf-8");
        setStatus(ok ? "نزل النص ✓" : "التنزيل اتمنع.", ok ? "ok" : "bad");
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        if (textOf(paper.innerHTML) && !window.confirm("هتمسح المستند الحالي. متأكد؟")) return;
        paper.innerHTML = "";
        if (titleEl) titleEl.value = "";
        store.remove(KEY);
        updateCount();
        setStatus("مستند جديد ✓", "ok");
        paper.focus();
      });
    }

    applyLook();
    restore();
    updateCount();
  }

  window.CoreEditor = {
    init: initEditorPanel,
    sanitizeHtml: sanitizeHtml,
    textOf: textOf,
    countWords: countWords,
    buildWordDoc: buildWordDoc,
    escapeHtml: escapeHtml
  };

  try { initEditorPanel(); } catch (error) { console.error("editor panel failed", error); }
})();
