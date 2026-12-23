/* ============================================================
   مستر يوسف — صانع صورة عرض (v3.87.0)
   ------------------------------------------------------------
   كلامك على صورة مربعة ١٠٨٠×١٠٨٠ جاهزة للواتساب أو أي مكان،
   بلونين تختارهم، وتنزّلها PNG بضغطة.
   كله على الجهاز: مفيش نت ولا مفتاح.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var SIZE = 1080;

  function setStatus(text, tone) {
    var el = $("im-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  function val(id, fallback) {
    var el = $(id);
    var text = el ? String(el.value || "").trim() : "";
    return text || (fallback || "");
  }

  function color(id, fallback) {
    var raw = val(id, fallback);
    return /^#[0-9a-fA-F]{3,8}$/.test(raw) ? raw : fallback;
  }

  // بنقسّم الكلام سطور على حسب عرض الصورة، مش على حسب عدد الحروف
  function wrap(ctx, text, maxWidth) {
    var words = String(text || "").split(/\s+/).filter(Boolean);
    var lines = [];
    var line = "";
    words.forEach(function (word) {
      var next = line ? line + " " + word : word;
      if (ctx.measureText(next).width > maxWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    });
    if (line) lines.push(line);
    return lines;
  }

  function canvas() { return $("im-canvas"); }

  function draw() {
    var el = canvas();
    if (!el) return null;
    var ctx = el.getContext ? el.getContext("2d") : null;
    if (!ctx) return null;
    el.width = SIZE;
    el.height = SIZE;
    var bg = color("im-bg", "#0f6b5c");
    var fg = color("im-fg", "#ffffff");
    var title = val("im-title", "اكتب كلامك");
    var sub = val("im-sub");

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.fillStyle = fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = "rtl";

    var titleSize = 84;
    var lines = wrap(ctx, title, SIZE - 160);
    if (lines.length > 4) { titleSize = 62; lines = wrap(ctx, title, SIZE - 140); }
    ctx.font = "700 " + titleSize + "px 'Segoe UI', Tahoma, 'Noto Sans Arabic', sans-serif";
    lines = wrap(ctx, title, SIZE - 160);

    var lineHeight = Math.round(titleSize * 1.35);
    var blockHeight = lines.length * lineHeight + (sub ? 120 : 0);
    var startY = Math.round((SIZE - blockHeight) / 2 + lineHeight / 2);
    lines.forEach(function (line, index) {
      ctx.fillText(line, SIZE / 2, startY + index * lineHeight);
    });
    if (sub) {
      ctx.font = "400 44px 'Segoe UI', Tahoma, 'Noto Sans Arabic', sans-serif";
      var subLines = wrap(ctx, sub, SIZE - 200);
      var subY = startY + lines.length * lineHeight + 40;
      subLines.slice(0, 2).forEach(function (line, index) {
        ctx.globalAlpha = 0.85;
        ctx.fillText(line, SIZE / 2, subY + index * 60);
      });
      ctx.globalAlpha = 1;
    }
    return el;
  }

  function download() {
    var el = draw();
    if (!el) { setStatus("الصورة مش متاحة في المتصفح ده.", "bad"); return; }
    try {
      var name = val("im-title", "صورة").replace(/[\\/:*?"<>|]/g, "").slice(0, 30).replace(/\s+/g, "-");
      var finish = function (blob) {
        if (!blob) { setStatus("مش قادر أعمل الصورة.", "bad"); return; }
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = name + ".png";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        setStatus("الصورة نزلت: " + name + ".png", "ok");
      };
      if (el.toBlob) el.toBlob(finish, "image/png");
      else setStatus("المتصفح مش سامح بالتنزيل.", "bad");
    } catch (error) { setStatus("المتصفح مش سامح بالتنزيل.", "bad"); }
  }

  function init() {
    var btn = $("im-build");
    if (!btn) return;
    if (!btn.dataset.bound) {
      btn.dataset.bound = "1";
      btn.addEventListener("click", function () {
        var el = draw();
        if (!el) { setStatus("الصورة مش متاحة في المتصفح ده.", "bad"); return; }
        setStatus("الصورة جاهزة — نزّلها PNG.", "ok");
      });
      ["im-title", "im-sub", "im-bg", "im-fg"].forEach(function (id) {
        var el = $(id);
        if (el) el.addEventListener("input", function () { draw(); });
      });
      var down = $("im-download");
      if (down) down.addEventListener("click", download);
    }
    draw();
  }

  window.CoreShareImage = { init: init, draw: draw, wrap: wrap, SIZE: SIZE };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else setTimeout(init, 0);
})();
