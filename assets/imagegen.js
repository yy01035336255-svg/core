/* ============================================================
   مستر يوسف — مولّد الصور (v3.50.0)
   ------------------------------------------------------------
   مسارين:
   ١) تصميم محلي: SVG بيتولّد من الوصف (ألوان + أشكال + نص) —
      شغال من غير أي مفتاح ولا نت، وبيتنزّل PNG.
   ٢) صورة بالـAI: بمفتاح Google اللي في الإعدادات (Gemini image).
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var el = B.el;
  var store = B.store;

  var PALETTES = [
    ["#1f6f5f", "#0f3d33", "#f4efe4"],
    ["#c2410c", "#7c2d12", "#fff7ed"],
    ["#1e3a8a", "#0f1f4b", "#eef2ff"],
    ["#7c3aed", "#3b1d78", "#f5f3ff"],
    ["#be123c", "#7f1d1d", "#fff1f2"],
    ["#0f766e", "#134e4a", "#ecfdf5"]
  ];

  function hashOf(text) {
    var hash = 0;
    var value = String(text || "");
    for (var i = 0; i < value.length; i++) hash = (hash * 31 + value.charCodeAt(i)) % 100000;
    return hash;
  }

  function paletteFor(text) {
    var words = String(text || "");
    if (/بني|قهوة|ذهبي|ترابي/.test(words)) return PALETTES[1];
    if (/أزرق|بحر|سماء|هادئ/.test(words)) return PALETTES[2];
    if (/بنفسج|وردي|ورد|حلم/.test(words)) return PALETTES[3];
    if (/أحمر|قوي|طاقة|حار/.test(words)) return PALETTES[4];
    if (/أخضر|طبيعة|زرع|نعناع/.test(words)) return PALETTES[5];
    return PALETTES[hashOf(words) % PALETTES.length];
  }

  function escapeXml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function wrapText(text, maxChars) {
    var words = String(text || "").split(/\s+/).filter(Boolean);
    var lines = [];
    var line = "";
    words.forEach(function (word) {
      if ((line + " " + word).trim().length > maxChars) {
        if (line) lines.push(line.trim());
        line = word;
      } else {
        line = (line + " " + word).trim();
      }
    });
    if (line) lines.push(line.trim());
    return lines.slice(0, 4);
  }

  function buildSvg(prompt, width, height) {
    var palette = paletteFor(prompt);
    var accent = palette[0];
    var deep = palette[1];
    var light = palette[2];
    var hash = hashOf(prompt);
    var title = String(prompt || "صورة").trim();
    var lines = wrapText(title, Math.max(14, Math.round(width / 46)));
    var fontSize = Math.round(width / 18);
    var startY = Math.round(height * 0.52) - (lines.length - 1) * Math.round(fontSize * 0.7);

    var shapes = "";
    for (var i = 0; i < 5; i++) {
      var seed = (hash + i * 977) % 1000;
      var cx = Math.round((seed / 1000) * width);
      var cy = Math.round((((seed * 7) % 1000) / 1000) * height);
      var radius = Math.round(width * (0.08 + ((seed % 60) / 600)));
      var opacity = (0.10 + ((seed % 20) / 100)).toFixed(2);
      shapes += '<circle cx="' + cx + '" cy="' + cy + '" r="' + radius + '" fill="' + light + '" opacity="' + opacity + '"/>';
    }

    var textLines = lines.map(function (line, index) {
      var y = startY + index * Math.round(fontSize * 1.25);
      return '<text x="' + Math.round(width / 2) + '" y="' + y + '" text-anchor="middle" font-family="system-ui, Tahoma, sans-serif" font-size="' + fontSize + '" font-weight="700" fill="' + light + '">' + escapeXml(line) + "</text>";
    }).join("");

    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '" viewBox="0 0 ' + width + " " + height + '" dir="rtl">' +
      "<defs><linearGradient id='bg' x1='0' y1='0' x2='1' y2='1'>" +
      "<stop offset='0%' stop-color='" + accent + "'/><stop offset='100%' stop-color='" + deep + "'/>" +
      "</linearGradient></defs>" +
      "<rect width='" + width + "' height='" + height + "' fill='url(#bg)'/>" +
      shapes +
      "<rect x='" + Math.round(width * 0.06) + "' y='" + Math.round(height * 0.08) + "' width='" + Math.round(width * 0.88) + "' height='" + Math.round(height * 0.84) + "' rx='" + Math.round(width * 0.04) + "' fill='none' stroke='" + light + "' stroke-opacity='0.35' stroke-width='2'/>" +
      textLines +
      '<text x="' + Math.round(width / 2) + '" y="' + Math.round(height * 0.9) + '" text-anchor="middle" font-family="system-ui, Tahoma, sans-serif" font-size="' + Math.round(width / 42) + '" fill="' + light + '" opacity="0.75">مستر يوسف</text>' +
      "</svg>";
  }

  function svgToPng(svg, width, height) {
    return new Promise(function (resolve, reject) {
      var blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var image = new Image();
      image.onload = function () {
        var canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        var context = canvas.getContext("2d");
        context.drawImage(image, 0, 0, width, height);
        URL.revokeObjectURL(url);
        canvas.toBlob(function (png) {
          if (png) resolve(png); else reject(new Error("مش قادر أحوّل الصورة."));
        }, "image/png");
      };
      image.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("مش قادر أجهّز الصورة."));
      };
      image.src = url;
    });
  }

  function googleKey() {
    var keys = ["core.key.google", "core.google.key", "google-key"];
    for (var i = 0; i < keys.length; i++) {
      var value = store.get(keys[i], "");
      if (value && String(value).length > 10) return String(value);
    }
    try {
      var provider = JSON.parse(store.get("core.providers", "{}"));
      if (provider && provider.google && provider.google.key) return provider.google.key;
    } catch (error) {}
    return "";
  }

  async function aiImage(prompt) {
    var key = googleKey();
    if (!key) throw new Error("محتاج مفتاح Google في الإعدادات عشان صور الـAI — «تصميم محلي» شغال من غيره.");
    var ctl = (typeof AbortController === "function") ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 28000) : 0;
    var response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=" + encodeURIComponent(key), {
      method: "POST",
      signal: ctl ? ctl.signal : undefined,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: "اعمل صورة لهذا الوصف، من غير أي كلام: " + prompt }] }],
        generationConfig: { responseModalities: ["TEXT", "IMAGE"] }
      })
    });
    if (timer) clearTimeout(timer);
    var data = await response.json().catch(function () { return null; });
    if (!response.ok) {
      var reason = data && data.error && data.error.message ? data.error.message : "HTTP " + response.status;
      throw new Error("مزوّد الصور رفض الطلب: " + String(reason).slice(0, 120));
    }
    var parts = (data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
    for (var i = 0; i < parts.length; i++) {
      var inline = parts[i].inlineData || parts[i].inline_data;
      if (inline && inline.data) {
        var bytes = atob(inline.data);
        var buffer = new Uint8Array(bytes.length);
        for (var b = 0; b < bytes.length; b++) buffer[b] = bytes.charCodeAt(b);
        return new Blob([buffer], { type: inline.mimeType || inline.mime_type || "image/png" });
      }
    }
    throw new Error("المزوّد رجّع نص بس من غير صورة — جرّب وصف تاني.");
  }

  function initImageGenPanel() {
    var promptEl = $("ig-prompt"), modeEl = $("ig-mode"), sizeEl = $("ig-size");
    var runBtn = $("ig-run"), statusEl = $("ig-status");
    var previewWrap = $("ig-preview-wrap"), previewEl = $("ig-preview"), actions = $("ig-actions");
    if (!promptEl || !runBtn) return;
    var current = { blob: null, name: "image" };

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function size() {
      var parts = String(sizeEl ? sizeEl.value : "1080x1080").split("x");
      return { width: Number(parts[0]) || 1080, height: Number(parts[1]) || 1080 };
    }

    function buildActions() {
      if (!actions) return;
      actions.hidden = false;
      actions.innerHTML = "";

      var download = el("button","mini primary","نزّل الصورة");
      download.type = "button";
      download.addEventListener("click", function () {
        if (!current.blob) return;
        var url = URL.createObjectURL(current.blob);
        var link = document.createElement("a");
        link.href = url;
        link.download = current.name + ".png";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        setStatus("اتنزّلت","ok");
      });
      actions.appendChild(download);

      var save = el("button","mini","احفظها في مكتبتك");
      save.type = "button";
      save.addEventListener("click", async function () {
        if (!window.CoreKB) { setStatus("المكتبة مش متاحة.", "bad"); return; }
        try {
          await window.CoreKB.save("صورة: " + String(promptEl.value).slice(0, 40), "صورة مولّدة من الوصف: " + promptEl.value, "content");
          setStatus("اتحفظ الوصف في مكتبتك","ok");
        } catch (error) { setStatus("مش قادر أحفظ.", "bad"); }
      });
      actions.appendChild(save);
    }

    runBtn.addEventListener("click", async function () {
      var prompt = String(promptEl.value || "").trim();
      if (prompt.length < 4) { setStatus("اكتب وصف الصورة الأول.", "bad"); promptEl.focus(); return; }
      var box = size();
      runBtn.disabled = true;
      setStatus("بجهّز الصورة…");
      if (actions) actions.hidden = true;
      try {
        var blob;
        var mode = modeEl ? modeEl.value : "local";
        if (mode === "ai") {
          blob = await aiImage(prompt);
        } else {
          var svg = buildSvg(prompt, box.width, box.height);
          blob = await svgToPng(svg, box.width, box.height);
        }
        current = { blob: blob, name: "صورة-" + Date.now() };
        if (previewWrap && previewEl) {
          previewEl.src = URL.createObjectURL(blob);
          previewWrap.hidden = false;
        }
        buildActions();
        setStatus("جاهزة —"+ box.width +"×"+ box.height +"·"+ Math.round(blob.size / 1024) +"كيلو","ok");
      } catch (error) {
        setStatus(error && error.message ? error.message : "مش قادر أعمل الصورة.", "bad");
      } finally {
        runBtn.disabled = false;
      }
    });
  }

  window.CoreImageGen = { init: initImageGenPanel, buildSvg: buildSvg, paletteFor: paletteFor };

  try { initImageGenPanel(); } catch (error) { console.error("imagegen panel failed", error); }
})();
