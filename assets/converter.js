/* ============================================================
   مستر يوسف — المحوّل (v3.47.0)
   ------------------------------------------------------------
   تحويل الملفات جوه المتصفح: CSV/TSV ↔ JSON، نص وماركداون → HTML،
   HTML → نص، وصور بين PNG/JPEG/WebP. الملف مبيطلعش من الجهاز.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var el = B.el;
  var store = B.store;

  function detectDelimiter(text) {
    var first = String(text || "").split(/\r?\n/)[0] || "";
    var tabs = (first.match(/\t/g) || []).length;
    var commas = (first.match(/,/g) || []).length;
    var semis = (first.match(/;/g) || []).length;
    if (tabs > commas && tabs > semis) return "\t";
    if (semis > commas) return ";";
    return ",";
  }

  function parseCsv(text, delimiter) {
    var delim = delimiter || detectDelimiter(text);
    var rows = [];
    var row = [];
    var field = "";
    var quoted = false;
    var source = String(text || "").replace(/^\uFEFF/, "");
    for (var i = 0; i < source.length; i++) {
      var ch = source.charAt(i);
      if (quoted) {
        if (ch === '"') {
          if (source.charAt(i + 1) === '"') { field += '"'; i++; }
          else quoted = false;
        } else field += ch;
        continue;
      }
      if (ch === '"') { quoted = true; continue; }
      if (ch === delim) { row.push(field); field = ""; continue; }
      if (ch === "\n") { row.push(field); rows.push(row); row = []; field = ""; continue; }
      if (ch === "\r") continue;
      field += ch;
    }
    if (field.length || row.length) { row.push(field); rows.push(row); }
    return rows.filter(function (cells) { return cells.some(function (cell) { return String(cell).trim() !== ""; }); });
  }

  function rowsToObjects(rows) {
    if (!rows.length) return [];
    var header = rows[0].map(function (cell, index) { return String(cell || "").trim() || ("col" + (index + 1)); });
    return rows.slice(1).map(function (cells) {
      var item = {};
      header.forEach(function (key, index) { item[key] = cells[index] == null ? "" : cells[index]; });
      return item;
    });
  }

  function objectsToRows(list) {
    var keys = [];
    list.forEach(function (item) {
      Object.keys(item || {}).forEach(function (key) { if (keys.indexOf(key) === -1) keys.push(key); });
    });
    var rows = [keys];
    list.forEach(function (item) {
      rows.push(keys.map(function (key) {
        var value = item ? item[key] : "";
        if (value && typeof value === "object") return JSON.stringify(value);
        return value == null ? "" : String(value);
      }));
    });
    return rows;
  }

  function rowsToCsv(rows) {
    return rows.map(function (cells) {
      return cells.map(function (cell) {
        var value = String(cell == null ? "" : cell);
        return /[",\n]/.test(value) ? '"' + value.replace(/"/g, '""') + '"' : value;
      }).join(",");
    }).join("\n");
  }

  function escapeHtml(value) {
    return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function markdownToHtml(text) {
    var lines = String(text || "").replace(/\r/g, "").split("\n");
    var out = [];
    var inList = false;
    lines.forEach(function (line) {
      var trimmed = line.trim();
      if (/^#{1,6}\s+/.test(trimmed)) {
        if (inList) { out.push("</ul>"); inList = false; }
        var level = trimmed.match(/^#+/)[0].length;
        out.push("<h" + level + ">" + inline(trimmed.replace(/^#+\s+/, "")) + "</h" + level + ">");
        return;
      }
      if (/^[-*]\s+/.test(trimmed)) {
        if (!inList) { out.push("<ul>"); inList = true; }
        out.push("<li>" + inline(trimmed.replace(/^[-*]\s+/, "")) + "</li>");
        return;
      }
      if (inList) { out.push("</ul>"); inList = false; }
      if (!trimmed) { out.push(""); return; }
      out.push("<p>" + inline(trimmed) + "</p>");
    });
    if (inList) out.push("</ul>");
    return out.join("\n");
  }

  function inline(text) {
    return escapeHtml(text)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
  }

  function htmlToText(html) {
    return String(html || "")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function readText(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || "")); };
      reader.onerror = function () { reject(new Error("مش قادر أقرا الملف.")); };
      reader.readAsText(file);
    });
  }

  function initConverterPanel() {
    var drop = $("cv-drop"), input = $("cv-input"), targetEl = $("cv-target");
    var runBtn = $("cv-run"), statusEl = $("cv-status");
    var outEl = $("cv-out"), previewWrap = $("cv-preview-wrap"), previewEl = $("cv-preview"), actions = $("cv-actions");
    if (!drop || !input) return;
    var current = { name: "", text: "", blob: null, type: "", preview: "" };

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function reset() {
      if (outEl) { outEl.hidden = true; outEl.value = ""; }
      if (previewWrap) previewWrap.hidden = true;
      if (actions) actions.hidden = true;
    }

    function showText(text, label) {
      if (outEl) { outEl.value = text; outEl.hidden = false; }
      if (previewWrap) previewWrap.hidden = true;
      current.text = text;
      current.blob = null;
      buildActions(label || "txt");
    }

    function showImage(blob, url) {
      if (previewWrap && previewEl) { previewEl.src = url; previewWrap.hidden = false; }
      if (outEl) outEl.hidden = true;
      current.blob = blob;
      buildActions(blob.type.indexOf("jpeg") > -1 ? "jpg" : "png");
    }

    function download(name, blob) {
      var url = URL.createObjectURL(blob);
      var link = document.createElement("a");
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    }

    function buildActions(ext) {
      if (!actions) return;
      actions.hidden = false;
      actions.innerHTML = "";
      var base = (current.name || "file").replace(/\.[^.]+$/, "") || "file";

      var save = el("button", "mini primary", "⬇️ نزّل الملف");
      save.type = "button";
      save.addEventListener("click", function () {
        if (current.blob) download(base + "." + ext, current.blob);
        else {
          var type = ext === "json" ? "application/json" : ext === "html" ? "text/html" : ext === "md" ? "text/markdown" : "text/plain";
          download(base + "." + ext, new Blob([current.text], { type: type + ";charset=utf-8" }));
        }
        setStatus("اتنزّل ✓", "ok");
      });
      actions.appendChild(save);

      if (!current.blob) {
        var copy = el("button", "mini", "📋 انسخ");
        copy.type = "button";
        copy.addEventListener("click", function () {
          try { navigator.clipboard.writeText(current.text); setStatus("اتنسخ ✓", "ok"); }
          catch (error) { setStatus("مش قادر أنسخ.", "bad"); }
        });
        actions.appendChild(copy);

        var keep = el("button", "mini", "💾 احفظه في مكتبتك");
        keep.type = "button";
        keep.addEventListener("click", async function () {
          if (!window.CoreKB) { setStatus("المكتبة مش متاحة — سجّل دخولك من ⚙️.", "bad"); return; }
          try {
            await window.CoreKB.save("محوّل: " + base.slice(0, 40), current.text, "content");
            try { await window.CoreKB.index(); } catch (error) {}
            setStatus("اتحفظ في مكتبتك ✓", "ok");
          } catch (error) { setStatus("مش قادر أحفظ — سجّل دخولك من ⚙️.", "bad"); }
        });
        actions.appendChild(keep);
      }
    }

    async function convert(file) {
      var name = String(file.name || "").toLowerCase();
      var target = targetEl ? targetEl.value : "json";
      var isImage = String(file.type || "").indexOf("image/") === 0 || /\.(png|jpe?g|webp|gif)$/.test(name);

      if (isImage) {
        if (target !== "png" && target !== "jpeg") {
          setStatus("الصور بتتحوّل لـ PNG أو JPEG بس — اختار واحدة منهم.", "bad");
          return;
        }
        var bitmap = await createImageBitmap(file).catch(function () { return null; });
        if (!bitmap) { setStatus("مش قادر أفتح الصورة دي.", "bad"); return; }
        var canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        canvas.getContext("2d").drawImage(bitmap, 0, 0);
        var mime = target === "jpeg" ? "image/jpeg" : "image/png";
        var blob = await new Promise(function (resolve) { canvas.toBlob(resolve, mime, 0.92); });
        if (!blob) { setStatus("التحويل فشل.", "bad"); return; }
        showImage(blob, URL.createObjectURL(blob));
        setStatus("اتحوّلت ✓ — " + bitmap.width + "×" + bitmap.height + " · " + Math.round(blob.size / 1024) + " كيلو", "ok");
        return;
      }

      var text = await readText(file);
      if (target === "json") {
        if (/\.(csv|tsv)$/.test(name) || text.indexOf(",") > -1 && text.split("\n").length > 2 && text.trim().charAt(0) !== "{") {
          var rows = parseCsv(text);
          showText(JSON.stringify(rowsToObjects(rows), null, 2), "json");
        } else {
          var parsed;
          try { parsed = JSON.parse(text); }
          catch (error) { setStatus("الملف مش JSON سليم — مش قادر أحوّله.", "bad"); return; }
          showText(JSON.stringify(parsed, null, 2), "json");
        }
      } else if (target === "csv") {
        var list;
        try { list = JSON.parse(text); }
        catch (error) { setStatus("محتاج ملف JSON (مصفوفة كائنات) عشان أطلّع CSV.", "bad"); return; }
        if (!Array.isArray(list)) { setStatus("الـ JSON لازم يكون مصفوفة.", "bad"); return; }
        showText(rowsToCsv(objectsToRows(list)), "csv");
      } else if (target === "html") {
        var body = /\.html?$/.test(name) ? text : markdownToHtml(text);
        var page = "<!doctype html><html lang='ar' dir='rtl'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width, initial-scale=1'><title>" +
          escapeHtml((current.name || "ملف").replace(/\.[^.]+$/, "")) +
          "</title><style>body{font-family:system-ui,Tahoma,sans-serif;line-height:1.9;max-width:720px;margin:0 auto;padding:24px 18px;color:var(--ink, #1c1c1c)}code{background:#f0eee8;padding:2px 6px;border-radius:6px}a{color:#1f6f5f}</style></head><body>\n" +
          body + "\n</body></html>";
        showText(page, "html");
      } else if (target === "text") {
        showText(/\.html?$/.test(name) ? htmlToText(text) : text, "txt");
      } else if (target === "md") {
        if (/\.html?$/.test(name)) {
          showText(htmlToText(text), "md");
        } else if (/\.(csv|tsv)$/.test(name)) {
          var tableRows = parseCsv(text);
          var md = [];
          if (tableRows.length) {
            md.push("| " + tableRows[0].join(" | ") + " |");
            md.push("| " + tableRows[0].map(function () { return "---"; }).join(" | ") + " |");
            tableRows.slice(1).forEach(function (cells) { md.push("| " + cells.join(" | ") + " |"); });
          }
          showText(md.join("\n"), "md");
        } else {
          showText(text, "md");
        }
      } else {
        showText(text, "txt");
      }
      setStatus("تم ✓", "ok");
    }

    async function handle(file) {
      if (!file) return;
      reset();
      current = { name: file.name || "file", text: "", blob: null, type: file.type || "", preview: "" };
      setStatus("بحوّل…");
      try { await convert(file); }
      catch (error) { setStatus(error && error.message ? error.message : "التحويل فشل.", "bad"); }
    }

    drop.addEventListener("click", function () { input.click(); });
    drop.setAttribute("tabindex", "0");
    drop.setAttribute("role", "button");
    drop.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); input.click(); }
    });
    input.addEventListener("change", function () { handle(input.files && input.files[0]); });
    ["dragenter", "dragover"].forEach(function (kind) {
      drop.addEventListener(kind, function (event) { event.preventDefault(); drop.classList.add("over"); });
    });
    ["dragleave", "drop"].forEach(function (kind) {
      drop.addEventListener(kind, function (event) { event.preventDefault(); drop.classList.remove("over"); });
    });
    drop.addEventListener("drop", function (event) {
      handle(event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0]);
    });
    if (runBtn) runBtn.addEventListener("click", function () { setStatus("ارمي الملف الأول."); });
  }

  window.CoreConverter = { init: initConverterPanel, parseCsv: parseCsv, markdownToHtml: markdownToHtml, htmlToText: htmlToText };

  try { initConverterPanel(); } catch (error) { console.error("converter panel failed", error); }
})();
