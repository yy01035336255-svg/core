/* ============================================================
   مستر يوسف — فيديو من العرض التقديمي
   ------------------------------------------------------------
   بياخد شرائح العرض اللي في قسم «عروض تقديمية» ويرسمها على
   كانفس ١٠٨٠×١٠٨٠، وبيسجّلها فيديو ٣ ثواني للشريحة، وينزّله
   على جهازك. كله في المتصفح — مفيش سيرفر ولا مفتاح.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;

  var KEY = "slides.v1";
  var W = 1080;
  var H = 1080;
  var PER_SLIDE = 3000; // ٣ ثواني للشريحة
  var FPS = 30;

  var BG = "#f6f5f2";
  var INK = "#1b1b1b";
  var MUTED = "#5d5d5d";
  var ACCENT = "#0f6b5c";
  var ACCENT_SOFT = "#e7f1ef";
  var FONT = '"Noto Naskh Arabic", "Segoe UI", Tahoma, Arial, sans-serif';

  function bulletsOf(body) {
    return String(body || "")
      .split(/\r?\n/)
      .map(function (line) { return line.replace(/^[-•*]\s*/, "").trim(); })
      .filter(function (line) { return line.length > 0; });
  }

  function loadDeck() {
    var raw = "";
    try { raw = store.get(KEY, ""); } catch (error) { raw = ""; }
    if (!raw) {
      // أول مرة: نبدأ بالعرض الافتراضي بدل ما نقول «مفيش شرائح»
      var seed = window.CoreSlides && window.CoreSlides.blankDeck ? window.CoreSlides.blankDeck() : null;
      if (seed) {
        try { store.set(KEY, JSON.stringify(seed)); } catch (error) {}
        return seed;
      }
      return null;
    }
    try {
      var deck = JSON.parse(raw);
      if (!deck || !Array.isArray(deck.slides) || !deck.slides.length) return null;
      return deck;
    } catch (error) {
      return null;
    }
  }

  // بيلف النص على عرض معيّن ويرجّع السطور
  function wrap(ctx, text, maxWidth) {
    var words = String(text || "").split(/\s+/).filter(Boolean);
    var lines = [];
    var line = "";
    for (var i = 0; i < words.length; i += 1) {
      var test = line ? line + " " + words[i] : words[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = words[i];
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function fitFont(ctx, text, maxWidth, maxLines, startSize, weight) {
    var size = startSize;
    while (size > 24) {
      ctx.font = (weight || "700") + " " + size + "px " + FONT;
      var lines = wrap(ctx, text, maxWidth);
      if (lines.length <= maxLines) return { size: size, lines: lines };
      size -= 4;
    }
    ctx.font = (weight || "700") + " " + size + "px " + FONT;
    return { size: size, lines: wrap(ctx, text, maxWidth) };
  }

  function drawBase(ctx) {
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, W, H);
    // شريط أخضر رفيع تحت
    ctx.fillStyle = ACCENT;
    ctx.fillRect(0, H - 16, W, 16);
  }

  function drawCenter(ctx, slide) {
    var pad = 110;
    var maxW = W - pad * 2;
    var title = fitFont(ctx, slide.title || "", maxW, 4, 96, "700");
    var sub = fitFont(ctx, slide.body || "", maxW, 5, 46, "400");
    var titleH = title.lines.length * title.size * 1.35;
    var subH = sub.lines.length * sub.size * 1.5;
    var total = titleH + (sub.lines.length ? 40 + subH : 0);
    var y = (H - total) / 2 + title.size * 0.85;

    ctx.direction = "rtl";
    ctx.textAlign = "center";
    ctx.fillStyle = INK;
    ctx.font = "700 " + title.size + "px " + FONT;
    title.lines.forEach(function (line) {
      ctx.fillText(line, W / 2, y);
      y += title.size * 1.35;
    });

    if (sub.lines.length) {
      y += 20;
      ctx.fillStyle = MUTED;
      ctx.font = "400 " + sub.size + "px " + FONT;
      sub.lines.forEach(function (line) {
        ctx.fillText(line, W / 2, y);
        y += sub.size * 1.5;
      });
    }
  }

  function drawLeft(ctx, slide, isBullets) {
    var pad = 96;
    var maxW = W - pad * 2 - 20;
    var title = fitFont(ctx, slide.title || "", maxW, 3, 78, "700");
    var top = 150;

    ctx.direction = "rtl";
    ctx.textAlign = "right";
    ctx.fillStyle = ACCENT;
    ctx.fillRect(W - pad - 96, top - title.size - 24, 96, 10);

    ctx.fillStyle = INK;
    ctx.font = "700 " + title.size + "px " + FONT;
    var y = top + title.size * 0.6;
    title.lines.forEach(function (line) {
      ctx.fillText(line, W - pad, y);
      y += title.size * 1.35;
    });

    y += 40;

    if (isBullets) {
      var items = bulletsOf(slide.body);
      var size = items.length > 6 ? 40 : 46;
      ctx.font = "400 " + size + "px " + FONT;
      var lineH = size * 1.55;
      items.forEach(function (item) {
        var lines = wrap(ctx, item, maxW - 50);
        // نقطة
        ctx.fillStyle = ACCENT;
        ctx.beginPath();
        ctx.arc(W - pad - 14, y - size * 0.32, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = INK;
        lines.forEach(function (line) {
          if (y > H - 120) return;
          ctx.fillText(line, W - pad - 44, y);
          y += lineH;
        });
        y += 12;
      });
    } else {
      var body = fitFont(ctx, slide.body || "", maxW, 12, 44, "400");
      ctx.fillStyle = INK;
      ctx.font = "400 " + body.size + "px " + FONT;
      body.lines.forEach(function (line) {
        if (y > H - 110) return;
        ctx.fillText(line, W - pad, y);
        y += body.size * 1.55;
      });
    }
  }

  function drawSlide(ctx, slide, index, total, progress) {
    drawBase(ctx);
    var layout = slide.layout || "bullets";
    if (layout === "title" || layout === "section") {
      drawCenter(ctx, slide);
    } else {
      drawLeft(ctx, slide, layout === "bullets");
    }

    // رقم الشريحة + شريط تقدّم
    ctx.direction = "ltr";
    ctx.textAlign = "left";
    ctx.fillStyle = MUTED;
    ctx.font = "400 34px " + FONT;
    ctx.fillText((index + 1) + " / " + total, 96, H - 56);

    ctx.fillStyle = ACCENT_SOFT;
    ctx.fillRect(96, H - 100, W - 192, 8);
    ctx.fillStyle = ACCENT;
    ctx.fillRect(96, H - 100, (W - 192) * Math.max(0, Math.min(1, progress)), 8);
  }

  function pickMime() {
    var list = [
      "video/mp4;codecs=avc1.42E01E",
      "video/mp4",
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm"
    ];
    if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) return "";
    for (var i = 0; i < list.length; i += 1) {
      if (MediaRecorder.isTypeSupported(list[i])) return list[i];
    }
    return "";
  }

  function init() {
    var btn = $("sl-video");
    if (!btn) return;
    var statusEl = $("sl-status-slides") || $("sl-status");

    function say(text, kind) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (kind ? " " + kind : "");
    }

    btn.addEventListener("click", function () {
      if (btn.disabled) return;

      var deck = loadDeck();
      if (!deck) { say("مفيش شرائح — اعمل شريحة الأول.", "bad"); return; }

      var mime = pickMime();
      if (!mime) { say("المتصفح ده مش بيسجّل فيديو من الكانفس. جرّب Chrome أو Edge.", "bad"); return; }

      var canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      var ctx = canvas.getContext("2d");
      if (!ctx) { say("الكانفس مش شغال في المتصفح ده.", "bad"); return; }

      var stream = canvas.captureStream(FPS);
      var rec;
      try {
        rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4000000 });
      } catch (error) {
        say("التسجيل مش بدأ: " + (error && error.message ? error.message : "خطأ غير معروف"), "bad");
        return;
      }

      var chunks = [];
      rec.ondataavailable = function (event) {
        if (event.data && event.data.size) chunks.push(event.data);
      };
      rec.onstop = function () {
        var type = mime.indexOf("mp4") !== -1 ? "video/mp4" : "video/webm";
        var blob = new Blob(chunks, { type: type });
        var ext = type === "video/mp4" ? "mp4" : "webm";
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        var stamp = new Date().toISOString().slice(0, 10);
        a.href = url;
        a.download = "slides-" + stamp + "." + ext;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 4000);

        btn.disabled = false;
        var mb = (blob.size / (1024 * 1024)).toFixed(1);
        say("الفيديو جاهز"+ deck.slides.length +"شريحة ·"+ mb +"ميجا","ok");
      };

      btn.disabled = true;
      var total = deck.slides.length;
      var startedAt = 0;
      var index = 0;

      function frame(now) {
        if (!startedAt) startedAt = now;
        var elapsed = now - startedAt;
        index = Math.min(total - 1, Math.floor(elapsed / PER_SLIDE));
        var progress = (elapsed % PER_SLIDE) / PER_SLIDE;
        drawSlide(ctx, deck.slides[index], index, total, progress);
        say("بنسجّل… شريحة " + (index + 1) + " من " + total, "");

        if (elapsed >= total * PER_SLIDE) {
          drawSlide(ctx, deck.slides[total - 1], total - 1, total, 1);
          rec.stop();
          stream.getTracks().forEach(function (t) { t.stop(); });
          return;
        }
        requestAnimationFrame(frame);
      }

      rec.start(1000);
      requestAnimationFrame(frame);
    });
  }


  /* ==========================================================
     المسار التاني: فيديو من GitHub Actions (محتاج توكن)
     بيسجّل على السيرفر: شرائح HTML → صور → ffmpeg → MP4
     ========================================================== */

  var REPO = "yy01035336255-svg/core";
  var WORKFLOW = "video.yml";
  var TOKEN_KEY = "core.gh.videoToken";

  function api(path, token, options) {
    var opts = options || {};
    opts.headers = Object.assign({
      "Accept": "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Authorization": "Bearer " + token
    }, opts.headers || {});
    return fetch("https://api.github.com" + path, opts);
  }

  // فك ضغط ZIP في المتصفح (من غير مكتبات) — بيرجّع {name, bytes}
  async function unzipFirst(buffer) {
    var view = new DataView(buffer);
    var bytes = new Uint8Array(buffer);
    var eocd = -1;
    for (var i = bytes.length - 22; i >= Math.max(0, bytes.length - 66000); i -= 1) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error("الملف مش ZIP صالح");
    var count = view.getUint16(eocd + 10, true);
    var cdOffset = view.getUint32(eocd + 16, true);
    var p = cdOffset;
    var entries = [];
    for (var n = 0; n < count; n += 1) {
      if (view.getUint32(p, true) !== 0x02014b50) break;
      var method = view.getUint16(p + 10, true);
      var compSize = view.getUint32(p + 20, true);
      var nameLen = view.getUint16(p + 28, true);
      var extraLen = view.getUint16(p + 30, true);
      var commentLen = view.getUint16(p + 32, true);
      var localOffset = view.getUint32(p + 42, true);
      var name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
      entries.push({ name: name, method: method, compSize: compSize, localOffset: localOffset });
      p += 46 + nameLen + extraLen + commentLen;
    }
    var target = entries.filter(function (e) { return /\.(mp4|webm|mov)$/i.test(e.name); })[0] || entries[0];
    if (!target) throw new Error("مفيش ملف فيديو في الأرتيفاكت");
    var lp = target.localOffset;
    if (view.getUint32(lp, true) !== 0x04034b50) throw new Error("الـZIP تالف");
    var lNameLen = view.getUint16(lp + 26, true);
    var lExtraLen = view.getUint16(lp + 28, true);
    var start = lp + 30 + lNameLen + lExtraLen;
    var raw = bytes.subarray(start, start + target.compSize);
    if (target.method === 0) return { name: target.name, bytes: raw };
    if (typeof DecompressionStream === "undefined") throw new Error("المتصفح مش بيفك ضغط ZIP");
    var ds = new DecompressionStream("deflate-raw");
    var out = await new Response(new Blob([raw]).stream().pipeThrough(ds)).arrayBuffer();
    return { name: target.name, bytes: new Uint8Array(out) };
  }

  function saveBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 4000);
  }

  function initAction() {
    var btn = $("sl-video-action");
    if (!btn) return;
    var tokenInput = $("sl-gh-token");
    var saveBtn = $("sl-gh-save");
    var clearBtn = $("sl-gh-clear");
    var ghStatus = $("sl-gh-status");
    var statusEl = $("sl-status-slides") || $("sl-status");

    function say(text, kind) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (kind ? " " + kind : "");
    }
    function sayGh(text, kind) {
      if (!ghStatus) return;
      ghStatus.textContent = text || "";
      ghStatus.className = "status" + (kind ? " " + kind : "");
    }
    function getToken() {
      /* التوكن من اللوحة (YC.ghToken) الأول — هو المكان الرسمي بعد ما بقى
         محفوظ في صف المستخدم، وبعدها التخزين المحلي القديم كاحتياط. */
      try {
        if (window.YC && YC.ghToken && typeof YC.ghToken.get === "function") {
          var fromApp = String(YC.ghToken.get() || "").trim();
          if (fromApp) return fromApp;
        }
      } catch (error) { /* تجاهل */ }
      var t = "";
      try { t = store.get(TOKEN_KEY, "") || ""; } catch (error) { t = ""; }
      return String(t).trim();
    }

    if (tokenInput) {
      var existing = getToken();
      if (existing) { tokenInput.value = existing; sayGh("التوكن محفوظ على الجهاز","ok"); }
    }

    if (saveBtn) {
      saveBtn.addEventListener("click", function () {
        var value = tokenInput ? tokenInput.value.trim() : "";
        if (!value) { sayGh("اكتب التوكن الأول.", "bad"); return; }
        /* الحفظ بقى في مكان واحد: YC.ghToken (صف المستخدم) — والمحلي احتياط بس */
        var saved = false;
        try {
          if (window.YC && YC.ghToken && typeof YC.ghToken.set === "function") saved = !!YC.ghToken.set(value);
        } catch (error) { saved = false; }
        if (!saved) {
          try { store.set(TOKEN_KEY, value); } catch (error) { sayGh("مش قادر أحفظ التوكن.", "bad"); return; }
        }
        sayGh(saved ? "اتحفظ في حسابك" : "اتحفظ على الجهاز بس", "ok");
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        try { store.remove(TOKEN_KEY); } catch (error) {}
        try { if (window.YC && YC.ghToken && typeof YC.ghToken.clear === "function") YC.ghToken.clear(); } catch (error) {}
        if (tokenInput) tokenInput.value = "";
        sayGh("اتمسح","ok");
      });
    }

    btn.addEventListener("click", async function () {
      if (btn.disabled) return;
      var token = getToken() || (tokenInput ? tokenInput.value.trim() : "");
      if (!token) {
        say("محتاج توكن GitHub الأول — افتح «توكن GitHub» تحت الزرار والصقه.", "bad");
        var box = $("sl-gh-box");
        if (box) box.open = true;
        if (tokenInput) tokenInput.focus();
        return;
      }

      var deck = loadDeck();
      if (!deck) { say("مفيش شرائح — اعمل شريحة الأول.", "bad"); return; }

      var slides = deck.slides.map(function (s) {
        return { title: s.title || "", sub: s.body || "" };
      });
      var title = (deck.slides[0] && deck.slides[0].title) || "video";
      var startedAt = Date.now();

      btn.disabled = true;
      try {
        say("ببعت الطلب لـGitHub…", "");
        var res = await api("/repos/" + REPO + "/actions/workflows/" + WORKFLOW + "/dispatches", token, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ref: "main", inputs: { title: String(title).slice(0, 60), slides: JSON.stringify(slides) } })
        });
        if (res.status === 401) throw new Error("التوكن مرفوض (401) — اتأكد إنه صح ومش منتهي.");
        if (res.status === 403) throw new Error("التوكن مش معاه صلاحية Actions (403).");
        if (res.status === 404) throw new Error("مش لاقي الـworkflow (404) — اتأكد من صلاحية Actions على المستودع.");
        if (res.status !== 204 && !res.ok) throw new Error("GitHub رفض الطلب (" + res.status + ").");

        say("اتشغّل بنستنى GitHub يخلص…","ok");

        // نلاقي التشغيلة الجديدة
        var run = null;
        for (var i = 0; i < 20 && !run; i += 1) {
          await new Promise(function (r) { setTimeout(r, 3000); });
          var listRes = await api("/repos/" + REPO + "/actions/workflows/" + WORKFLOW + "/runs?event=workflow_dispatch&per_page=5", token);
          if (!listRes.ok) throw new Error("مش قادر أقرا التشغيلات (" + listRes.status + ").");
          var data = await listRes.json();
          var runs = (data && data.workflow_runs) || [];
          run = runs.filter(function (r) {
            return new Date(r.created_at).getTime() >= startedAt - 60000;
          })[0] || null;
        }
        if (!run) throw new Error("التشغيل مظهرش — افتح تبويب Actions على GitHub وشوف.");

        var waited = 0;
        while (run.status !== "completed" && waited < 600) {
          await new Promise(function (r) { setTimeout(r, 6000); });
          waited += 6;
          var one = await api("/repos/" + REPO + "/actions/runs/" + run.id, token);
          if (one.ok) run = await one.json();
          say("GitHub بيبني… (" + waited + " ثانية)", "");
        }
        if (run.status !== "completed") throw new Error("التشغيل خد أكتر من ١٠ دقايق — شوفه على GitHub.");
        if (run.conclusion !== "success") throw new Error("التشغيل فشل (" + run.conclusion + ") — التفاصيل في Actions.");

        say("خلص البناء بننزّل الفيديو…","ok");
        var artRes = await api("/repos/" + REPO + "/actions/runs/" + run.id + "/artifacts", token);
        if (!artRes.ok) throw new Error("مش قادر أجيب الأرتيفاكت (" + artRes.status + ").");
        var artData = await artRes.json();
        var art = (artData.artifacts || []).filter(function (a) { return a.name === "video"; })[0] || (artData.artifacts || [])[0];
        if (!art) throw new Error("مفيش أرتيفاكت في التشغيل.");

        var zipRes = await api("/repos/" + REPO + "/actions/artifacts/" + art.id + "/zip", token);
        if (!zipRes.ok) throw new Error("تنزيل الأرتيفاكت فشل (" + zipRes.status + ").");
        var buf = await zipRes.arrayBuffer();
        var file = await unzipFirst(buf);
        var type = /\.mp4$/i.test(file.name) ? "video/mp4" : "video/webm";
        saveBlob(new Blob([file.bytes], { type: type }), file.name || ("video-" + run.id + ".mp4"));
        var mb = (file.bytes.length / (1024 * 1024)).toFixed(1);
        say("الفيديو نزل"+ deck.slides.length +"شريحة ·"+ mb +"ميجا","ok");
      } catch (error) {
        say((error && error.message) || "حصل خطأ غير معروف.", "bad");
      } finally {
        btn.disabled = false;
      }
    });
  }

  // للاختبار والاستخدام من بره
  window.CoreVideo = {
    unzipFirst: unzipFirst,
    drawSlide: drawSlide,
    pickMime: pickMime
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { init(); initAction(); });
  } else {
    init();
    initAction();
  }
})();
