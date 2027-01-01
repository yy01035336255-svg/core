/* ============================================================
   صورة إلى كود — منطق الصفحة
   ------------------------------------------------------------
   • الصورة بتتصغّر على الجهاز الأول (أقصى 1500 بكسل) عشان الرفع يبقى سريع
     والطلب يبقى صغير.
   • النداء بيروح للـworker بهيدر الجلسة — المفتاح عمره ما بيوصل للمتصفح.
   • العدّاد اليومي بييجي من السيرفر (GET) قبل أي تحويل، وبيتحدّث بعد كل تحويل.
   ============================================================ */
(function () {
  "use strict";

  var WORKER = "https://core.yy01035336255.workers.dev";
  var MAX_SIDE = 1500;
  var MAX_BYTES = 4 * 1024 * 1024;

  function $(id) { return document.getElementById(id); }

  var state = { file: null, dataUrl: "", name: "design", code: "", limit: null, busy: false };

  function setBanner(text, tone) {
    var el = $("banner");
    if (!el) return;
    if (!text) { el.hidden = true; el.textContent = ""; return; }
    el.hidden = false;
    el.className = "banner" + (tone === "warn" ? " warn" : "");
    el.textContent = text;
  }

  function setStatus(el, text, tone) {
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  function token() {
    try {
      var s = (window.CoreAuth && window.CoreAuth.session && window.CoreAuth.session()) || null;
      if (!s) s = JSON.parse(localStorage.getItem("core.auth.session") || "null");
      return (s && s.token) ? String(s.token) : "";
    } catch (e) { return ""; }
  }

  function api(path, options) {
    var opts = options || {};
    var headers = { "Content-Type": "application/json" };
    var t = token();
    if (t) headers.Authorization = "Bearer " + t;
    return fetch(WORKER + path, {
      method: opts.method || "GET",
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { status: res.status, ok: res.ok, data: data || {} };
      });
    });
  }

  /* ---------- العدّاد ---------- */
  function renderLimit(info) {
    if (!info) return;
    var box = $("limit"), num = $("limit-num"), txt = $("limit-txt");
    if (!box || !num || !txt) return;
    box.hidden = false;
    var left = Number(info.remaining || 0);
    num.textContent = String(left);
    num.className = "limit-num" + (left <= 0 ? " empty" : "");
    if (left <= 0) {
      txt.innerHTML = "خلص حدك النهاردة. <b>بيتجدد</b> الساعة 12 بالليل UTC.";
    } else {
      txt.innerHTML = "باقي لك <b>" + left + "</b> من " + Number(info.limit || 20) + " صورة النهاردة — مجاني.";
    }
    state.limit = info;
  }

  function loadLimit() {
    return api("/api/vision").then(function (r) {
      if (r.status === 401) { showLogin(); return null; }
      if (!r.ok) return null;
      renderLimit(r.data);
      return r.data;
    }).catch(function () { return null; });
  }

  function showLogin() {
    var card = $("login-card");
    if (card) card.hidden = false;
    var work = $("work-card");
    if (work) work.hidden = true;
  }

  /* ---------- الصورة ---------- */
  function readFile(file) {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/i.test(String(file.type || ""))) {
      setBanner("الملف ده مش صورة PNG أو JPG أو WEBP.", "warn");
      return;
    }
    setBanner("");
    var reader = new FileReader();
    reader.onload = function () {
      var src = String(reader.result || "");
      shrink(src, file.name).then(function (out) {
        state.dataUrl = out;
        state.file = file;
        state.name = String(file.name || "design").replace(/\.[^.]+$/, "") || "design";
        var thumb = $("thumb");
        if (thumb) { thumb.src = out; thumb.hidden = false; }
        var empty = $("drop-empty");
        if (empty) empty.hidden = true;
        var clear = $("clear");
        if (clear) clear.hidden = false;
        var run = $("run");
        if (run) run.disabled = false;
        setStatus($("status"), "الصورة جاهزة — دوس «حوّل لكود».", "");
      }).catch(function () {
        setBanner("مش قادر أقرا الصورة دي — جرّب صورة تانية.", "warn");
      });
    };
    reader.onerror = function () { setBanner("مش قادر أقرا الملف ده.", "warn"); };
    reader.readAsDataURL(file);
  }

  /* تصغير على الجهاز: أقصى ضلع 1500، وبعدها نقلّل الجودة لو لسه كبيرة */
  function shrink(dataUrl, name) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        try {
          var w = img.naturalWidth || img.width;
          var h = img.naturalHeight || img.height;
          var scale = Math.min(1, MAX_SIDE / Math.max(w, h));
          var cw = Math.max(1, Math.round(w * scale));
          var ch = Math.max(1, Math.round(h * scale));
          var canvas = document.createElement("canvas");
          canvas.width = cw;
          canvas.height = ch;
          var ctx = canvas.getContext("2d");
          if (!ctx) { resolve(dataUrl); return; }
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, cw, ch);
          ctx.drawImage(img, 0, 0, cw, ch);
          var qualities = [0.86, 0.72, 0.58];
          var out = "";
          for (var i = 0; i < qualities.length; i++) {
            out = canvas.toDataURL("image/jpeg", qualities[i]);
            if (bytesOf(out) <= MAX_BYTES) break;
          }
          resolve(out);
        } catch (error) { reject(error); }
      };
      img.onerror = function () { reject(new Error("image")); };
      img.src = dataUrl;
    });
  }

  function bytesOf(dataUrl) {
    var b64 = String(dataUrl).split(",")[1] || "";
    var clean = b64.replace(/=+$/, "");
    return Math.floor((clean.length * 3) / 4);
  }

  function clearImage() {
    state.file = null;
    state.dataUrl = "";
    var thumb = $("thumb");
    if (thumb) { thumb.hidden = true; thumb.removeAttribute("src"); }
    var empty = $("drop-empty");
    if (empty) empty.hidden = false;
    var clear = $("clear");
    if (clear) clear.hidden = true;
    var run = $("run");
    if (run) run.disabled = true;
    var file = $("file");
    if (file) file.value = "";
    var cam = $("cam");
    if (cam) cam.value = "";
    setStatus($("status"), "", "");
  }

  /* ---------- التحويل ---------- */
  function convert() {
    if (state.busy) return;
    if (!state.dataUrl) { setBanner("ارفع صورة الأول.", "warn"); return; }
    if (state.limit && Number(state.limit.remaining) <= 0) {
      setBanner("خلص حدك النهاردة (" + Number(state.limit.limit || 20) + " صورة). بيتجدد الساعة 12 بالليل UTC.", "warn");
      return;
    }
    state.busy = true;
    setBanner("");
    var run = $("run");
    if (run) { run.disabled = true; run.textContent = "بيحوّل…"; }
    setStatus($("status"), "بيقرا التصميم ويكتب الكود… (ممكن ياخد نص دقيقة)", "");

    api("/api/vision", {
      method: "POST",
      body: { image: state.dataUrl, hint: ($("hint") || {}).value || "" }
    }).then(function (r) {
      var d = r.data || {};
      if (r.ok && d.ok && d.code) {
        showResult(d);
        renderLimit({ remaining: d.remaining, limit: d.limit, used: d.used, reset_in_seconds: d.reset_in_seconds });
        setStatus($("status"), "خلص — الكود جاهز تحت.", "good");
      } else {
        var msg = String(d.message || "");
        var hint = String(d.hint || "");
        setBanner((msg || "التحويل ماحصلش.") + (hint ? " — " + hint : ""), "warn");
        setStatus($("status"), "", "");
        if (d.error === "daily_limit") {
          renderLimit({ remaining: 0, limit: d.limit || 20, used: d.limit || 20 });
        }
        if (d.error === "sign_in_required") showLogin();
      }
    }).catch(function () {
      setBanner("مفيش اتصال بالسيرفر — اتأكد من النت وجرّب تاني.", "warn");
      setStatus($("status"), "", "");
    }).then(function () {
      state.busy = false;
      if (run) { run.disabled = !state.dataUrl; run.textContent = "حوّل لكود"; }
    });
  }

  function showResult(d) {
    state.code = String(d.code || "");
    var out = $("out");
    if (out) out.hidden = false;
    var meta = $("out-meta");
    if (meta) meta.textContent = String(d.model || "") + " · " + Math.round(state.code.length / 1024) + " كيلو حرف";
    var frame = $("preview");
    if (frame) frame.srcdoc = state.code;
    var html = $("code-html");
    if (html) html.textContent = state.code;
    var css = $("code-css");
    if (css) css.textContent = styleOf(state.code);
    switchView("preview");
    try { out.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) {}
  }

  /* كل بلوكات <style> في الملف — عشان تاب CSS يبقى كود حقيقي */
  function styleOf(code) {
    var out = [];
    var re = /<style[^>]*>([\s\S]*?)<\/style>/gi;
    var m;
    while ((m = re.exec(String(code || "")))) {
      var chunk = String(m[1] || "").trim();
      if (chunk) out.push(chunk);
    }
    return out.length ? out.join("\n\n/* ---- */\n\n") : "/* التصميم ده مفيش فيه بلوك <style> منفصل — الستايل inline في الـHTML. */";
  }

  function switchView(view) {
    var tabs = document.querySelectorAll(".tab");
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute("data-view") === view;
      tabs[i].className = "tab" + (on ? " on" : "");
      tabs[i].setAttribute("aria-selected", on ? "true" : "false");
    }
    var views = ["preview", "html", "css"];
    for (var j = 0; j < views.length; j++) {
      var box = $("view-" + views[j]);
      if (box) box.hidden = views[j] !== view;
    }
  }

  function copyCode() {
    if (!state.code) return;
    var done = function () { setStatus($("out-status"), "اتنسخ — الصقه في أي ملف .html.", "good"); };
    var fail = function () { setStatus($("out-status"), "النسخ اترفض من المتصفح — علّم على الكود وانسخه بإيدك.", "bad"); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(state.code).then(done).catch(fallbackCopy.bind(null, done, fail));
    } else {
      fallbackCopy(done, fail);
    }
  }

  function fallbackCopy(done, fail) {
    try {
      var area = document.createElement("textarea");
      area.value = state.code;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(area);
      if (ok) done(); else fail();
    } catch (e) { fail(); }
  }

  function download() {
    if (!state.code) return;
    try {
      var blob = new Blob([state.code], { type: "text/html;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var link = document.createElement("a");
      link.href = url;
      link.download = (state.name || "design") + ".html";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      setStatus($("out-status"), "اتنزّل — افتحه في المتصفح.", "good");
    } catch (e) {
      setStatus($("out-status"), "التحميل اترفض من المتصفح.", "bad");
    }
  }

  /* ---------- الأحداث ---------- */
  function wire() {
    var drop = $("drop"), file = $("file"), cam = $("cam");

    if (drop) {
      drop.addEventListener("click", function () { if (file) file.click(); });
      drop.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (file) file.click(); }
      });
      ["dragenter", "dragover"].forEach(function (name) {
        drop.addEventListener(name, function (e) { e.preventDefault(); drop.classList.add("over"); });
      });
      ["dragleave", "drop"].forEach(function (name) {
        drop.addEventListener(name, function (e) { e.preventDefault(); drop.classList.remove("over"); });
      });
      drop.addEventListener("drop", function (e) {
        var files = e.dataTransfer && e.dataTransfer.files;
        if (files && files[0]) readFile(files[0]);
      });
    }

    if (file) file.addEventListener("change", function () { readFile(file.files && file.files[0]); });
    if (cam) cam.addEventListener("change", function () { readFile(cam.files && cam.files[0]); });

    var pick = $("pick");
    if (pick) pick.addEventListener("click", function () { if (file) file.click(); });
    var shoot = $("shoot");
    if (shoot) shoot.addEventListener("click", function () { if (cam) cam.click(); });
    var clear = $("clear");
    if (clear) clear.addEventListener("click", clearImage);
    var run = $("run");
    if (run) run.addEventListener("click", convert);
    var copy = $("copy");
    if (copy) copy.addEventListener("click", copyCode);
    var dl = $("download");
    if (dl) dl.addEventListener("click", download);
    var again = $("again");
    if (again) again.addEventListener("click", function () {
      clearImage();
      var out = $("out");
      if (out) out.hidden = true;
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    var tabs = document.querySelectorAll(".tab");
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener("click", function (e) {
        switchView(e.currentTarget.getAttribute("data-view"));
      });
    }
  }

  function start() {
    /* فيه جلسة: كارت الدخول يتشال لو كان ظاهر من محاولة قديمة */
    var card = $("login-card");
    if (card) card.hidden = true;
    var work = $("work-card");
    if (work) work.hidden = false;
    loadLimit();
  }

  function boot() {
    wire();
    if (token()) { start(); return; }
    /* الجلسة بتتحمّل بعد الصفحة بشوية (shared/auth.js)، فلو سألنا مرة واحدة
       على طول بنطلع «محتاج تسجيل دخول» للمستخدم المسجّل. بنستنى لحد ثانيتين
       قبل ما نستسلم. */
    var tries = 0;
    var timer = setInterval(function () {
      tries += 1;
      if (token()) { clearInterval(timer); start(); return; }
      if (tries >= 20) { clearInterval(timer); showLogin(); }
    }, 100);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
