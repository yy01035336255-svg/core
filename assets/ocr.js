/* ============================================================
   مستر يوسف — قارئ الصور (OCR) (v3.52.0)
   ------------------------------------------------------------
   صورة أو سكرين شوت → نص عربي نضيف. كل الشغل جوه المتصفح
   (tesseract.js من CDN وقت الحاجة بس)، والصورة مبيطلعش من الجهاز.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var el = B.el;

  var TESSERACT_CDN = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
  var LANG_PATH = "https://tessdata.projectnaptha.com/4.0.0";

  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    return new Promise(function (resolve, reject) {
      var tag = document.createElement("script");
      tag.src = TESSERACT_CDN;
      tag.onload = function () {
        if (window.Tesseract) resolve(window.Tesseract);
        else reject(new Error("محرّك القراءة مش اتحمّل."));
      };
      tag.onerror = function () { reject(new Error("مش قادر أجيب محرّك القراءة — محتاج نت أول مرة.")); };
      document.head.appendChild(tag);
    });
  }

  function cleanText(text) {
    return String(text || "")
      .replace(/\r/g, "")
      .replace(/[ \t]+/g, " ")
      .split("\n")
      .map(function (line) { return line.trim(); })
      .filter(function (line, index, list) { return line.length || (index > 0 && list[index - 1].length); })
      .join("\n")
      .trim();
  }

  function initOcrPanel() {
    var drop = $("ocr-drop"), input = $("ocr-input"), statusEl = $("ocr-status");
    var previewWrap = $("ocr-preview-wrap"), previewEl = $("ocr-preview");
    var outEl = $("ocr-out"), actions = $("ocr-actions");
    if (!drop || !input) return;
    var last = { text: "", name: "" };

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function buildActions() {
      if (!actions) return;
      actions.hidden = false;
      actions.innerHTML = "";

      var copy = el("button", "mini", "📋 انسخ النص");
      copy.type = "button";
      copy.addEventListener("click", function () {
        try { navigator.clipboard.writeText(last.text); setStatus("اتنسخ ✓", "ok"); }
        catch (error) { setStatus("مش قادر أنسخ.", "bad"); }
      });
      actions.appendChild(copy);

      var send = el("button", "mini", "📄 كمّل عليه في قارئ الملفات");
      send.type = "button";
      send.addEventListener("click", function () {
        var fileText = $("file-text");
        if (fileText) {
          fileText.value = last.text;
          fileText.hidden = false;
        }
        var opener = document.querySelector('[data-open="files"]');
        if (opener) opener.click();
        setStatus("النص اتحط في قارئ الملفات — تقدر تحفظه أو تنزّله من هناك.");
      });
      actions.appendChild(send);

      var save = el("button", "mini primary", "💾 احفظه في مكتبتك");
      save.type = "button";
      save.addEventListener("click", async function () {
        if (!window.CoreKB) { setStatus("المكتبة مش متاحة — سجّل دخولك من ⚙️.", "bad"); return; }
        try {
          await window.CoreKB.save("OCR: " + (last.name || "صورة").slice(0, 40), last.text, "content");
          try { await window.CoreKB.index(); } catch (error) {}
          setStatus("اتحفظ في مكتبتك ✓", "ok");
        } catch (error) { setStatus("مش قادر أحفظ — سجّل دخولك من ⚙️.", "bad"); }
      });
      actions.appendChild(save);
    }

    async function readImage(file) {
      if (!file) return;
      last = { text: "", name: file.name || "صورة" };
      if (outEl) { outEl.hidden = true; outEl.value = ""; }
      if (actions) actions.hidden = true;
      if (previewWrap && previewEl) {
        try { previewEl.src = URL.createObjectURL(file); previewWrap.hidden = false; }
        catch (error) { previewWrap.hidden = true; }
      }

      try {
        setStatus("بجهّز محرّك القراءة… (أول مرة بس)");
        var Tesseract = await loadTesseract();
        setStatus("بقرا الصورة…");
        var result = await Tesseract.recognize(file, "ara+eng", {
          langPath: LANG_PATH,
          logger: function (message) {
            if (message && message.status === "recognizing text" && typeof message.progress === "number") {
              setStatus("بقرا الصورة… " + Math.round(message.progress * 100) + "%");
            }
          }
        });
        var text = cleanText(result && result.data ? result.data.text : "");
        if (!text) {
          setStatus("مفيش نص واضح في الصورة — جرّب صورة أوضح أو أقرب.", "bad");
          return;
        }
        last.text = text;
        if (outEl) { outEl.value = text; outEl.hidden = false; }
        buildActions();
        setStatus("تم ✓ — " + text.split("\n").length + " سطر. راجع النص وعدّله لو محتاج.", "ok");
      } catch (error) {
        setStatus(error && error.message ? error.message : "القراءة فشلت — جرّب صورة تانية.", "bad");
      }
    }

    drop.addEventListener("click", function () { input.click(); });
    drop.setAttribute("tabindex", "0");
    drop.setAttribute("role", "button");
    drop.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); input.click(); }
    });
    input.addEventListener("change", function () { readImage(input.files && input.files[0]); });
    ["dragenter", "dragover"].forEach(function (kind) {
      drop.addEventListener(kind, function (event) { event.preventDefault(); drop.classList.add("over"); });
    });
    ["dragleave", "drop"].forEach(function (kind) {
      drop.addEventListener(kind, function (event) { event.preventDefault(); drop.classList.remove("over"); });
    });
    drop.addEventListener("drop", function (event) {
      readImage(event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0]);
    });
  }

  window.CoreOcr = { init: initOcrPanel, clean: cleanText };

  try { initOcrPanel(); } catch (error) { console.error("ocr panel failed", error); }
})();
