/* ============================================================
   مستر يوسف — الترجمة (v3.53.0)
   ------------------------------------------------------------
   عربي ↔ إنجليزي مع الحفاظ على الشكل: الأسطر والقوايم والجداول
   والأرقام. بمفتاح موديل الجودة أعلى، ومن غيره خدمة مجانية
   بدون مفتاح (MyMemory) بتتقسم لطلبات صغيرة.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var el = B.el;

  var MYMEMORY = "https://api.mymemory.translated.net/get";
  var MAX_CHUNK = 480;

  function hasArabic(text) {
    return /[\u0600-\u06FF]/.test(String(text || ""));
  }

  function detectPair(text) {
    return hasArabic(text) ? "ar|en" : "en|ar";
  }

  function isTable(text) {
    var lines = String(text || "").split(/\r?\n/).filter(function (line) { return line.trim(); });
    if (lines.length < 2) return false;
    var withPipes = lines.filter(function (line) { return line.indexOf("|") > -1; }).length;
    var withTabs = lines.filter(function (line) { return line.indexOf("\t") > -1; }).length;
    var withCommas = lines.filter(function (line) { return line.split(",").length > 2; }).length;
    return withPipes >= 2 || withTabs >= 2 || withCommas >= 2;
  }

  function tableDelimiter(text) {
    var first = String(text || "").split(/\r?\n/)[0] || "";
    if (first.indexOf("|") > -1) return "|";
    if (first.indexOf("\t") > -1) return "\t";
    return ",";
  }

  function splitChunks(text) {
    var chunks = [];
    var current = "";
    String(text || "").split(/(?<=[.!؟?،;])\s+/).forEach(function (sentence) {
      if ((current + " " + sentence).trim().length > MAX_CHUNK) {
        if (current.trim()) chunks.push(current.trim());
        current = sentence.length > MAX_CHUNK ? sentence.slice(0, MAX_CHUNK) : sentence;
      } else {
        current = (current + " " + sentence).trim();
      }
    });
    if (current.trim()) chunks.push(current.trim());
    return chunks.filter(Boolean);
  }

  async function freeTranslate(text, pair) {
    var chunks = splitChunks(text);
    var out = [];
    for (var i = 0; i < chunks.length; i++) {
      var url = MYMEMORY + "?q=" + encodeURIComponent(chunks[i]) + "&langpair=" + encodeURIComponent(pair);
      var response = await fetch(url);
      if (!response.ok) throw new Error("خدمة الترجمة المجانية مش متاحة دلوقتي (HTTP " + response.status + ") — جرّب تاني أو حط مفتاح موديل.");
      var data = await response.json().catch(function () { return null; });
      var translated = data && data.responseData && data.responseData.translatedText;
      if (!translated) throw new Error("خدمة الترجمة المجانية رجّعت رد غير متوقع.");
      if (/MYMEMORY WARNING/i.test(String(translated))) {
        throw new Error("الحد اليومي للترجمة المجانية خلص — جرّب بعد شوية أو حط مفتاح موديل في ⚙️.");
      }
      out.push(String(translated).trim());
    }
    return out.join(" ");
  }

  async function aiTranslate(text, pair, options) {
    var target = pair === "ar|en" ? "English" : "Arabic";
    var system = "إنت مترجم محترف. ترجم النص لـ " + target + " بس، ورجّع الترجمة بس من غير أي شرح أو مقدمات.\n" +
      "قواعد: حافظ على عدد الأسطر ونفس ترتيبها، والقوايم تفضل قوايم، وأي جدول يفضل جدول بنفس الفواصل، والأرقام والتواريخ والأسماء تفضل زي ما هي، والماركداون يفضل ماركداون.";
    var prompt = "النص:\n" + text;
    if (options && options.tone) prompt = "النبرة: " + options.tone + "\n\n" + prompt;
    return await B.askTask("message", prompt, system, 4096);
  }

  async function translateTable(text, pair, mode) {
    var delimiter = tableDelimiter(text);
    var lines = String(text || "").split(/\r?\n/);
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (!line.trim()) { out.push(line); continue; }
      if (/^\s*[-:|\s]+$/.test(line)) { out.push(line); continue; }
      var cells = line.split(delimiter);
      var translatedCells = [];
      for (var c = 0; c < cells.length; c++) {
        var cell = cells[c].trim();
        if (!cell) { translatedCells.push(""); continue; }
        if (/^[\d\s.,%:/-]+$/.test(cell)) { translatedCells.push(cell); continue; }
        var value = mode === "ai" ? await aiTranslate(cell, pair) : await freeTranslate(cell, pair);
        translatedCells.push(String(value).trim());
      }
      out.push(translatedCells.join(delimiter));
    }
    return out.join("\n");
  }

  function initTranslatePanel() {
    var dirEl = $("tr-direction"), inputEl = $("tr-input"), runBtn = $("tr-run");
    var statusEl = $("tr-status"), outEl = $("tr-out"), actions = $("tr-actions");
    var pickBtn = $("tr-pick"), fileEl = $("tr-file");
    if (!inputEl || !runBtn) return;
    var last = { text: "", mode: "" };

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function buildActions() {
      if (!actions) return;
      actions.hidden = false;
      actions.innerHTML = "";

      var copy = el("button", "mini", "📋 انسخ الترجمة");
      copy.type = "button";
      copy.addEventListener("click", function () {
        try { navigator.clipboard.writeText(last.text); setStatus("اتنسخت ✓", "ok"); }
        catch (error) { setStatus("مش قادر أنسخ.", "bad"); }
      });
      actions.appendChild(copy);

      var download = el("button", "mini", "⬇️ نزّل ملف");
      download.type = "button";
      download.addEventListener("click", function () {
        var blob = new Blob([last.text], { type: "text/plain;charset=utf-8" });
        var url = URL.createObjectURL(blob);
        var link = document.createElement("a");
        link.href = url;
        link.download = "translation.txt";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      });
      actions.appendChild(download);

      var save = el("button", "mini primary", "💾 احفظها في مكتبتك");
      save.type = "button";
      save.addEventListener("click", async function () {
        if (!window.CoreKB) { setStatus("المكتبة مش متاحة — سجّل دخولك من ⚙️.", "bad"); return; }
        try {
          await window.CoreKB.save("ترجمة: " + String(inputEl.value).slice(0, 40), last.text, "content");
          try { await window.CoreKB.index(); } catch (error) {}
          setStatus("اتحفظت في مكتبتك ✓", "ok");
        } catch (error) { setStatus("مش قادر أحفظ.", "bad"); }
      });
      actions.appendChild(save);
    }

    async function run() {
      var text = String(inputEl.value || "").trim();
      if (text.length < 2) { setStatus("حط النص الأول.", "bad"); inputEl.focus(); return; }
      var pair = dirEl && dirEl.value !== "auto" ? dirEl.value : detectPair(text);
      runBtn.disabled = true;
      setStatus("بترجم…");
      if (actions) actions.hidden = true;
      try {
        var mode = "free";
        var result = "";
        try {
          result = await aiTranslate(text, pair);
          if (result && result.length > 1) mode = "ai";
        } catch (error) { result = ""; }

        if (!result) {
          if (isTable(text)) {
            result = await translateTable(text, pair, "free");
          } else {
            result = await freeTranslate(text, pair);
          }
        }

        last = { text: result, mode: mode };
        if (outEl) { outEl.value = result; outEl.hidden = false; }
        buildActions();
        setStatus(mode === "ai" ? "تم ✓ — ترجمة بالموديل" : "تم ✓ — ترجمة آلية مجانية (محدودة يومياً)", "ok");
      } catch (error) {
        setStatus(error && error.message ? error.message : "الترجمة فشلت.", "bad");
      } finally {
        runBtn.disabled = false;
      }
    }

    runBtn.addEventListener("click", run);
    if (pickBtn && fileEl) {
      pickBtn.addEventListener("click", function () { fileEl.click(); });
      fileEl.addEventListener("change", function () {
        var file = fileEl.files && fileEl.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function () { inputEl.value = String(reader.result || ""); setStatus("الملف اتحمّل ✓", "ok"); };
        reader.onerror = function () { setStatus("مش قادر أقرا الملف.", "bad"); };
        reader.readAsText(file);
      });
    }
  }

  window.CoreTranslate = { init: initTranslatePanel, detectPair: detectPair, isTable: isTable, splitChunks: splitChunks };

  try { initTranslatePanel(); } catch (error) { console.error("translate panel failed", error); }
})();
