/* ============================================================
   محرّك الفيديو — مستر يوسف
   ------------------------------------------------------------
   كل حاجة هنا على جهازك: الكانفس بيرسم، والمتصفح بيسجّل،
   والصوت بيتولّد بالـWebAudio. مفيش سيرفر ومفيش مفتاح.
   الملف ده مشترك بين الطرق الستة: التسجيل، النص العربي،
   الموسيقى، وحركة الصور (Ken Burns).
   ============================================================ */
(function (root) {
  "use strict";

  var W = 1080;
  var H = 1920;
  var FPS = 30;
  var FONT = '"Noto Kufi Arabic","Noto Naskh Arabic","Segoe UI",Tahoma,sans-serif';

  /* ألوان الهوية: أبيض دافي وأسود وأصفر — مفيش أخضر */
  var THEMES = [
    { bg: "#111111", ink: "#fff", soft: "#111", accent: "#111" },
    { bg: "#fff", ink: "#111111", soft: "#111", accent: "#111111" },
    { bg: "#14213d", ink: "#ffffff", soft: "#fff", accent: "#fff" },
    { bg: "#2b2d42", ink: "#edf2f4", soft: "#ef233c", accent: "#8d99ae" },
    { bg: "#f4f1de", ink: "#3d405b", soft: "#e07a5f", accent: "#3d405b" }
  ];

  function pick(seed) {
    var n = Math.abs(Math.floor(Number(seed) || 0));
    return THEMES[n % THEMES.length];
  }

  function mkCanvas() {
    var canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    return canvas;
  }

  /* ---------- نص عربي على الكانفس ---------- */
  function setFont(ctx, size, weight) {
    ctx.font = (weight || 700) + " " + size + "px " + FONT;
    ctx.direction = "rtl";
  }

  function wrap(ctx, text, maxWidth) {
    var words = String(text == null ? "" : text).split(/\s+/).filter(Boolean);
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

  function fit(ctx, text, maxWidth, maxLines, startSize, weight) {
    var size = startSize;
    for (; size > 30; size -= 2) {
      setFont(ctx, size, weight);
      var lines = wrap(ctx, text, maxWidth);
      if (lines.length <= maxLines) return { lines: lines, size: size };
    }
    setFont(ctx, 30, weight);
    return { lines: wrap(ctx, text, maxWidth).slice(0, maxLines), size: 30 };
  }

  function textBlock(ctx, text, opts) {
    var o = opts || {};
    var box = fit(ctx, text, o.maxWidth || W - 160, o.maxLines || 4, o.size || 92, o.weight || 700);
    var lineHeight = box.size * 1.32;
    var total = box.lines.length * lineHeight;
    var y = (o.y == null ? H / 2 : o.y) - total / 2 + lineHeight / 2;
    ctx.textAlign = o.align || "center";
    ctx.fillStyle = o.color || "#111111";
    var x = o.align === "right" ? W - 80 : o.align === "left" ? 80 : W / 2;
    for (var i = 0; i < box.lines.length; i += 1) {
      ctx.fillText(box.lines[i], x, y + i * lineHeight);
    }
    return { lines: box.lines, size: box.size, height: total, bottom: y + total / 2 };
  }

  function roundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function easeOut(t) {
    var x = Math.max(0, Math.min(1, t));
    return 1 - Math.pow(1 - x, 3);
  }

  /* ---------- التسجيل ---------- */
  var MP4_MIMES = ["video/mp4;codecs=avc1", "video/mp4"];
  var WEBM_MIMES = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm"
  ];

  function supported(mime) {
    try {
      return !!(root.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(mime));
    } catch (error) { return false; }
  }

  /* preferMp4: بيدوّر على H.264 الأول (MP4)، وبعدها WebM */
  function pickMime(preferMp4) {
    if (typeof MediaRecorder === "undefined") return "";
    var list = (preferMp4 ? MP4_MIMES : []).concat(WEBM_MIMES);
    for (var i = 0; i < list.length; i += 1) {
      if (supported(list[i])) return list[i];
    }
    return "";
  }

  /* canvas + صوت (اختياري) → Blob فيديو.
     opts: {seconds, audio: MediaStream, draw(t, total), onTick(t, total)} */
  function record(canvas, opts) {
    var o = opts || {};
    var seconds = o.seconds || 6;
    var draw = o.draw || function () {};
    var stream = canvas.captureStream(FPS);
    if (o.audio) {
      o.audio.getAudioTracks().forEach(function (track) { stream.addTrack(track); });
    }
    var prefer = !!o.mp4;
    var list = (prefer ? MP4_MIMES : []).concat(WEBM_MIMES).filter(supported);
    var mime = "";
    var rec = null;
    for (var i = 0; i < list.length && !rec; i += 1) {
      try {
        rec = new MediaRecorder(stream, { mimeType: list[i], videoBitsPerSecond: 3500000, audioBitsPerSecond: 128000 });
        mime = list[i];
      } catch (error) { rec = null; }
    }
    if (!rec) {
      rec = new MediaRecorder(stream);
      mime = rec.mimeType || "";
    }
    var chunks = [];
    rec.ondataavailable = function (event) {
      if (event.data && event.data.size) chunks.push(event.data);
    };
    var stopped = new Promise(function (resolve) { rec.onstop = resolve; });
    var cancelled = false;
    var started = performance.now();
    rec.start(mime.indexOf("mp4") >= 0 ? undefined : 250);

    var loop = new Promise(function (resolve) {
      function frame() {
        var t = (performance.now() - started) / 1000;
        if (t > seconds) t = seconds;
        try { draw(t, seconds); } catch (error) { /* مايوقعش التسجيل */ }
        if (o.onTick) { try { o.onTick(t, seconds); } catch (error) {} }
        if (!cancelled && t < seconds) requestAnimationFrame(frame);
        else resolve();
      }
      requestAnimationFrame(frame);
    });

    return {
      promise: loop.then(function () {
        try { rec.stop(); } catch (error) {}
        return stopped;
      }).then(function () {
        stream.getTracks().forEach(function (track) { track.stop(); });
        if (o.audio) o.audio.getTracks().forEach(function (track) { track.stop(); });
        return new Blob(chunks, { type: (mime || "video/webm").split(";")[0] });
      }),
      stop: function () { cancelled = true; },
      mime: mime,
      elapsed: function () { return (performance.now() - started) / 1000; }
    };
  }

  /* ---------- موسيقى خلفية (بتتولّد، مش ملف) ---------- */
  function musicStream(seconds, seed) {
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    var ac = new AC();
    if (ac.state === "suspended") { try { ac.resume(); } catch (error) {} }
    var dest = ac.createMediaStreamDestination();
    var master = ac.createGain();
    master.gain.value = 0.22;
    master.connect(dest);
    var scales = [[0, 3, 5, 7, 10], [0, 2, 4, 7, 9], [0, 4, 7, 11, 14]];
    var bases = [196, 220, 247];
    var n = Math.abs(Math.floor(Number(seed) || 0));
    var scale = scales[n % scales.length];
    var base = bases[n % bases.length];
    var step = 0.4;
    var t0 = ac.currentTime + 0.08;
    var i = 0;
    for (; t0 + i * step < ac.currentTime + seconds; i += 1) {
      var note = scale[i % scale.length] + (Math.floor(i / scale.length) % 2 ? 5 : 0);
      var freq = base * Math.pow(2, note / 12);
      var osc = ac.createOscillator();
      osc.type = i % 4 === 0 ? "triangle" : "sine";
      osc.frequency.value = freq;
      var gain = ac.createGain();
      var at = t0 + i * step;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.55, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + step * 0.92);
      osc.connect(gain);
      gain.connect(master);
      osc.start(at);
      osc.stop(at + step);
    }
    return {
      stream: dest.stream,
      close: function () { try { ac.close(); } catch (error) {} }
    };
  }

  /* ---------- صور ---------- */
  function loadBitmap(file) {
    if (window.createImageBitmap && file instanceof Blob) {
      return createImageBitmap(file).catch(function () { return loadImageEl(file); });
    }
    return loadImageEl(file);
  }

  function loadImageEl(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error("الصورة مش مقروءة")); };
      img.src = url;
    });
  }

  /* صورة بتغطي الكادر + حركة تقريب/تبعيد */
  function coverDraw(ctx, img, t, dur, mode) {
    var iw = img.width || img.naturalWidth;
    var ih = img.height || img.naturalHeight;
    if (!iw || !ih) return;
    var p = Math.max(0, Math.min(1, t / (dur || 1)));
    var zoom = mode === "out" ? 1.18 - 0.14 * p : 1.04 + 0.14 * p;
    var scale = Math.max(W / iw, H / ih) * zoom;
    var dw = iw * scale;
    var dh = ih * scale;
    var driftX = mode === "out" ? 30 * p : -30 * p;
    var driftY = mode === "out" ? -24 * (1 - p) : 24 * p;
    ctx.drawImage(img, (W - dw) / 2 + driftX, (H - dh) / 2 + driftY, dw, dh);
  }

  function stamp() {
    var d = new Date();
    function two(v) { return (v < 10 ? "0" : "") + v; }
    return d.getFullYear() + two(d.getMonth() + 1) + two(d.getDate()) + "-" + two(d.getHours()) + two(d.getMinutes()) + two(d.getSeconds());
  }

  root.VideoEngine = {
    W: W, H: H, FPS: FPS, FONT: FONT, THEMES: THEMES,
    pick: pick, mkCanvas: mkCanvas, setFont: setFont, wrap: wrap, fit: fit,
    textBlock: textBlock, roundRect: roundRect, easeOut: easeOut,
    record: record, pickMime: pickMime, musicStream: musicStream,
    loadBitmap: loadBitmap, coverDraw: coverDraw, stamp: stamp
  };
})(window);
