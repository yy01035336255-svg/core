/* ============================================================
   مختبر الصور — كل المعالجة على الجهاز
   canvas + toBlob + ZIP مكتوب هنا. مفيش سيرفر، مفيش مكتبات خارجية.
   ============================================================ */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var items = [];
  var seq = 0;

  /* ---------------- أدوات صغيرة ---------------- */
  function fmtSize(b) {
    if (!b && b !== 0) return "—";
    if (b < 1024) return b + " بايت";
    if (b < 1024 * 1024) return (b / 1024).toFixed(0) + " كيلو";
    return (b / 1048576).toFixed(2) + " ميجا";
  }
  function ext(type) { return type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg"; }
  function baseName(n) { return (n || "image").replace(/\.[^.]+$/, "").replace(/[^\w\u0600-\u06FF\- ]+/g, "_").slice(0, 40) || "image"; }

  var toastT = null;
  function toast(msg) {
    var t = $("toast"); t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, 2400);
  }

  /* ---------------- قراءة الإعدادات ---------------- */
  var PRESETS = {
    keep:    { maxW: 4000, kb: 0,   aspect: 0, q: null },
    attach:  { maxW: 1600, kb: 400, aspect: 0, q: 0.82 },
    job:     { maxW: 1200, kb: 150, aspect: 0, q: 0.8 },
    id:      { maxW: 600,  kb: 300, aspect: 3 / 4, q: 0.85 },
    avatar:  { maxW: 600,  kb: 300, aspect: 1, q: 0.85 },
    social:  { maxW: 1080, kb: 500, aspect: 1, q: 0.85 },
    web:     { maxW: 1600, kb: 0,   aspect: 0, q: 0.85 }
  };

  function cfg() {
    var p = PRESETS[$("preset").value] || PRESETS.attach;
    return {
      maxW: parseInt($("maxW").value, 10) || p.maxW,
      kb: parseInt($("targetKB").value, 10) || 0,
      aspect: p.aspect,
      quality: parseFloat($("quality").value) || 0.82,
      type: $("format").value,
      gray: $("gray").checked,
      rotate: $("rotate").checked,
      wm: ($("wmText").value || "").trim(),
      wmPos: $("wmPos").value,
      strip: $("strip").checked
    };
  }

  function applyPreset() {
    var p = PRESETS[$("preset").value];
    if (!p) return;
    $("maxW").value = p.maxW;
    $("targetKB").value = p.kb || "";
    if (p.q) $("quality").value = String(p.q);
  }

  /* ---------------- إضافة الصور ---------------- */
  function addFiles(fileList) {
    var arr = Array.prototype.slice.call(fileList || []).filter(function (f) {
      return f.type && f.type.indexOf("image/") === 0;
    });
    if (!arr.length) { toast("مفيش صور في الاختيار ده"); return; }
    arr.forEach(function (f) {
      var it = {
        id: "i" + (++seq), file: f, name: f.name, size: f.size,
        bitmap: null, out: null, url: null, busy: false, error: ""
      };
      items.push(it);
      renderItem(it);
      loadBitmap(it);
    });
    updateHint();
  }

  function loadBitmap(it) {
    var done = function (bmp) {
      it.bitmap = bmp;
      it.w = bmp.width; it.h = bmp.height;
      var node = document.getElementById("it-" + it.id);
      if (node) fillMeta(it, node);
    };
    if (window.createImageBitmap) {
      createImageBitmap(it.file, { imageOrientation: "from-image" })
        .then(done)
        .catch(function () { fallbackImg(it, done); });
    } else fallbackImg(it, done);
  }

  function fallbackImg(it, done) {
    var url = URL.createObjectURL(it.file);
    var img = new Image();
    img.onload = function () { done(img); };
    img.onerror = function () { it.error = "الصيغة مش مدعومة في المتصفح ده"; renderItem(it); };
    img.src = url;
  }

  /* ---------------- رسم العناصر ---------------- */
  function renderItem(it) {
    var old = document.getElementById("it-" + it.id);
    var node = document.createElement("div");
    node.className = "item" + (it.busy ? " busy" : "");
    node.id = "it-" + it.id;

    var thumb = document.createElement("div");
    thumb.className = "thumb";
    var timg = document.createElement("img");
    timg.alt = "";
    timg.src = it.url || URL.createObjectURL(it.file);
    thumb.appendChild(timg);

    var body = document.createElement("div");
    body.className = "body";
    body.innerHTML =
      '<div class="name"></div><div class="meta"></div><div class="res"></div>' +
      '<div class="bar"><i></i></div><div class="row-acts"></div>';

    node.appendChild(thumb);
    node.appendChild(body);
    if (old) old.parentNode.replaceChild(node, old);
    else $("list").appendChild(node);

    fillMeta(it, node);

    var acts = body.querySelector(".row-acts");
    if (it.out) {
      var dl = document.createElement("button");
      dl.className = "btn btn-sm btn-primary";
      dl.textContent = "تنزيل";
      dl.addEventListener("click", function () { downloadItem(it); });
      acts.appendChild(dl);

      var prev = document.createElement("button");
      prev.className = "btn btn-sm";
      prev.textContent = "معاينة";
      prev.addEventListener("click", function () { window.open(it.out.url, "_blank"); });
      acts.appendChild(prev);
    }
    var del = document.createElement("button");
    del.className = "btn btn-sm btn-danger";
    del.textContent = "حذف";
    del.addEventListener("click", function () {
      items = items.filter(function (x) { return x.id !== it.id; });
      var n = document.getElementById("it-" + it.id);
      if (n) n.remove();
      updateHint(); updateSum();
    });
    acts.appendChild(del);
  }

  function fillMeta(it, node) {
    var name = node.querySelector(".name");
    var meta = node.querySelector(".meta");
    var res = node.querySelector(".res");
    name.textContent = it.name;
    name.title = it.name;
    meta.textContent = (it.w ? it.w + "×" + it.h + " · " : "") + fmtSize(it.size);
    if (it.error) { res.textContent = it.error; res.className = "res bad"; return; }
    if (it.out) {
      var saved = it.size - it.out.blob.size;
      var pct = it.size ? Math.round(saved / it.size * 100) : 0;
      res.className = "res";
      res.innerHTML = "";
      res.appendChild(document.createTextNode(fmtSize(it.size) + " ← "));
      var to = document.createElement("span");
      to.className = saved >= 0 ? "to" : "bad";
      to.textContent = fmtSize(it.out.blob.size) + " (" + (saved >= 0 ? "-" : "+") + Math.abs(pct) + "%)";
      res.appendChild(to);
      res.appendChild(document.createTextNode(" · " + it.out.w + "×" + it.out.h));
    } else {
      res.textContent = it.busy ? "بيشتغل…" : "جاهزة للمعالجة";
      res.className = "res";
    }
  }

  function setProgress(it, pct) {
    var node = document.getElementById("it-" + it.id);
    if (!node) return;
    var bar = node.querySelector(".bar i");
    if (bar) bar.style.width = Math.max(4, Math.min(100, pct)) + "%";
  }

  /* ---------------- المعالجة ---------------- */
  function centerCrop(w, h, aspect) {
    if (!aspect) return { x: 0, y: 0, w: w, h: h };
    var cur = w / h;
    if (cur > aspect) { var nw = Math.round(h * aspect); return { x: Math.round((w - nw) / 2), y: 0, w: nw, h: h }; }
    var nh = Math.round(w / aspect); return { x: 0, y: Math.round((h - nh) / 2), w: w, h: nh };
  }

  function drawTo(it, c, maxW) {
    var src = it.bitmap;
    var crop = centerCrop(src.width, src.height, c.aspect);
    var scale = Math.min(1, maxW / crop.w);
    var w = Math.max(1, Math.round(crop.w * scale));
    var h = Math.max(1, Math.round(crop.h * scale));
    var rot = c.rotate ? 90 : 0;

    var canvas = document.createElement("canvas");
    canvas.width = rot ? h : w;
    canvas.height = rot ? w : h;
    var ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (c.gray) ctx.filter = "grayscale(1)";
    ctx.save();
    if (rot) { ctx.translate(canvas.width, 0); ctx.rotate(Math.PI / 2); }
    ctx.drawImage(src, crop.x, crop.y, crop.w, crop.h, 0, 0, w, h);
    ctx.restore();
    ctx.filter = "none";

    if (c.wm) {
      var size = Math.max(12, Math.round(Math.min(canvas.width, canvas.height) * 0.045));
      ctx.font = "700 " + size + "px 'Noto Kufi Arabic',Tahoma,sans-serif";
      ctx.textBaseline = "middle";
      var pad = Math.round(size * 0.6);
      var tw = ctx.measureText(c.wm).width;
      var x = pad, y = canvas.height - pad - size / 2;
      if (c.wmPos === "br") { x = canvas.width - tw - pad; y = canvas.height - pad - size / 2; }
      else if (c.wmPos === "tr") { x = canvas.width - tw - pad; y = pad + size / 2; }
      else if (c.wmPos === "center") { x = (canvas.width - tw) / 2; y = canvas.height / 2; }
      ctx.fillStyle = "rgba(0,0,0,.55)";
      ctx.fillText(c.wm, x, y);
      ctx.strokeStyle = "rgba(255,255,255,.55)";
      ctx.lineWidth = Math.max(1, size / 14);
      ctx.strokeText(c.wm, x, y);
    }
    return canvas;
  }

  function encode(canvas, type, q) {
    return new Promise(function (res) {
      if (canvas.toBlob) canvas.toBlob(function (b) { res(b); }, type, q);
      else {
        var d = canvas.toDataURL(type, q), bin = atob(d.split(",")[1]), u8 = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        res(new Blob([u8], { type: type }));
      }
    });
  }

  function shrink(canvas, f) {
    var c2 = document.createElement("canvas");
    c2.width = Math.max(1, Math.round(canvas.width * f));
    c2.height = Math.max(1, Math.round(canvas.height * f));
    var x = c2.getContext("2d");
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";
    x.drawImage(canvas, 0, 0, c2.width, c2.height);
    return c2;
  }

  async function processOne(it, c) {
    if (!it.bitmap) return;
    it.busy = true; it.error = "";
    renderItem(it); setProgress(it, 20);

    var canvas = drawTo(it, c, c.maxW);
    var type = c.type;
    var q = c.quality;
    var blob = await encode(canvas, type, q);
    setProgress(it, 55);

    if (c.kb && type !== "image/png") {
      var guard = 0;
      while (blob && blob.size > c.kb * 1024 && guard < 10) {
        if (q > 0.42) { q = Math.max(0.4, q - 0.1); }
        else { canvas = shrink(canvas, 0.85); q = 0.75; }
        blob = await encode(canvas, type, q);
        guard++;
        setProgress(it, 55 + guard * 4);
      }
    }
    if (!blob) { it.busy = false; it.error = "المتصفح رفض يحوّل الصورة"; renderItem(it); return; }

    if (it.out && it.out.url) URL.revokeObjectURL(it.out.url);
    it.out = { blob: blob, url: URL.createObjectURL(blob), w: canvas.width, h: canvas.height, type: type };
    it.busy = false;
    renderItem(it);
    setProgress(it, 100);
  }

  async function runAll() {
    var ready = items.filter(function (x) { return x.bitmap; });
    if (!ready.length) { toast("ضيف صور الأول"); return; }
    var c = cfg();
    $("btnRun").disabled = true;
    $("runHint").textContent = "بيشتغل على " + ready.length + " صورة…";
    for (var i = 0; i < ready.length; i++) {
      await processOne(ready[i], c);
      $("runHint").textContent = "خلص " + (i + 1) + " من " + ready.length;
    }
    $("btnRun").disabled = false;
    $("btnZip").disabled = false;
    updateSum();
    updateHint();
    toast("تم معالجة " + ready.length + " صورة");
  }

  /* ---------------- تنزيل ---------------- */
  function outName(it) {
    return baseName(it.name) + "-min." + ext(it.out.type);
  }
  function downloadItem(it) {
    if (!it.out) return;
    var a = document.createElement("a");
    a.href = it.out.url; a.download = outName(it);
    document.body.appendChild(a); a.click(); a.remove();
  }

  async function downloadZip() {
    var done = items.filter(function (x) { return x.out; });
    if (!done.length) { toast("عالج الصور الأول"); return; }
    $("btnZip").disabled = true;
    $("runHint").textContent = "بيبني ملف ZIP…";
    var entries = [];
    for (var i = 0; i < done.length; i++) {
      var buf = await done[i].out.blob.arrayBuffer();
      entries.push({ name: outName(done[i]), data: new Uint8Array(buf) });
    }
    var zip = makeZip(entries);
    var blob = new Blob([zip], { type: "application/zip" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = "images-" + new Date().toISOString().slice(0, 10) + ".zip";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 8000);
    $("btnZip").disabled = false;
    updateHint();
    toast("نزل ZIP فيه " + entries.length + " صورة (" + fmtSize(blob.size) + ")");
  }

  /* ---------------- ZIP (store) ---------------- */
  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(u8) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function makeZip(entries) {
    var enc = new TextEncoder();
    var parts = [], central = [], offset = 0;
    entries.forEach(function (e) {
      var nameB = enc.encode(e.name);
      var crc = crc32(e.data);
      var lh = new Uint8Array(30 + nameB.length);
      var dv = new DataView(lh.buffer);
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(4, 20, true);
      dv.setUint16(6, 0x0800, true);
      dv.setUint16(8, 0, true);
      dv.setUint32(14, crc, true);
      dv.setUint32(18, e.data.length, true);
      dv.setUint32(22, e.data.length, true);
      dv.setUint16(26, nameB.length, true);
      lh.set(nameB, 30);

      var ch = new Uint8Array(46 + nameB.length);
      var cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, e.data.length, true);
      cv.setUint32(24, e.data.length, true);
      cv.setUint16(28, nameB.length, true);
      cv.setUint32(42, offset, true);
      ch.set(nameB, 46);

      parts.push(lh, e.data);
      central.push(ch);
      offset += lh.length + e.data.length;
    });
    var cdSize = central.reduce(function (a, c) { return a + c.length; }, 0);
    var eocd = new Uint8Array(22);
    var ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);

    var all = parts.concat(central, [eocd]);
    var total = all.reduce(function (a, p) { return a + p.length; }, 0);
    var out = new Uint8Array(total), pos = 0;
    all.forEach(function (p) { out.set(p, pos); pos += p.length; });
    return out;
  }

  /* ---------------- ملخص ---------------- */
  function updateSum() {
    var done = items.filter(function (x) { return x.out; });
    if (!done.length) { $("sumCard").hidden = true; return; }
    $("sumCard").hidden = false;
    var before = done.reduce(function (a, x) { return a + x.size; }, 0);
    var after = done.reduce(function (a, x) { return a + x.out.blob.size; }, 0);
    $("sumBefore").textContent = fmtSize(before);
    $("sumAfter").textContent = fmtSize(after);
    $("sumSave").textContent = before ? Math.round((before - after) / before * 100) + "%" : "—";
    $("sumNote").textContent = done.length + " صورة اتعالجت. الصور كلها اتشالت منها بيانات الكاميرا والموقع.";
  }

  function updateHint() {
    var n = items.length;
    var done = items.filter(function (x) { return x.out; }).length;
    $("runHint").textContent = !n ? "مفيش صور لسه — ابدأ من المربع فوق."
      : done ? done + " من " + n + " صورة جاهزة للنزول."
      : n + " صورة مستنية المعالجة.";
    $("btnZip").disabled = !done;
  }

  /* ---------------- ربط ---------------- */
  function bind() {
    $("btnPick").addEventListener("click", function () { $("fileInput").click(); });
    $("btnCam").addEventListener("click", function () { $("camInput").click(); });
    $("fileInput").addEventListener("change", function (e) { addFiles(e.target.files); e.target.value = ""; });
    $("camInput").addEventListener("change", function (e) { addFiles(e.target.files); e.target.value = ""; });

    var drop = $("drop");
    ["dragenter", "dragover"].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("over"); });
    });
    ["dragleave", "drop"].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove("over"); });
    });
    drop.addEventListener("drop", function (e) {
      if (e.dataTransfer && e.dataTransfer.files) addFiles(e.dataTransfer.files);
    });

    $("preset").addEventListener("change", applyPreset);
    $("btnRun").addEventListener("click", runAll);
    $("btnZip").addEventListener("click", downloadZip);
    $("btnClearAll").addEventListener("click", function () {
      if (!items.length) return;
      if (!confirm("تمسح كل الصور من القائمة؟ الملفات اللي نزلتها تفضل على جهازك.")) return;
      items = []; $("list").innerHTML = ""; updateHint(); updateSum();
    });
    $("btnReset").addEventListener("click", function () {
      $("preset").value = "attach"; applyPreset();
      $("format").value = "image/jpeg"; $("gray").checked = false; $("rotate").checked = false;
      $("strip").checked = true; $("wmText").value = "";
      toast("رجعنا للإعداد الافتراضي");
    });
    $("btnHelp").addEventListener("click", function () { $("modal").hidden = false; });
    $("btnCloseModal").addEventListener("click", function () { $("modal").hidden = true; });
    $("modal").addEventListener("click", function (e) { if (e.target === $("modal")) $("modal").hidden = true; });
  }

  document.addEventListener("DOMContentLoaded", function () {
    bind();
    applyPreset();
    updateHint();
  });
})();
