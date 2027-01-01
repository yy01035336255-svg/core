/* ============================================================
   شاشة الفيديو — 6 طرق، كل واحدة مسار مستقل
   ------------------------------------------------------------
   ١) شرائح من نص        — كانفس + MediaRecorder
   ٢) صورك + حركة        — صورك مع تقريب/تبعيد وموسيقى
   ٣) نص متحرك           — كلمة كلمة على الشاشة
   ٤) صوت → فيديو        — الموجة بتتحرك مع الصوت اللي ترفعه
   ٥) صور AI → فيديو     — صور بتتولّد مجانًا (Pollinations) وتتحرّك
   ٦) فيديو سيرفر MP4    — GitHub Actions + ffmpeg، بيرجّع لينك عام
   كل طريقة ليها عدّاد يومي، ولما يخلص المسار بيقفل لوحده ويقول
   للمستخدم يرجع إمتى. المدفوع مش هنا: مكتوب في الآخر باسمه.
   ============================================================ */
(function () {
  "use strict";

  var E = window.VideoEngine;
  var W = E.W, H = E.H;
  var REPO = "yy01035336255-svg/core";
  var WORKFLOW = "video-render.yml";
  var PAGES = "https://yy01035336255-svg.github.io/core/";

  var PAID = [
    { name: "Kling", note: "فيديو من نص/صورة — مفتاح مدفوع" },
    { name: "Runway Gen-3", note: "فيديو من نص — مفتاح مدفوع" },
    { name: "Luma Dream Machine", note: "فيديو من نص/صورة — مفتاح مدفوع" },
    { name: "Pika", note: "فيديو من صورة — مفتاح مدفوع" },
    { name: "HeyGen", note: "أفاتار بيتكلم — مفتاح مدفوع" },
    { name: "sync.so", note: "مزامنة شفايف — مفتاح مدفوع" },
    { name: "OpusClip", note: "قص مقاطع طويلة — مفتاح مدفوع" },
    { name: "Google Flow / Veo", note: "فيديو من نص — مفتاح مدفوع" }
  ];

  /* ==========================================================
     العدّاد اليومي
     ========================================================== */
  var QKEY = "video.quota.v1";

  function dayKey() {
    var d = new Date();
    return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
  }

  function quotaAll() {
    try { return JSON.parse(localStorage.getItem(QKEY) || "{}") || {}; } catch (error) { return {}; }
  }

  function usedOf(id) {
    var all = quotaAll();
    var day = all[dayKey()] || {};
    return Number(day[id] || 0);
  }

  function bump(id) {
    var all = quotaAll();
    var key = dayKey();
    if (!all[key]) all[key] = {};
    all[key][id] = Number(all[key][id] || 0) + 1;
    /* تنضيف الأيام القديمة */
    Object.keys(all).forEach(function (k) { if (k !== key) delete all[k]; });
    try { localStorage.setItem(QKEY, JSON.stringify(all)); } catch (error) {}
  }

  function totalToday() {
    var day = quotaAll()[dayKey()] || {};
    return Object.keys(day).reduce(function (sum, k) { return sum + Number(day[k] || 0); }, 0);
  }

  /* ==========================================================
     الطرق
     ========================================================== */
  var METHODS = [
    {
      id: "slides",
      name: "شرائح من نص",
      tag: "أسرع طريقة",
      desc: "اكتب عنوان ونقاط، والفيديو بيتعمل شرائح مرتبة بتظهر واحدة ورا التانية.",
      limit: 12,
      how: "كانفس + MediaRecorder — بيتسجّل على جهازك، بدون مفتاح.",
      out: "webm",
      fields: [
        { k: "title", label: "العنوان", type: "text", ph: "مثال: 3 حاجات بتوفّر وقتك" },
        { k: "points", label: "النقاط (نقطة في كل سطر)", type: "area", rows: 5, ph: "ابدأ بأصغر نسخة\nقيس النتيجة\nكرّر اللي بيشتغل" },
        { k: "secs", label: "مدة كل شريحة", type: "select", options: [["2", "2 ثواني"], ["3", "3 ثواني"], ["4", "4 ثواني"]], value: "3" },
        { k: "music", label: "موسيقى خلفية (بتتولّد على جهازك)", type: "check", value: true }
      ],
      run: runSlides
    },
    {
      id: "photos",
      name: "صورك + حركة",
      tag: "من صورك",
      desc: "ارفع صورتين أو أكتر، والفيديو بيعملهم بتقريب وتبعيد وانتقال ناعم.",
      limit: 8,
      how: "صورك على الكانفس + حركة Ken Burns + موسيقى — بدون مفتاح.",
      out: "webm",
      fields: [
        { k: "images", label: "الصور (2 لـ6)", type: "files", accept: "image/*", multiple: true },
        { k: "secs", label: "مدة كل صورة", type: "select", options: [["2", "2 ثواني"], ["3", "3 ثواني"], ["4", "4 ثواني"]], value: "3" },
        { k: "caption", label: "سطر يظهر تحت (اختياري)", type: "text", ph: "مثال: منتج النهاردة" },
        { k: "music", label: "موسيقى خلفية", type: "check", value: true }
      ],
      run: runPhotos
    },
    {
      id: "kinetic",
      name: "نص متحرك",
      tag: "كلمة كلمة",
      desc: "جملة واحدة كبيرة، والكلمات بتظهر واحدة ورا التانية بحركة.",
      limit: 12,
      how: "Kinetic typography على الكانفس — بدون مفتاح.",
      out: "webm",
      fields: [
        { k: "line", label: "الجملة", type: "text", ph: "مثال: الفكرة اللي مش مكتوبة مش موجودة" },
        { k: "sub", label: "سطر تحت (اختياري)", type: "text", ph: "مثال: مستر يوسف" },
        { k: "music", label: "موسيقى خلفية", type: "check", value: true }
      ],
      run: runKinetic
    },
    {
      id: "audiogram",
      name: "صوت → فيديو",
      tag: "من صوتك",
      desc: "ارفع تسجيل صوتي، والفيديو بيطلع بموجة بتتحرك مع الصوت نفسه.",
      limit: 6,
      how: "WebAudio + Analyser — الصوت بتاعك هو الصوت اللي في الفيديو.",
      out: "webm",
      fields: [
        { k: "audio", label: "ملف الصوت (mp3 / wav / m4a)", type: "files", accept: "audio/*", multiple: false },
        { k: "title", label: "عنوان فوق الموجة (اختياري)", type: "text", ph: "مثال: فكرة النهاردة" },
        { k: "cover", label: "صورة خلفية (اختياري)", type: "files", accept: "image/*", multiple: false }
      ],
      run: runAudiogram
    },
    {
      id: "chart",
      name: "أرقام → فيديو",
      tag: "من بياناتك",
      desc: "اكتب أرقامك سطر سطر، والفيديو بيرسمها رسم بياني بتكبر وتعدّ قدام عينك.",
      limit: 10,
      how: "رسم بياني متحرك على الكانفس من أرقامك — بدون مفتاح.",
      out: "webm",
      fields: [
        { k: "title", label: "عنوان الرسم", type: "text", ph: "مثال: ربح آخر 4 شهور" },
        { k: "rows", label: "الأرقام (اسم: رقم في كل سطر)", type: "area", rows: 5, ph: "يناير: 4200\nفبراير: 5100\nمارس: 6300" },
        { k: "unit", label: "الوحدة (اختياري)", type: "text", ph: "مثال: ج.م" },
        { k: "music", label: "موسيقى خلفية", type: "check", value: true }
      ],
      run: runChart
    },
    {
      id: "server",
      name: "فيديو MP4 مباشر",
      tag: "MP4 من غير مفتاح",
      desc: "المتصفح بيسجّل MP4 بترميز H.264 على طول — نفس المسار، من غير سيرفر ومن غير توكن.",
      limit: 3,
      how: "MediaRecorder + H.264 جوه المتصفح — MP4 على طول. لو المتصفح رفض، بيرجع WebM لوحده.",
      out: "mp4",
      fields: [
        { k: "title", label: "العنوان", type: "text", ph: "مثال: عرض النهاردة" },
        { k: "slides", label: "الشرائح (سطر لكل شريحة، و| تفصل بين العنوان والفرعي)", type: "area", rows: 5, ph: "أول شريحة | سطر تحتها\nتاني شريحة | سطر تحتها" },
        { k: "music", label: "موسيقى خلفية", type: "check", value: true },
        { k: "gh", label: "ارفع كمان نسخة على لينك عام — جيت هاب (اختياري)", type: "check" },
        { k: "token", label: "توكن جيت هاب (اختياري — سيبها فاضية عادي)", type: "text", ph: "ghp_… — مش شرط" }
      ],
      run: runMp4
    }
  ];

  /* ==========================================================
     بناء الشاشات
     ========================================================== */
  var state = { current: "list", files: {}, running: null };

  function $(id) { return document.getElementById(id); }

  function esc(text) {
    return String(text == null ? "" : text).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function fieldHtml(m, f) {
    var id = "f-" + m.id + "-" + f.k;
    if (f.type === "text") {
      return '<label class="field" for="' + id + '"><span>' + esc(f.label) + '</span>' +
        '<input id="' + id + '" type="text" data-k="' + f.k + '" placeholder="' + esc(f.ph || "") + '" autocomplete="off"></label>';
    }
    if (f.type === "area") {
      return '<label class="field" for="' + id + '"><span>' + esc(f.label) + '</span>' +
        '<textarea id="' + id + '" data-k="' + f.k + '" rows="' + (f.rows || 4) + '" placeholder="' + esc(f.ph || "") + '"></textarea></label>';
    }
    if (f.type === "select") {
      return '<label class="field" for="' + id + '"><span>' + esc(f.label) + '</span><select id="' + id + '" data-k="' + f.k + '">' +
        f.options.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === f.value ? " selected" : "") + '>' + esc(o[1]) + '</option>'; }).join("") +
        '</select></label>';
    }
    if (f.type === "check") {
      return '<label class="check" for="' + id + '"><input id="' + id + '" type="checkbox" data-k="' + f.k + '"' + (f.value ? " checked" : "") + '><span>' + esc(f.label) + '</span></label>';
    }
    if (f.type === "files") {
      return '<div class="field"><span>' + esc(f.label) + '</span>' +
        '<input id="' + id + '" type="file" data-k="' + f.k + '" accept="' + esc(f.accept) + '"' + (f.multiple ? " multiple" : "") + '>' +
        '<p class="pick" id="pick-' + m.id + '-' + f.k + '">مفيش ملف مختار</p></div>';
    }
    return "";
  }

  function build() {
    var list = $("cards");
    METHODS.forEach(function (m) {
      var card = document.createElement("button");
      card.type = "button";
      card.className = "mcard";
      card.setAttribute("data-open", m.id);
      card.innerHTML = '<span class="mtag">' + esc(m.tag) + '</span>' +
        '<b>' + esc(m.name) + '</b>' +
        '<span class="mdesc">' + esc(m.desc) + '</span>' +
        '<span class="mlimit" id="card-limit-' + m.id + '">…</span>';
      list.appendChild(card);
    });

    var paidBox = $("paid-list");
    PAID.forEach(function (p) {
      var li = document.createElement("li");
      li.innerHTML = "<b>" + esc(p.name) + "</b> — " + esc(p.note);
      paidBox.appendChild(li);
    });

    METHODS.forEach(function (m) {
      var sec = document.createElement("section");
      sec.className = "screen";
      sec.id = "screen-" + m.id;
      sec.hidden = true;
      var html = '<div class="shero">' +
        '<button class="linkback" type="button" data-back>كل الطرق</button>' +
        '<h2>' + esc(m.name) + '</h2><p>' + esc(m.desc) + '</p>' +
        '<p class="how">' + esc(m.how) + '</p></div>';
      html += '<div class="limitbar" id="bar-' + m.id + '"><b id="left-' + m.id + '">…</b><span id="lefttxt-' + m.id + '"></span></div>';
      html += '<div class="card">' + m.fields.map(function (f) { return fieldHtml(m, f); }).join("") + '</div>';
      html += '<div class="acts">' +
        '<button class="btn primary" type="button" data-run="' + m.id + '">اعمل الفيديو</button>' +
        '<button class="btn ghost" type="button" data-stop="' + m.id + '" hidden>وقف</button>' +
        '<button class="btn ghost" type="button" data-clear="' + m.id + '">امسح</button>' +
        '</div>';
      html += '<p class="status" id="status-' + m.id + '"></p>';
      html += '<div class="out" id="out-' + m.id + '" hidden>' +
        '<video controls playsinline preload="metadata"></video>' +
        '<p class="meta" id="meta-' + m.id + '"></p>' +
        '<div class="acts"><a class="btn primary" download id="dl-' + m.id + '">نزّل الفيديو</a>' +
        '<a class="btn ghost" target="_blank" rel="noopener" id="open-' + m.id + '" hidden>افتح اللينك</a>' +
        '<button class="btn ghost" type="button" data-again="' + m.id + '">فيديو تاني</button></div></div>';
      sec.innerHTML = html;
      $("screens").appendChild(sec);
    });
  }

  /* ==========================================================
     العدّاد على الشاشة
     ========================================================== */
  function paintLimits() {
    METHODS.forEach(function (m) {
      var used = usedOf(m.id);
      var left = Math.max(0, m.limit - used);
      var cardEl = $("card-limit-" + m.id);
      if (cardEl) {
        cardEl.textContent = left > 0 ? ("باقي " + left + " من " + m.limit + " النهاردة") : "خلص الحد النهاردة";
        cardEl.className = "mlimit" + (left > 0 ? "" : " off");
      }
      var bar = $("left-" + m.id);
      if (bar) {
        bar.textContent = left > 0 ? (left + " من " + m.limit) : "0";
        $("lefttxt-" + m.id).textContent = left > 0
          ? "فيديو باقي لك النهاردة في الطريقة دي"
          : "خلص الحد المجاني النهاردة — بيرجع بكرة 12 بالليل. جرّب طريقة تانية من فوق.";
        $("bar-" + m.id).className = "limitbar" + (left > 0 ? "" : " off");
      }
      var runBtn = document.querySelector('[data-run="' + m.id + '"]');
      if (runBtn && !state.running) {
        runBtn.disabled = left <= 0;
        runBtn.textContent = left > 0 ? "اعمل الفيديو" : "خلص الحد النهاردة";
      }
    });
    var total = totalToday();
    $("today").textContent = total ? ("النهاردة اتعمل " + total + " فيديو") : "لسه مفيش فيديو النهاردة";
  }

  function show(id) {
    state.current = id;
    $("screen-list").hidden = id !== "list";
    METHODS.forEach(function (m) { $("screen-" + m.id).hidden = m.id !== id; });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function say(id, text, kind) {
    var el = $("status-" + id);
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (kind ? " " + kind : "");
  }

  function readValues(m) {
    var values = {};
    m.fields.forEach(function (f) {
      var el = $("f-" + m.id + "-" + f.k);
      if (!el) return;
      if (f.type === "check") values[f.k] = !!el.checked;
      else if (f.type === "files") values[f.k] = el.files ? Array.prototype.slice.call(el.files) : [];
      else values[f.k] = el.value;
    });
    return values;
  }

  /* ==========================================================
     الطرق — التنفيذ
     ========================================================== */
  function finish(api, blob, filename, meta) {
    var out = $("out-" + api.id);
    var video = out.querySelector("video");
    var url = URL.createObjectURL(blob);
    video.src = url;
    var dl = $("dl-" + api.id);
    dl.href = url;
    dl.download = filename;
    dl.setAttribute("download", filename);
    $("meta-" + api.id).textContent = meta;
    out.hidden = false;
    bump(api.id);
    paintLimits();
    return blob;
  }

  /* ---------- ١) شرائح من نص ---------- */
  function runSlides(vals, api) {
    var ctx = api.canvas.getContext("2d");
    var theme = E.pick(Date.now() / 900);
    var title = String(vals.title || "").trim() || "من غير عنوان";
    var points = String(vals.points || "").split(/\r?\n/)
      .map(function (s) { return s.replace(/^[-•*]\s*/, "").trim(); })
      .filter(Boolean).slice(0, 8);
    var per = Number(vals.secs || 3);

    var slides = [{ kind: "title", text: title, dur: Math.max(2.6, Math.min(4.5, title.length * 0.075 + 1.8)) }];
    for (var i = 0; i < points.length; i += 4) {
      slides.push({ kind: "list", header: title, items: points.slice(i, i + 4), dur: per });
    }
    var acc = 0;
    slides.forEach(function (s) { s.start = acc; acc += s.dur; });
    var total = acc;

    var music = vals.music ? E.musicStream(total + 0.5, 2) : null;

    function drawSlide(slide, local) {
      var p = Math.min(1, local / 0.45);
      ctx.save();
      ctx.globalAlpha = E.easeOut(p);
      if (slide.kind === "title") {
        ctx.fillStyle = theme.soft;
        ctx.fillRect(W / 2 - 90, H * 0.28, 180, 14);
        E.textBlock(ctx, slide.text, { y: H * 0.45, size: 108, maxLines: 5, maxWidth: W - 200, weight: 800, color: theme.ink });
        ctx.fillStyle = theme.soft;
        E.setFont(ctx, 34, 700);
        ctx.textAlign = "center";
        ctx.fillText("مستر يوسف", W / 2, H * 0.86);
      } else {
        ctx.fillStyle = theme.ink;
        E.setFont(ctx, 46, 800);
        ctx.textAlign = "right";
        ctx.fillText(slide.header.length > 30 ? slide.header.slice(0, 30) + "…" : slide.header, W - 90, H * 0.18);
        ctx.fillStyle = theme.soft;
        ctx.fillRect(W - 90 - 120, H * 0.18 + 26, 120, 8);
        var top = H * 0.30;
        var rowH = Math.min(230, (H * 0.52) / Math.max(1, slide.items.length));
        slide.items.forEach(function (item, i) {
          var appear = Math.max(0, Math.min(1, (local - 0.2 - i * 0.22) / 0.38));
          if (appear <= 0) return;
          ctx.save();
          ctx.globalAlpha = E.easeOut(appear);
          var y = top + i * rowH;
          ctx.fillStyle = theme.soft;
          E.roundRect(ctx, W - 90 - 54, y + 6, 54, 54, 14);
          ctx.fill();
          ctx.fillStyle = theme.bg;
          E.setFont(ctx, 30, 800);
          ctx.textAlign = "center";
          ctx.fillText(String(i + 1), W - 90 - 27, y + 44);
          ctx.fillStyle = theme.ink;
          var block = E.fit(ctx, item, W - 250, 2, 62, 700);
          ctx.textAlign = "right";
          for (var j = 0; j < block.lines.length; j += 1) {
            ctx.fillText(block.lines[j], W - 170, y + 46 + j * (block.size * 1.24));
          }
          ctx.restore();
        });
      }
      ctx.restore();

      /* نقاط التقدّم */
      var dotW = 16, gap = 12;
      var totalW = slides.length * dotW + (slides.length - 1) * gap;
      var x = (W - totalW) / 2;
      slides.forEach(function (s, i) {
        ctx.fillStyle = i === slides.indexOf(slide) ? theme.soft : "rgba(128,128,128,.35)";
        ctx.beginPath();
        ctx.arc(x + i * (dotW + gap) + dotW / 2, H - 110, 8, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    var rec = E.record(api.canvas, {
      seconds: total,
      audio: music ? music.stream : null,
      onTick: function (t) { say(api.id, "بيسجّل… " + t.toFixed(1) + " من " + total.toFixed(1) + " ثانية"); },
      draw: function (t) {
        ctx.fillStyle = theme.bg;
        ctx.fillRect(0, 0, W, H);
        var slide = slides[0];
        for (var i = 0; i < slides.length; i += 1) {
          if (t >= slides[i].start) slide = slides[i];
        }
        drawSlide(slide, t - slide.start);
      }
    });
    api.track(rec, music);

    return rec.promise.then(function (blob) {
      finish(api, blob, "slides-" + E.stamp() + ".webm",
        "شرائح · " + total.toFixed(0) + " ثانية · " + (blob.size / 1048576).toFixed(1) + " ميجا · WebM");
      return blob;
    });
  }

  /* ---------- ٢) صورك + حركة ---------- */
  function runPhotos(vals, api) {
    var files = (vals.images || []).slice(0, 6);
    if (files.length < 2) return Promise.reject(new Error("اختار صورتين على الأقل."));
    var per = Number(vals.secs || 3);
    var ctx = api.canvas.getContext("2d");
    var theme = E.pick(1);
    var caption = String(vals.caption || "").trim();
    say(api.id, "بيقرا الصور…");

    return Promise.all(files.map(function (f) { return E.loadBitmap(f); })).then(function (images) {
      var total = images.length * per;
      var music = vals.music ? E.musicStream(total + 0.5, 4) : null;
      var fade = 0.5;

      var rec = E.record(api.canvas, {
        seconds: total,
        audio: music ? music.stream : null,
        onTick: function (t) { say(api.id, "بيسجّل… " + t.toFixed(1) + " من " + total.toFixed(1) + " ثانية"); },
        draw: function (t) {
          ctx.fillStyle = theme.bg;
          ctx.fillRect(0, 0, W, H);
          var index = Math.min(images.length - 1, Math.floor(t / per));
          var local = t - index * per;
          E.coverDraw(ctx, images[index], local, per, index % 2 ? "out" : "in");

          /* انتقال ناعم بين الصور */
          var remain = per - local;
          if (remain < fade && index + 1 < images.length) {
            ctx.save();
            ctx.globalAlpha = 1 - remain / fade;
            E.coverDraw(ctx, images[index + 1], 0, per, (index + 1) % 2 ? "out" : "in");
            ctx.restore();
          }

          if (caption) {
            var grad = ctx.createLinearGradient(0, H - 460, 0, H);
            grad.addColorStop(0, "rgba(0,0,0,0)");
            grad.addColorStop(1, "rgba(0,0,0,.72)");
            ctx.fillStyle = grad;
            ctx.fillRect(0, H - 460, W, 460);
            ctx.fillStyle = "#fff";
            E.textBlock(ctx, caption, { y: H - 170, size: 58, maxLines: 2, maxWidth: W - 180, weight: 700, color: "#fff" });
          }
        }
      });
      api.track(rec, music);

      return rec.promise.then(function (blob) {
        finish(api, blob, "photos-" + E.stamp() + ".webm",
          "صور · " + images.length + " صورة · " + total + " ثانية · " + (blob.size / 1048576).toFixed(1) + " ميجا");
        return blob;
      });
    });
  }

  /* ---------- ٣) نص متحرك ---------- */
  function runKinetic(vals, api) {
    var line = String(vals.line || "").trim();
    if (!line) return Promise.reject(new Error("اكتب الجملة الأول."));
    var sub = String(vals.sub || "").trim();
    var words = line.split(/\s+/).slice(0, 12);
    var ctx = api.canvas.getContext("2d");
    var theme = E.pick(Date.now() / 700);
    var step = 0.52;
    var total = words.length * step + 1.6;
    var music = vals.music ? E.musicStream(total + 0.5, 7) : null;

    var rec = E.record(api.canvas, {
      seconds: total,
      audio: music ? music.stream : null,
      onTick: function (t) { say(api.id, "بيسجّل… " + t.toFixed(1) + " من " + total.toFixed(1) + " ثانية"); },
      draw: function (t) {
        var pulse = 0.5 + 0.5 * Math.sin(t * 2.2);
        ctx.fillStyle = theme.bg;
        ctx.fillRect(0, 0, W, H);
        ctx.save();
        ctx.globalAlpha = 0.10 + pulse * 0.06;
        ctx.fillStyle = theme.soft;
        ctx.beginPath();
        ctx.arc(W / 2, H * 0.44, W * 0.44, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        var index = Math.min(words.length - 1, Math.floor(t / step));
        var local = t - index * step;
        var appear = E.easeOut(Math.min(1, local / 0.3));

        /* الكلمة اللي قبلها تفضل فوقها صغيرة كسياق */
        if (index > 0) {
          ctx.save();
          ctx.globalAlpha = 0.32;
          ctx.fillStyle = theme.ink;
          E.setFont(ctx, 52, 700);
          ctx.textAlign = "center";
          ctx.fillText(words[index - 1], W / 2, H * 0.26);
          ctx.restore();
        }

        var word = words[index];
        var box = E.fit(ctx, word, W - 170, 2, 190, 800);
        ctx.save();
        ctx.globalAlpha = appear;
        ctx.fillStyle = theme.ink;
        ctx.textAlign = "center";
        var y = H * 0.46 + (1 - appear) * 46;
        for (var i = 0; i < box.lines.length; i += 1) {
          ctx.fillText(box.lines[i], W / 2, y + i * box.size * 1.2);
        }
        ctx.restore();

        /* شريط تقدّم رفيع */
        ctx.fillStyle = "rgba(128,128,128,.25)";
        ctx.fillRect(W * 0.2, H * 0.78, W * 0.6, 6);
        ctx.fillStyle = theme.ink;
        ctx.fillRect(W * 0.2, H * 0.78, W * 0.6 * Math.min(1, t / total), 6);

        if (sub) {
          ctx.fillStyle = theme.ink;
          ctx.globalAlpha = Math.min(1, Math.max(0, (t - words.length * step) / 0.5));
          E.setFont(ctx, 40, 700);
          ctx.textAlign = "center";
          ctx.fillText(sub, W / 2, H * 0.88);
          ctx.globalAlpha = 1;
        }
      }
    });
    api.track(rec, music);

    return rec.promise.then(function (blob) {
      finish(api, blob, "kinetic-" + E.stamp() + ".webm",
        "نص متحرك · " + words.length + " كلمة · " + total.toFixed(0) + " ثانية · " + (blob.size / 1048576).toFixed(1) + " ميجا");
      return blob;
    });
  }

  /* ---------- ٤) صوت → فيديو ---------- */
  function runAudiogram(vals, api) {
    var audioFile = (vals.audio || [])[0];
    if (!audioFile) return Promise.reject(new Error("ارفع ملف صوت الأول."));
    var coverFile = (vals.cover || [])[0];
    var title = String(vals.title || "").trim();
    var ctx = api.canvas.getContext("2d");
    var theme = E.pick(0);
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return Promise.reject(new Error("المتصفح مش بيدعم الصوت."));
    say(api.id, "بيفك الصوت…");

    var ac = new AC();
    return audioFile.arrayBuffer()
      .then(function (buf) { return ac.decodeAudioData(buf); })
      .then(function (buffer) {
        var seconds = Math.min(buffer.duration, 60);
        var source = ac.createBufferSource();
        source.buffer = buffer;
        var analyser = ac.createAnalyser();
        analyser.fftSize = 2048;
        var dest = ac.createMediaStreamDestination();
        source.connect(analyser);
        analyser.connect(dest);
        var wave = new Uint8Array(analyser.fftSize);

        var cover = null;
        var coverReady = coverFile ? E.loadBitmap(coverFile).then(function (b) { cover = b; }).catch(function () {}) : Promise.resolve();

        return coverReady.then(function () {
          var started = false;
          var rec = E.record(api.canvas, {
            seconds: seconds,
            audio: dest.stream,
            onTick: function (t) {
              if (!started && t > 0.05) { started = true; try { source.start(); } catch (error) {} }
              say(api.id, "بيسجّل مع الصوت… " + t.toFixed(1) + " من " + seconds.toFixed(1) + " ثانية");
            },
            draw: function (t) {
              ctx.fillStyle = theme.bg;
              ctx.fillRect(0, 0, W, H);

              if (cover) {
                ctx.save();
                ctx.globalAlpha = 0.55;
                E.coverDraw(ctx, cover, t, seconds, "in");
                ctx.restore();
                ctx.fillStyle = "rgba(0,0,0,.55)";
                ctx.fillRect(0, 0, W, H);
              }

              if (title) {
                E.textBlock(ctx, title, { y: H * 0.20, size: 66, maxLines: 2, maxWidth: W - 190, weight: 800, color: theme.ink });
              }

              analyser.getByteTimeDomainData(wave);
              var mid = H * 0.56;
              var amp = H * 0.16;
              var stepX = W / wave.length;

              /* الموجة نفسها: خط بيتحرك مع الصوت */
              ctx.beginPath();
              for (var i = 0; i < wave.length; i += 1) {
                var v = (wave[i] - 128) / 128;
                var x = W - i * stepX;
                var y = mid - v * amp;
                if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
              }
              ctx.lineWidth = 5;
              ctx.strokeStyle = theme.ink;
              ctx.lineJoin = "round";
              ctx.stroke();

              /* المرآة تحت الخط */
              ctx.beginPath();
              for (var j = 0; j < wave.length; j += 1) {
                var v2 = (wave[j] - 128) / 128;
                var x2 = W - j * stepX;
                var y2 = mid + v2 * amp;
                if (j === 0) ctx.moveTo(x2, y2); else ctx.lineTo(x2, y2);
              }
              ctx.globalAlpha = 0.45;
              ctx.strokeStyle = theme.soft;
              ctx.stroke();
              ctx.globalAlpha = 1;

              /* خط الوسط */
              ctx.fillStyle = "rgba(128,128,128,.35)";
              ctx.fillRect(W * 0.06, mid - 1, W * 0.88, 2);

              /* شريط تقدّم */
              ctx.fillStyle = "rgba(255,255,255,.18)";
              ctx.fillRect(W * 0.1, H * 0.80, W * 0.8, 6);
              ctx.fillStyle = theme.soft;
              ctx.fillRect(W * 0.1, H * 0.80, W * 0.8 * Math.min(1, t / seconds), 6);

              ctx.fillStyle = theme.ink;
              ctx.globalAlpha = 0.75;
              E.setFont(ctx, 32, 700);
              ctx.textAlign = "center";
              ctx.fillText("صوت · " + audioFile.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 26), W / 2, H * 0.88);
              ctx.globalAlpha = 1;
            }
          });
          api.track(rec, { close: function () { try { source.stop(); } catch (error) {} try { ac.close(); } catch (error) {} } });

          return rec.promise.then(function (blob) {
            finish(api, blob, "audio-" + E.stamp() + ".webm",
              "صوت · " + seconds.toFixed(0) + " ثانية · " + (blob.size / 1048576).toFixed(1) + " ميجا");
            return blob;
          });
        });
      });
  }

  /* ---------- ٥) أرقام → فيديو ---------- */
  function runChart(vals, api) {
    var title = String(vals.title || "").trim() || "أرقام";
    var unit = String(vals.unit || "").trim();
    var rows = String(vals.rows || "").split(/\r?\n/).map(function (line) {
      var raw = line.trim();
      if (!raw) return null;
      var parts = raw.split(/[:=\t]|\s{2,}/);
      var value = 0;
      var label = raw;
      if (parts.length > 1) {
        label = parts[0].trim();
        value = Number(String(parts[1]).replace(/[^0-9.\-]/g, ""));
      } else {
        var m = raw.match(/(-?[0-9][0-9.,]*)\s*$/);
        if (m) { value = Number(m[1].replace(/,/g, "")); label = raw.slice(0, m.index).trim(); }
      }
      if (!label) label = "بند";
      return { label: label.slice(0, 24), value: isFinite(value) ? value : 0 };
    }).filter(Boolean).slice(0, 6);
    if (!rows.length) return Promise.reject(new Error("اكتب رقم واحد على الأقل بالشكل: اسم: رقم"));

    var max = Math.max.apply(null, rows.map(function (r) { return Math.abs(r.value); })) || 1;
    var ctx = api.canvas.getContext("2d");
    var theme = E.pick(1);
    var total = 1.0 + rows.length * 0.55 + 1.8;
    var music = vals.music ? E.musicStream(total + 0.5, 5) : null;
    var biggest = rows.reduce(function (best, r, i) { return Math.abs(r.value) > Math.abs(rows[best].value) ? i : best; }, 0);

    var rec = E.record(api.canvas, {
      seconds: total,
      audio: music ? music.stream : null,
      onTick: function (t) { say(api.id, "بيسجّل… " + t.toFixed(1) + " من " + total.toFixed(1) + " ثانية"); },
      draw: function (t) {
        ctx.fillStyle = theme.bg;
        ctx.fillRect(0, 0, W, H);

        ctx.fillStyle = theme.ink;
        E.textBlock(ctx, title, { y: H * 0.13, size: 74, maxLines: 2, maxWidth: W - 200, weight: 800, color: theme.ink });

        var top = H * 0.26;
        var rowH = Math.min(230, (H * 0.58) / rows.length);
        var barMax = W - 320;

        rows.forEach(function (row, i) {
          var start = 0.9 + i * 0.55;
          var p = Math.max(0, Math.min(1, (t - start) / 0.65));
          var e = E.easeOut(p);
          var y = top + i * rowH;
          var share = Math.abs(row.value) / max;

          ctx.save();
          ctx.globalAlpha = 0.35 + 0.65 * Math.min(1, p * 3);
          ctx.fillStyle = theme.ink;
          E.setFont(ctx, 44, 700);
          ctx.textAlign = "right";
          ctx.fillText(row.label, W - 90, y + 8);
          ctx.restore();

          ctx.save();
          ctx.fillStyle = i === biggest ? theme.soft : theme.ink;
          E.roundRect(ctx, W - 90 - barMax * share * e, y + 34, Math.max(4, barMax * share * e), 56, 16);
          ctx.fill();
          ctx.restore();

          ctx.save();
          ctx.globalAlpha = Math.min(1, p * 2);
          ctx.fillStyle = theme.ink;
          E.setFont(ctx, 42, 800);
          ctx.textAlign = "left";
          var shown = Math.round(row.value * e);
          ctx.fillText(String(shown) + (unit ? " " + unit : ""), 70, y + 74);
          ctx.restore();
        });

        ctx.fillStyle = theme.ink;
        ctx.globalAlpha = 0.35;
        E.setFont(ctx, 30, 700);
        ctx.textAlign = "center";
        ctx.fillText("مستر يوسف", W / 2, H * 0.93);
        ctx.globalAlpha = 1;
      }
    });
    api.track(rec, music);

    return rec.promise.then(function (blob) {
      finish(api, blob, "chart-" + E.stamp() + ".webm",
        "رسم بياني · " + rows.length + " بند · " + total.toFixed(0) + " ثانية · " + (blob.size / 1048576).toFixed(1) + " ميجا");
      return blob;
    });
  }

  /* ---------- ٦) فيديو MP4 مباشر — من غير مفتاح ---------- */
  function ghToken(vals) {
    var typed = String((vals && vals.token) || "").trim();
    if (typed) {
      try { localStorage.setItem("core.gh.videoToken", typed); } catch (error) {}
      return typed;
    }
    try {
      if (window.YC && YC.ghToken && typeof YC.ghToken.get === "function") {
        var fromApp = String(YC.ghToken.get() || "").trim();
        if (fromApp) return fromApp;
      }
    } catch (error) {}
    try { return String(localStorage.getItem("core.gh.videoToken") || "").trim(); } catch (error) { return ""; }
  }

  function parseSlides(vals) {
    return String(vals.slides || "").split(/\r?\n/)
      .map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 8)
      .map(function (s) {
        var parts = s.split("|");
        return { title: (parts[0] || "").trim(), sub: (parts[1] || "").trim() };
      });
  }

  function runMp4(vals, api) {
    var ctx = api.canvas.getContext("2d");
    var title = String(vals.title || "").trim() || "فيديو";
    var slides = parseSlides(vals);
    if (!slides.length) return Promise.reject(new Error("اكتب شريحة واحدة على الأقل."));

    var per = 3;
    var total = slides.length * per;
    var music = vals.music ? E.musicStream(total + 0.6, 5) : null;

    function drawAt(t) {
      var i = Math.min(slides.length - 1, Math.floor(t / per));
      var local = t - i * per;
      var slide = slides[i];
      var p = Math.min(1, local / 0.45);
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#111111";
      ctx.fillRect(0, 0, W, 16);
      ctx.globalAlpha = E.easeOut(p);
      E.textBlock(ctx, slide.title || title, { y: H * 0.44, size: 112, maxLines: 3, color: "#111111" });
      if (slide.sub) {
        E.textBlock(ctx, slide.sub, { y: H * 0.6, size: 56, maxLines: 3, color: "#5a5a5a", weight: 500 });
      }
      /* نقط التقدّم تحت */
      ctx.globalAlpha = 1;
      var n = slides.length;
      var gap = 18;
      var size = Math.min(26, (W - 260 - gap * (n - 1)) / n);
      var totalW = n * size + (n - 1) * gap;
      var x0 = (W - totalW) / 2;
      for (var k = 0; k < n; k += 1) {
        ctx.fillStyle = k === i ? "#111111" : "#d5d5d5";
        ctx.fillRect(x0 + k * (size + gap), H - 170, size, size);
      }
      ctx.restore();
    }

    var rec = E.record(api.canvas, {
      seconds: total,
      mp4: true,
      audio: music ? music.stream : null,
      draw: drawAt
    });
    api.track(rec, music);
    say(api.id, "بيسجّل MP4 على جهازك…");

    return rec.promise.then(function (blob) {
      if (music) { try { music.close(); } catch (error) {} }
      var isMp4 = (blob.type || "").indexOf("mp4") >= 0;
      var ext = isMp4 ? "mp4" : "webm";
      var name = "mp4-" + E.stamp() + "." + ext;
      var meta = isMp4
        ? "MP4 · H.264 · من غير مفتاح ولا سيرفر"
        : "متصفحك رفض MP4 — اتحفظ WebM (وبيتشغّل عادي)";
      finish(api, blob, name, meta);
      if (!vals.gh) return blob;
      return pushGithub(vals, title, slides, api).then(function () { return blob; }, function (error) {
        say(api.id, "النسخة المحلية جاهزة ✓ — جيت هاب مشي: " + ((error && error.message) || "خطأ"), "ok");
        return blob;
      });
    });
  }

  /* اختياري: نسخة على لينك عام عن طريق جيت هاب (مش شرط لأي طريقة) */
  function pushGithub(vals, title, slides, api) {
    var token = ghToken(vals);
    if (!token) return Promise.reject(new Error("مفيش توكن — النسخة المحلية اتعملت عادي."));
    var slug = "r" + Date.now().toString(36);
    var headers = {
      "Accept": "application/vnd.github+json",
      "Authorization": "Bearer " + token,
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json"
    };
    var startedAt = Date.now();
    say(api.id, "بيبعت نسخة للسيرفر (اختياري)…");
    return fetch("https://api.github.com/repos/" + REPO + "/actions/workflows/" + WORKFLOW + "/dispatches", {
      method: "POST",
      headers: headers,
      body: JSON.stringify({ ref: "main", inputs: { title: title, slides: JSON.stringify(slides), slug: slug } })
    }).then(function (res) {
      if (res.status === 204 || res.ok) return true;
      return res.json().catch(function () { return {}; }).then(function (data) {
        throw new Error("جيت هاب رفض الطلب (" + res.status + ")" + (data && data.message ? ": " + data.message : ""));
      });
    }).then(function () {
      return waitRun(headers, startedAt, slug, api);
    }).then(function (run) {
      if (run.conclusion !== "success") throw new Error("السيرفر وقف: " + (run.conclusion || run.status));
      var link = PAGES + "video/render/" + slug + ".mp4";
      var meta = $("meta-" + api.id);
      meta.innerHTML = meta.textContent + ' · <a href="' + esc(link) + '" target="_blank" rel="noopener">لينك عام</a>';
      return link;
    });
  }

  function waitRun(headers, startedAt, slug, api) {
    var tries = 0;
    function check() {
      tries += 1;
      return fetch("https://api.github.com/repos/" + REPO + "/actions/runs?per_page=8", { headers: headers })
        .then(function (res) { return res.json(); })
        .then(function (data) {
          var runs = (data && data.workflow_runs) || [];
          var run = null;
          for (var i = 0; i < runs.length; i += 1) {
            var created = Date.parse(runs[i].created_at || 0);
            if (created >= startedAt - 20000 && (runs[i].name || "").indexOf("video-render") > -1) { run = runs[i]; break; }
          }
          if (run && run.status === "completed") return run;
          if (tries > 60) throw new Error("السيرفر خد وقت أطول من المتوقع — جرّب تاني بعد شوية.");
          say(api.id, "السيرفر بيشتغل… " + (run ? run.status : "في الطابور") + " (" + tries + ")");
          return new Promise(function (resolve) { setTimeout(resolve, 5000); }).then(check);
        });
    }
    return check();
  }

  /* ==========================================================
     ربط الأزرار
     ========================================================== */
  function wire() {
    document.addEventListener("click", function (event) {
      var open = event.target.closest("[data-open]");
      if (open) { show(open.getAttribute("data-open")); return; }

      if (event.target.closest("[data-back]")) { show("list"); paintLimits(); return; }

      var runBtn = event.target.closest("[data-run]");
      if (runBtn) { start(runBtn.getAttribute("data-run")); return; }

      var stopBtn = event.target.closest("[data-stop]");
      if (stopBtn) {
        var id = stopBtn.getAttribute("data-stop");
        if (state.running && state.running.id === id) {
          state.running.rec.stop();
          say(id, "بيوقف ويحفظ اللي اتعمل…");
        }
        return;
      }

      var clearBtn = event.target.closest("[data-clear]");
      if (clearBtn) { reset(clearBtn.getAttribute("data-clear")); return; }

      var again = event.target.closest("[data-again]");
      if (again) { reset(again.getAttribute("data-again")); return; }
    });

    document.addEventListener("change", function (event) {
      var input = event.target;
      if (!input || input.type !== "file") return;
      var method = null;
      METHODS.forEach(function (m) {
        m.fields.forEach(function (f) {
          if (f.type === "files" && input.id === "f-" + m.id + "-" + f.k) method = { m: m, f: f };
        });
      });
      if (!method) return;
      var files = input.files ? Array.prototype.slice.call(input.files) : [];
      var label = $("pick-" + method.m.id + "-" + method.f.k);
      if (label) {
        label.textContent = files.length
          ? files.map(function (f) { return f.name; }).join(" · ")
          : "مفيش ملف مختار";
      }
    });
  }

  function reset(id) {
    var m = METHODS.filter(function (x) { return x.id === id; })[0];
    if (!m) return;
    m.fields.forEach(function (f) {
      var el = $("f-" + m.id + "-" + f.k);
      if (!el) return;
      if (f.type === "check") el.checked = !!f.value;
      else if (f.type === "files") { el.value = ""; var label = $("pick-" + m.id + "-" + f.k); if (label) label.textContent = "مفيش ملف مختار"; }
      else if (f.type === "select") el.value = f.value || "";
      else el.value = "";
    });
    var out = $("out-" + m.id);
    if (out) {
      var video = out.querySelector("video");
      if (video) { video.pause(); video.removeAttribute("src"); video.load(); }
      out.hidden = true;
    }
    var open = $("open-" + m.id);
    if (open) open.hidden = true;
    say(id, "");
    paintLimits();
  }

  function start(id) {
    var m = METHODS.filter(function (x) { return x.id === id; })[0];
    if (!m) return;
    if (state.running) { say(id, "فيه فيديو شغال دلوقتي — استنى يخلص.", "bad"); return; }
    if (usedOf(id) >= m.limit) {
      say(id, "خلص الحد المجاني النهاردة (" + m.limit + " فيديو). بيرجع بكرة 12 بالليل.", "bad");
      paintLimits();
      return;
    }

    var runBtn = document.querySelector('[data-run="' + id + '"]');
    var stopBtn = document.querySelector('[data-stop="' + id + '"]');
    var out = $("out-" + id);
    out.hidden = true;
    var canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;

    var rec = null;
    var extra = null;
    state.running = { id: id, rec: { stop: function () { if (rec) rec.stop(); if (extra && extra.close) extra.close(); } } };
    if (runBtn) { runBtn.disabled = true; runBtn.textContent = "بيشتغل…"; }
    if (stopBtn) stopBtn.hidden = false;
    say(id, "بيبدأ…");

    var api = {
      id: id,
      canvas: canvas,
      track: function (recorder, closable) { rec = recorder; extra = closable || null; }
    };

    Promise.resolve()
      .then(function () { return m.run(readValues(m), api); })
      .then(function () {
        say(id, "خلص ✓", "ok");
      })
      .catch(function (error) {
        say(id, (error && error.message) ? error.message : "حصلت مشكلة — جرّب تاني.", "bad");
      })
      .then(function () {
        state.running = null;
        if (extra && extra.close) { try { extra.close(); } catch (e) {} }
        if (runBtn) { runBtn.disabled = false; runBtn.textContent = "اعمل الفيديو"; }
        if (stopBtn) stopBtn.hidden = true;
        paintLimits();
      });
  }

  build();
  wire();
  paintLimits();
})();
