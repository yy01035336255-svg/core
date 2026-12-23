/* ============================================================
   مستر يوسف — مولّد شعار نصي (v3.86.0)
   ------------------------------------------------------------
   اسمك وسطر تحته ولونين، وبيطلعلك شعار SVG نضيف ينفع على
   الموقع أو الواتساب أو أي مكان، وبينزّل ملف .svg.
   كفاية على الجهاز: مفيش نت ولا مفتاح.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;

  var STYLES = {
    round: { label: "دايرة", radius: 220 },
    card: { label: "بطاقة", radius: 36 },
    plain: { label: "من غير خلفية", radius: 0 }
  };

  function setStatus(text, tone) {
    var el = $("sh-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  function val(id, fallback) {
    var el = $(id);
    var text = el ? String(el.value || "").trim() : "";
    return text || (fallback || "");
  }

  // أي حاجة جوه SVG لازم تتهرّب، وإلا الاسم يبقى كود
  function esc(text) {
    return String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function color(id, fallback) {
    var raw = val(id, fallback);
    return /^#[0-9a-fA-F]{3,8}$/.test(raw) ? raw : fallback;
  }

  function build() {
    var name = val("sh-name");
    if (!name) return "";
    var tag = val("sh-tag");
    var styleKey = val("sh-style", "round");
    var style = STYLES[styleKey] || STYLES.round;
    var bg = color("sh-bg", "#0f6b5c");
    var fg = color("sh-fg", "#ffffff");
    var transparent = styleKey === "plain";
    // حجم الخط بيتظبط على طول الاسم عشان مايطلعش بره الشكل
    var size = Math.max(46, Math.min(120, Math.round(760 / Math.max(3, name.length) * 1.35)));
    var tagSize = Math.max(22, Math.round(size * 0.32));

    var parts = [];
    parts.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 400" width="800" height="400" role="img" aria-label="' + esc(name) + '">');
    if (!transparent) {
      parts.push('<rect x="0" y="0" width="800" height="400" rx="' + style.radius + '" ry="' + style.radius + '" fill="' + bg + '"/>');
      parts.push('<circle cx="400" cy="' + (tag ? 160 : 200) + '" r="' + Math.round(size * 0.95) + '" fill="' + fg + '" opacity="0.07"/>');
    }
    var nameY = tag ? 190 : 215;
    parts.push('<text x="400" y="' + nameY + '" text-anchor="middle" font-family="Segoe UI, Tahoma, Noto Sans Arabic, sans-serif" font-size="' + size + '" font-weight="700" fill="' + (transparent ? bg : fg) + '">' + esc(name) + '</text>');
    if (tag) {
      parts.push('<text x="400" y="' + (nameY + tagSize + 34) + '" text-anchor="middle" font-family="Segoe UI, Tahoma, Noto Sans Arabic, sans-serif" font-size="' + tagSize + '" fill="' + (transparent ? bg : fg) + '" opacity="0.82">' + esc(tag) + '</text>');
    }
    parts.push('</svg>');
    return parts.join("");
  }

  function render() {
    var box = $("sh-preview");
    if (!box) return;
    var svg = build();
    if (svg) box.innerHTML = svg;
    else box.innerHTML = '<p class="hint">اكتب اسم الشعار الأول — الشكل بيظهر هنا على طول.</p>';
    var down = $("sh-download");
    if (down) down.disabled = !svg;
    var copy = $("sh-copy");
    if (copy) copy.disabled = !svg;
  }

  function fileName() {
    var name = val("sh-name", "logo").replace(/[\\/:*?"<>|]/g, "").replace(/\s+/g, "-");
    return (name || "logo") + ".svg";
  }

  function download() {
    var svg = build();
    if (!svg) { setStatus("اكتب اسم الشعار الأول.", "bad"); return; }
    try {
      var blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = fileName();
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      setStatus("الشعار نزل: " + fileName(), "ok");
    } catch (error) { setStatus("المتصفح مش سامح بالتنزيل.", "bad"); }
  }

  function init() {
    var btn = $("sh-build");
    if (!btn) return;
    if (!btn.dataset.bound) {
      btn.dataset.bound = "1";
      btn.addEventListener("click", function () {
        render();
        if (!val("sh-name")) { setStatus("اكتب اسم الشعار الأول.", "bad"); return; }
        setStatus("الشعار جاهز — نزّله أو غيّر الألوان.", "ok");
      });
      ["sh-name", "sh-tag", "sh-style", "sh-bg", "sh-fg"].forEach(function (id) {
        var el = $(id);
        if (!el) return;
        el.addEventListener("input", render);
        el.addEventListener("change", render);
      });
      var down = $("sh-download");
      if (down) down.addEventListener("click", download);
      var cp = $("sh-copy");
      if (cp) cp.addEventListener("click", function () {
        var svg = build();
        if (!svg) { setStatus("اكتب اسم الشعار الأول.", "bad"); return; }
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(svg).then(function () { setStatus("كود الشعار اتنسخ ✓", "ok"); }, function () { setStatus("المتصفح مش سامح بالنسخ.", "bad"); });
            return;
          }
          var temp = document.createElement("textarea");
          temp.value = svg;
          document.body.appendChild(temp);
          temp.select();
          document.execCommand("copy");
          document.body.removeChild(temp);
          setStatus("كود الشعار اتنسخ ✓", "ok");
        } catch (error) { setStatus("المتصفح مش سامح بالنسخ.", "bad"); }
      });
    }
    render();
  }

  window.CoreWordmark = { init: init, build: build, esc: esc, fileName: fileName };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else setTimeout(init, 0);
})();
