(function () {
  "use strict";

  function lines(text) { return String(text || "").split(/\n+/).map(function (l) { return l.trim(); }).filter(Boolean); }
  function clean(t) {
    var s = String(t || "");
    s = s.replace(/\u0640/g, "").replace(/\r\n?/g, "\n").replace(/[ \t\u00a0]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n");
    s = s.replace(/\s+([،؛؟!:.])/g, "$1").replace(/([،؛؟!:])(?=\S)/g, "$1 ");
    return s.trim();
  }
  function countWords(t) { var x = String(t || "").trim(); return x ? x.split(/\s+/).length : 0; }

  function cpRead(name, fb) { try { var v = window.CoreTenant ? CoreTenant.get(name, null) : null; return v == null ? fb : v; } catch (e) { return fb; } }
  function cpWrite(name, v) { try { if (window.CoreTenant) CoreTenant.set(name, v); } catch (e) {} }
  function cpEsc(v) { return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function cpMoney(n) { return (Number(n) || 0).toLocaleString("ar-EG", { maximumFractionDigits: 0 }); }
  function cpDownload(name, blob) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  /* ---------- خط المحتوى: فكرة ← سكريبت ← صوت ← مشاهد ← حزمة ---------- */
  function cpRead(name, fb) { try { var v = window.CoreTenant ? CoreTenant.get(name, null) : null; return v == null ? fb : v; } catch (e) { return fb; } }
  function cpWrite(name, v) { try { if (window.CoreTenant) CoreTenant.set(name, v); } catch (e) {} }
  function cpEsc(v) { return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function cpMoney(n) { return (Number(n) || 0).toLocaleString("ar-EG", { maximumFractionDigits: 0 }); }
  function cpDownload(name, blob) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  var CP_CRC = (function () {
    var t = new Uint32Array(256);
    for (var i = 0; i < 256; i += 1) { var c = i; for (var k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; }
    return t;
  })();
  function cpCrc32(bytes) {
    var c = 0xffffffff;
    for (var i = 0; i < bytes.length; i += 1) c = CP_CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function cpZip(files) {
    var enc = new TextEncoder();
    var parts = [], central = [], offset = 0;
    files.forEach(function (f) {
      var nameBytes = enc.encode(f.name);
      var data = f.bytes instanceof Uint8Array ? f.bytes : enc.encode(String(f.text || ""));
      var crc = cpCrc32(data);
      var local = new Uint8Array(30 + nameBytes.length);
      var dv = new DataView(local.buffer);
      dv.setUint32(0, 0x04034b50, true); dv.setUint16(4, 20, true); dv.setUint16(6, 0x0800, true);
      dv.setUint32(14, crc, true); dv.setUint32(18, data.length, true); dv.setUint32(22, data.length, true);
      dv.setUint16(26, nameBytes.length, true);
      local.set(nameBytes, 30);
      parts.push(local, data);
      var cen = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(cen.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true); cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true); cv.setUint32(42, offset, true);
      cen.set(nameBytes, 46);
      central.push(cen);
      offset += local.length + data.length;
    });
    var centralSize = central.reduce(function (n, c) { return n + c.length; }, 0);
    var end = new Uint8Array(22);
    var ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true);
    return new Blob(parts.concat(central, [end]), { type: "application/zip" });
  }
  function cpState() {
    var st = cpRead("content.pipe", null) || {};
    var on = st.on || {};
    var def = { idea: true, script: true, voice: true, scenes: true, pack: true };
    var merged = {};
    Object.keys(def).forEach(function (k) { merged[k] = on[k] === undefined ? def[k] : !!on[k]; });
    return { on: merged, draft: st.draft || {} };
  }
  function cpSave(st) { cpWrite("content.pipe", st); return st; }
  function cpIdeas(topic, audience, goal) {
    var t = topic || "المنتج", a = audience || "الناس", g = goal || "البيع";
    return [
      "«" + t + " مش زي أي حاجة» — ابدأ بالفرق اللي محدش بيقوله، وبعدين وجّه الكلام لـ" + a + ".",
      "«٣ غلطات بتعملها مع " + t + "» — عدّهم بسرعة، وكل غلطة معاها الحل الصح، والآخر " + g + ".",
      "«قصة عميل» — قبل وبعد، ورقم واحد حقيقي، وبعدها دعوة مباشرة لـ" + a + "."
    ];
  }
  function cpScript(topic, audience, seconds, angle) {
    var t = topic || "المنتج", a = audience || "الناس", sec = Number(seconds) || 30;
    return [
      { at: 0, label: "هوك (٣ ثواني)", text: angle || ("خد بالك: " + t + " فيه حاجة محدش بيقولها.") },
      { at: 3, label: "المشكلة", text: "لو إنت من " + a + "، أكيد حصلك إنك دفعت أكتر من اللازم أو استنيت كتير." },
      { at: Math.round(sec * 0.35), label: "الحل", text: t + " بيحل ده في خطوة واحدة: تختار، تدفع، وتستلم من غير لفة." },
      { at: Math.round(sec * 0.6), label: "دليل", text: "الناس اللي جربوه رجعوا تاني — والسبب إن الشغل ثابت مش كلام." },
      { at: Math.round(sec * 0.85), label: "دعوة", text: "لو عايز تجرب، ابعت رسالة بكلمة «عايز» وأنا أرد عليك في دقايق." }
    ];
  }
  function cpHtml() {
    var st = cpState();
    function toggleRow(id, label) {
      return '<label style="display:flex;align-items:center;gap:8px;font-size:.82rem;font-weight:700">' +
        '<input type="checkbox" data-step="' + id + '"' + (st.on[id] ? " checked" : "") + '> ' + label + '</label>';
    }
    return '<div class="dv-row" style="gap:14px;flex-wrap:wrap">' + toggleRow("idea", "الفكرة") + toggleRow("script", "السكريبت") + toggleRow("voice", "الصوت") + toggleRow("scenes", "المشاهد والصور") + toggleRow("pack", "الحزمة") + '</div>' +
      '<div class="dv-row"><input class="dv-in" id="cp-topic" placeholder="الموضوع / المنتج" value="' + cpEsc(st.draft.topic || "") + '">' +
      '<input class="dv-in" id="cp-aud" placeholder="لمين" value="' + cpEsc(st.draft.aud || "") + '"></div>' +
      '<div class="dv-row"><input class="dv-in" id="cp-sec" type="number" value="' + cpEsc(st.draft.sec || 30) + '" style="max-width:100px" aria-label="الثواني">' +
      '<button class="dv-btn" type="button" id="cp-go">اعمل الخط</button>' +
      '<button class="dv-btn dv-btn--g dv-btn--sm" type="button" id="cp-ai">سكريبت بالـAI (مجاني)</button></div>' +
      '<div id="cp-out"></div>' +
      '<p class="dv-hint">الفكرة والسكريبت بيتولّدوا محليًا بقواعد، أو بالـAI المجاني (Pollinations، بدون مفتاح) لو دوست الزرار. الصوت بيشتغل بصوت المتصفح العربي. صور المشاهد بتتولّد من Pollinations. الحزمة بتنزّل ZIP فيه السكريبت والمشاهد والصور.</p>';
  }
  function cpSnippets() {
    return {
      idea: "// أفكار محلية بدون أي مفتاح\nfunction ideas(topic, aud) {\n  return [\n    '«' + topic + ' مش زي أي حاجة» — الفرق اللي محدش بيقوله، وبعدها كلام لـ' + aud,\n    '«٣ غلطات بتعملها مع ' + topic + '» — عدّهم بسرعة وكل غلطة معاها الحل',\n    '«قصة عميل» — قبل وبعد ورقم واحد حقيقي، وبعدها دعوة مباشرة'\n  ];\n}",
      script: "// سكريبت مقسّم بالثواني\nconst sec = 30;\nconst beats = [\n  { at: 0, label: 'هوك', text: 'خد بالك: ' + topic + ' فيه حاجة محدش بيقولها.' },\n  { at: 3, label: 'مشكلة', text: 'لو إنت من ' + aud + '، أكيد دفعت أكتر من اللازم.' },\n  { at: Math.round(sec*0.35), label: 'حل', text: topic + ' بيحل ده في خطوة واحدة.' },\n  { at: Math.round(sec*0.85), label: 'دعوة', text: 'ابعت رسالة بكلمة عايز وأنا أرد عليك.' }\n];",
      voice: "// صوت المتصفح — عربي مصري لو الجهاز فيه\nconst u = new SpeechSynthesisUtterance(text);\nconst v = speechSynthesis.getVoices().find(x => /^ar/i.test(x.lang));\nu.voice = v || null;\nu.lang = v ? v.lang : 'ar-EG';\nSpeechSynthesis.speak(u);".replace("SpeechSynthesis.speak", "speechSynthesis.speak"),
      images: "// صورة من Pollinations — مجاني بدون مفتاح (من غير بارامترات عشان ميرجعش 402)\nconst url = 'https://image.pollinations.ai/prompt/' + encodeURIComponent(prompt);\nconst blob = await (await fetch(url)).blob();",
      pack: "// تجميع الحزمة في زيب بدون ضغط\nconst zip = cpZip([\n  { name: 'script.md', text: markdown },\n  { name: 'scenes.json', text: JSON.stringify(scenes, null, 2) },\n  { name: 'images/scene-1.jpg', bytes: new Uint8Array(await blob.arrayBuffer()) }\n]);"
    };
  }
  function cpWire(rootEl) {
    var outEl = rootEl.querySelector("#cp-out");
    var SNIP = cpSnippets();
    var data = { ideas: [], beats: [], topic: "", aud: "", scenes: [], images: [], aiUsed: false };

    rootEl.querySelectorAll("[data-step]").forEach(function (cb) {
      cb.addEventListener("change", function () {
        var s = cpState();
        s.on[cb.getAttribute("data-step")] = cb.checked;
        cpSave(s);
        render();
      });
    });

    function scenesFromBeats() {
      data.scenes = data.beats.map(function (b, i) {
        return { n: i + 1, at: b.at, label: b.label, line: b.text, prompt: (data.topic || "product") + ", " + b.label + ", " + (data.topic || "product") + " photo, clean, soft light" };
      });
    }

    function render() {
      var s = cpState();
      var html = "";
      if (s.on.idea) {
        html += '<section style="margin-bottom:12px"><b style="font-size:.86rem">١. الأفكار' + (data.aiUsed ? " (بالـAI)" : "") + '</b> <button class="dv-btn dv-btn--g dv-btn--sm" type="button" data-code="idea">انسخ الكود</button><ol style="margin:6px 0 0;padding-inline-start:18px;font-size:.82rem;line-height:1.95">' +
          data.ideas.map(function (i) { return "<li>" + cpEsc(i) + "</li>"; }).join("") + '</ol></section>';
      }
      if (s.on.script && data.beats.length) {
        html += '<section style="margin-bottom:12px"><b style="font-size:.86rem">٢. السكريبت</b> <button class="dv-btn dv-btn--g dv-btn--sm" type="button" data-code="script">انسخ الكود</button><div class="dv-scroll"><table class="dv-table"><thead><tr><th>الثانية</th><th>المقطع</th><th>الكلام</th></tr></thead><tbody>' +
          data.beats.map(function (b) { return '<tr><td>' + cpMoney(b.at) + '</td><td>' + cpEsc(b.label) + '</td><td>' + cpEsc(b.text) + '</td></tr>'; }).join("") +
          '</tbody></table></div></section>';
      }
      if (s.on.voice) {
        html += '<section style="margin-bottom:12px"><b style="font-size:.86rem">٣. الصوت</b> <button class="dv-btn dv-btn--g dv-btn--sm" type="button" data-code="voice">انسخ الكود</button>' +
          '<div class="dv-row" style="margin-top:6px"><button class="dv-btn" type="button" id="cp-speak">شغّل الصوت</button>' +
          '<button class="dv-btn dv-btn--g dv-btn--sm" type="button" id="cp-stop">وقف</button>' +
          '<span class="dv-chip" id="cp-voice-name">صوت المتصفح</span></div>' +
          '<p class="dv-hint" style="margin:6px 0 0">الصوت بيتشغّل هنا. تنزيله كملف MP3 محتاج سيرفر (مفيش مفتاح ولا استضافة عندي دلوقتي).</p></section>';
      }
      if (s.on.scenes) {
        html += '<section style="margin-bottom:12px"><b style="font-size:.86rem">٤. المشاهد والصور</b> <button class="dv-btn dv-btn--g dv-btn--sm" type="button" data-code="images">انسخ الكود</button>' +
          '<div class="dv-row" style="margin-top:6px"><button class="dv-btn" type="button" id="cp-img">اعمل صور المشاهد</button>' +
          '<span class="dv-chip" id="cp-img-state">' + (data.images.length ? cpMoney(data.images.length) + " صورة جاهزة" : "لسه") + '</span></div>' +
          '<div id="cp-img-box" class="dv-row" style="margin-top:8px;flex-wrap:wrap"></div>' +
          (data.scenes.length ? '<ol style="margin:8px 0 0;padding-inline-start:18px;font-size:.78rem;line-height:1.9;color:var(--my-muted)">' +
            data.scenes.map(function (sc) { return '<li>[' + cpMoney(sc.at) + 'ث] ' + cpEsc(sc.label) + ' — ' + cpEsc(sc.line.slice(0, 60)) + '</li>'; }).join("") + '</ol>' : '') +
          '</section>';
      }
      if (s.on.pack) {
        html += '<section><b style="font-size:.86rem">٥. الحزمة</b> <button class="dv-btn dv-btn--g dv-btn--sm" type="button" data-code="pack">انسخ الكود</button><div class="dv-row" style="margin-top:6px">' +
          '<button class="dv-btn" type="button" id="cp-pack">نزّل ZIP (سكريبت + مشاهد + صور)</button>' +
          '<span class="dv-chip" id="cp-pack-state">' + (data.images.length ? "مع " + cpMoney(data.images.length) + " صورة" : "من غير صور") + '</span></div></section>';
      }
      outEl.innerHTML = html || '<p class="dv-hint">كل الخطوات موقوفة — شغّل واحدة على الأقل من فوق.</p>';

      var sp = rootEl.querySelector("#cp-speak");
      if (sp) sp.addEventListener("click", function () {
        if (!window.speechSynthesis) { rootEl.querySelector("#cp-voice-name").textContent = "المتصفح مش بيدعم الصوت"; return; }
        speechSynthesis.cancel();
        var u = new SpeechSynthesisUtterance(data.beats.map(function (b) { return b.text; }).join(" "));
        var voices = speechSynthesis.getVoices();
        var ar = voices.filter(function (v) { return /^ar/i.test(v.lang); });
        var eg = ar.filter(function (v) { return /eg|egypt/i.test(v.lang + " " + v.name); });
        u.voice = eg[0] || ar[0] || null;
        u.lang = u.voice ? u.voice.lang : "ar-EG";
        rootEl.querySelector("#cp-voice-name").textContent = u.voice ? ("الصوت: " + u.voice.name) : "مفيش صوت عربي على الجهاز — هيستخدم الافتراضي";
        speechSynthesis.speak(u);
      });
      var stopBtn = rootEl.querySelector("#cp-stop");
      if (stopBtn) stopBtn.addEventListener("click", function () { if (window.speechSynthesis) speechSynthesis.cancel(); });

      var imgBtn = rootEl.querySelector("#cp-img");
      if (imgBtn) imgBtn.addEventListener("click", function () {
        var box = rootEl.querySelector("#cp-img-box");
        var stateEl = rootEl.querySelector("#cp-img-state");
        if (!data.scenes.length) { box.innerHTML = '<p class="dv-hint">اعمل الخط الأول.</p>'; return; }
        data.images = [];
        box.innerHTML = "";
        var todo = data.scenes.slice(0, 4);
        stateEl.textContent = "بيولّد " + cpMoney(todo.length) + " صورة…";
        function grab(url) {
          return fetch(url, { cache: "no-store" })
            .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.blob(); })
            .then(function (b) {
              if (!/^image\//.test(b.type || "") || b.size < 2000) throw new Error("الرد مش صورة");
              return b;
            });
        }
        var okCount = 0;
        stateEl.textContent = "بيولّد صورة صورة…";
        (async function () {
          for (var i = 0; i < todo.length; i += 1) {
            var sc = todo[i];
            var base = "https://image.pollinations.ai/prompt/" + encodeURIComponent(sc.prompt);
            var blob = null;
            try { blob = await grab(base); }
            catch (e1) {
              await new Promise(function (r) { setTimeout(r, 2500); });
              try { blob = await grab("https://image.pollinations.ai/prompt/" + encodeURIComponent(sc.prompt + ", variation 2, photo")); } catch (e2) { blob = null; }
            }
            if (blob) {
              okCount += 1;
              data.images.push({ name: "scene-" + (i + 1) + ".jpg", blob: blob });
              var img = document.createElement("img");
              img.src = URL.createObjectURL(blob);
              img.alt = "مشهد " + (i + 1);
              img.style.cssText = "width:46%;min-width:120px;border-radius:10px";
              box.appendChild(img);
            }
            stateEl.textContent = cpMoney(okCount) + " صورة جاهزة من " + cpMoney(todo.length) + "…";
            await new Promise(function (r) { setTimeout(r, 4500); });
          }
          stateEl.textContent = cpMoney(okCount) + " صورة جاهزة" + (okCount < todo.length ? " (فيه " + cpMoney(todo.length - okCount) + " فشلت)" : "");
        })();
      });

      outEl.querySelectorAll("[data-code]").forEach(function (b) {
        b.addEventListener("click", function () {
          var key = b.getAttribute("data-code");
          var code = SNIP[key] || "";
          if (navigator.clipboard) navigator.clipboard.writeText(code);
          b.textContent = "اتنسخ ✓";
          setTimeout(function () { b.textContent = "انسخ الكود"; }, 1500);
        });
      });

      var packBtn = rootEl.querySelector("#cp-pack");
      if (packBtn) packBtn.addEventListener("click", function () {
        var s2 = cpState();
        var md = ["# " + (data.topic || "محتوى"), "", "## الأفكار"];
        data.ideas.forEach(function (i, n) { md.push((n + 1) + ". " + i); });
        md.push("", "## السكريبت");
        data.beats.forEach(function (b) { md.push("- [" + b.at + "ث] " + b.label + ": " + b.text); });
        md.push("", "## نص السوشيال", data.beats.map(function (b) { return b.text; }).join(" "));
        var files = [
          { name: "script.md", text: md.join("\n") },
          { name: "scenes.json", text: JSON.stringify(data.scenes, null, 2) }
        ];
        var jobs = data.images.map(function (im) {
          return im.blob.arrayBuffer().then(function (buf) { files.push({ name: "images/" + im.name, bytes: new Uint8Array(buf) }); });
        });
        Promise.all(jobs).then(function () {
          var zip = cpZip(files);
          cpDownload((data.topic || "content") + ".zip", zip);
          var st = rootEl.querySelector("#cp-pack-state");
          if (st) st.textContent = "اتنزّلت · " + cpMoney(files.length) + " ملف";
        });
      });
    }

    function runLocal() {
      data.topic = rootEl.querySelector("#cp-topic").value.trim();
      data.aud = rootEl.querySelector("#cp-aud").value.trim();
      var sec = Number(rootEl.querySelector("#cp-sec").value) || 30;
      var s = cpState();
      s.draft = { topic: data.topic, aud: data.aud, sec: sec };
      cpSave(s);
      data.ideas = cpIdeas(data.topic, data.aud, "");
      data.beats = cpScript(data.topic, data.aud, sec, "");
      scenesFromBeats();
      render();
    }
    rootEl.querySelector("#cp-go").addEventListener("click", runLocal);

    rootEl.querySelector("#cp-ai").addEventListener("click", function () {
      var topic = rootEl.querySelector("#cp-topic").value.trim() || "قهوة عربية";
      var aud = rootEl.querySelector("#cp-aud").value.trim() || "الناس";
      outEl.innerHTML = '<p class="dv-hint">بيكتب بالـAI المجاني…</p>';
      var prompt = "اكتب سكريبت فيديو قصير بالعربي المصري عن " + topic + " لـ" + aud + ". خمس سطور بس: هوك، مشكلة، حل، دليل، دعوة. كل سطر في سطر لوحده من غير ترقيم.";
      fetch("https://text.pollinations.ai/" + encodeURIComponent(prompt), { cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
        .then(function (txt) {
          var lines = String(txt).split("\n").map(function (l) { return l.replace(/^[\s\-\*\d\.\)]+/, "").trim(); }).filter(function (l) { return l.length > 12; }).slice(0, 5);
          if (lines.length < 3) throw new Error("الرد مش واضح");
          data.topic = topic; data.aud = aud;
          data.ideas = [lines[0]];
          var labels = ["هوك", "مشكلة", "حل", "دليل", "دعوة"];
          var sec = Number(rootEl.querySelector("#cp-sec").value) || 30;
          data.beats = lines.map(function (l, i) { return { at: Math.round(sec * (i / Math.max(1, lines.length))), label: labels[i] || ("مقطع " + (i + 1)), text: l }; });
          data.aiUsed = true;
          scenesFromBeats();
          render();
        })
        .catch(function (e) {
          runLocal();
          outEl.insertAdjacentHTML("afterbegin", '<p class="dv-hint">الـAI مش راضي يرد (' + cpEsc(e.message) + ') — عملت السكريبت بالقواعد المحلية بداله.</p>');
        });
    });

    render();
  }

  var TOOLS = [
    { id: "pipeline", icon: "🎬", name: "خط المحتوى الكامل", desc: "فكرة ← سكريبت ← صوت ← صور ← حزمة جاهزة.", limit: "مجاني · صوت المتصفح + Pollinations", html: cpHtml, wire: cpWire },
    { id: "ad", name: "إعلان", icon: "🔥", desc: "إعلان جاهز من اسم المنتج ونقاطه.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "p", label: "المنتج" }, { id: "a", label: "لمين" }, { id: "n1", label: "نقطة ١" }, { id: "n2", label: "نقطة ٢" }, { id: "cta", label: "دعوة للخطوة" }],
      run: function (v) { return "🔥 " + (v.p || "المنتج") + "\n\nلو بتدوّر على " + (v.p || "المنتج") + "، خد بالك:\n• " + (v.n1 || "جودة تستاهل") + "\n• " + (v.n2 || "سعر مناسب") + "\n\nمناسب لـ " + (v.a || "الكل") + " — " + (v.cta || "اطلب دلوقتي") + "."; } },

    { id: "product", name: "وصف منتج", icon: "📦", desc: "وصف كامل للمنتج بصيغة بيعية.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "p", label: "المنتج" }, { id: "a", label: "لمين" }, { id: "f", label: "أهم ميزة" }, { id: "d", label: "تفاصيل إضافية", type: "textarea" }],
      run: function (v) { return (v.p || "المنتج") + "\n\nلمين: " + (v.a || "الكل") + "\nأهم حاجة: " + (v.f || "شغل نضيف") + "\nتفاصيل: " + (v.d || "خامة كويسة ومتوفرة") + "\n\nاطلبه دلوقتي ولو عندك سؤال كلّمنا."; } },

    { id: "reply", name: "رد على عميل", icon: "💬", desc: "رد مؤدب على استفسار أو شكوى.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "c", label: "اسم العميل" }, { id: "s", label: "الموضوع" }, { id: "t", label: "نوع الرد", type: "select", options: ["استفسار", "شكوى", "شكر"] }],
      run: function (v) {
        var base = "أهلاً " + (v.c || "يا فندم") + "،\n\nشكراً إنك كلّمتنا بخصوص " + (v.s || "الموضوع") + ".\n";
        if (v.t === "شكوى") base += "أنا آسف على اللي حصل، وباخد الموضوع بجدية. هشوفه بنفسي وهرد عليك بالتفاصيل النهارده.\n";
        else if (v.t === "شكر") base += "سعيد إن التجربة عجبتك — كلامك بيفرق معانا.\n";
        else base += "بخصوص استفسارك: تحت أمرك في أي تفصيلة محتاجها.\n";
        return base + "\nتحياتي،\nمستر يوسف";
      } },

    { id: "offer", name: "عرض سعر", icon: "🧾", desc: "عرض سعر مرتب بمدة صلاحية.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "p", label: "المطلوب" }, { id: "q", label: "الكمية" }, { id: "pr", label: "السعر" }, { id: "d", label: "المدة" }],
      run: function (v) { return "عرض سعر — " + (v.p || "الطلب") + "\n\nالمطلوب: " + (v.p || "-") + "\nالكمية: " + (v.q || "-") + "\nالسعر: " + (v.pr || "-") + "\nالمدة: " + (v.d || "حسب الاتفاق") + "\n\nالعرض ساري أسبوع من تاريخه."; } },

    { id: "titles", name: "عناوين", icon: "🎯", desc: "٨ صيغ عنوان من منتجك وفايدته.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "p", label: "المنتج" }, { id: "b", label: "الفايدة" }],
      run: function (v) {
        var p = v.p || "المنتج", b = v.b || "أحسن اختيار";
        return [p + " — " + b, "ليه الكل بيختار " + p + "؟", b + " في " + p + " من غير لف ودوران", p + ": " + b + " وبس",
          "أول مرة تجرب " + p + "؟ اقرأ ده", "خد " + p + " وارتاح من الحيرة", "اللي بيسأل عن " + p + " — الإجابة هنا", p + " بـ" + b + "… إمتى تجربه؟"].join("\n");
      } },

    { id: "fb", name: "منشور فيسبوك", icon: "📘", desc: "بوست قصير بنهاية واضحة.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "p", label: "الموضوع" }, { id: "n", label: "أهم نقطة" }],
      run: function (v) { return "لو بتفكر في " + (v.p || "الموضوع") + "، خليني أقولك حاجة:\n\n" + (v.n || "الفرق بيبان في التفاصيل") + ".\n\nلو عايز تعرف أكتر، ابعتلي رسالة وأنا أرد عليك بنفسي."; } },

    { id: "ig", name: "كابشن انستجرام", icon: "📸", desc: "كابشن قصير + هاشتاجات.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "p", label: "الموضوع" }, { id: "t", label: "هاشتاج أساسي" }],
      run: function (v) { var t = (v.t || "مستريوسف").replace(/^#/, ""); return (v.p || "الموضوع") + " ✨\n\nتفاصيل صغيرة بتفرق.\n\n#" + t + " #مصر #عروض #جودة"; } },

    { id: "wa", name: "رسالة واتساب", icon: "💚", desc: "رسالة متابعة قصيرة للعميل.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "c", label: "اسم العميل" }, { id: "p", label: "الموضوع" }],
      run: function (v) { return "أهلاً " + (v.c || "يا فندم") + " 👋\nبتابع معاك بخصوص " + (v.p || "طلبك") + " — تحب أجهّزلك حاجة النهارده؟"; } },

    { id: "script", name: "سكريبت فيديو ٣٠ ثانية", icon: "🎬", desc: "ثلاث مشاهد: بداية، وسط، نهاية.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "p", label: "المنتج" }, { id: "b", label: "الفايدة" }],
      run: function (v) { return "المشهد ١ (٠-٧ث): كلوز-أب على " + (v.p || "المنتج") + " — «" + (v.b || "الحل اللي بتدور عليه") + "».\nالمشهد ٢ (٧-٢٠ث): استخدام حقيقي + تفصيلتين سريعين.\nالمشهد ٣ (٢٠-٣٠ث): السعر + «ابعت رسالة دلوقتي»."; } },

    { id: "email", name: "إيميل عمل", icon: "✉️", desc: "إيميل رسمي قصير بمطلوب واضح.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "to", label: "لمين" }, { id: "s", label: "الموضوع" }, { id: "r", label: "المطلوب" }],
      run: function (v) { return "الموضوع: " + (v.s || "متابعة") + "\n\nأهلاً " + (v.to || "يا فندم") + "،\n\nبكتبلك بخصوص " + (v.s || "الموضوع") + ".\nالمطلوب: " + (v.r || "تأكيد الموعد") + ".\n\nشكراً،\nمستر يوسف"; } },

    { id: "news", name: "نشرة بريدية", icon: "📧", desc: "نشرة قصيرة بعنوان ونقطتين.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "t", label: "العنوان" }, { id: "n1", label: "نقطة ١" }, { id: "n2", label: "نقطة ٢" }],
      run: function (v) { return (v.t || "أخبار الشهر") + "\n\n• " + (v.n1 || "عرض جديد") + "\n• " + (v.n2 || "تحديث مهم") + "\n\nلو حابب تعرف أكتر، رد على الإيميل ده."; } },

    { id: "faq", name: "أسئلة شائعة", icon: "❓", desc: "٥ أسئلة وأجوبة جاهزة من موضوعك.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "p", label: "الموضوع" }],
      run: function (v) {
        var p = v.p || "الخدمة";
        return "أسئلة شائعة عن " + p + "\n\n١) إيه " + p + "؟\n" + p + " حل بسيط بيوفر وقتك.\n\n٢) بكام؟\nالسعر بيتحدد حسب الطلب — كلّمنا وهنقولك بالظبط.\n\n٣) بياخد وقت قد إيه؟\nمن يوم لأسبوع حسب الشغل.\n\n٤) في ضمان؟\nأيوه، وبنشرح التفاصيل قبل ما تدفع.\n\n٥) إزاي أبدأ؟\nابعت رسالة فيها اللي محتاجه وأنا أرد عليك.";
      } },

    { id: "policy", name: "سياسة استبدال", icon: "🔄", desc: "نص سياسة استبدال واضح.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "d", label: "عدد الأيام" }],
      run: function (v) { return "سياسة الاستبدال\n\n• الاستبدال متاح خلال " + (v.d || "٧") + " أيام من الاستلام.\n• المنتج لازم يكون بحالته الأصلية وبالفاتورة.\n• المنتجات المخصصة مش بتستبدل.\n• الاستبدال بيتم بعد مراجعة الحالة.\n\nلأي استفسار كلّمنا."; } },

    { id: "job", name: "وصف وظيفي", icon: "🧑‍💼", desc: "إعلان وظيفة بمهام وشروط.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "r", label: "الوظيفة" }, { id: "t1", label: "مهمة ١" }, { id: "t2", label: "مهمة ٢" }],
      run: function (v) { return "مطلوب: " + (v.r || "موظف") + "\n\nالمهام:\n• " + (v.t1 || "متابعة الشغل اليومي") + "\n• " + (v.t2 || "التنسيق مع الفريق") + "\n\nالشروط: التزام، أمانة، وحسن تعامل.\nللتقديم: ابعت بياناتك على رسالة فيها اسم الوظيفة."; } },

    { id: "summ", name: "تلخيص نص", icon: "📝", desc: "يلخّص نص طويل في ٥ نقاط.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "t", label: "النص", type: "textarea" }],
      run: function (v) {
        var parts = String(v.t || "").split(/(?<=[.!؟])\s+/).filter(function (s) { return s.trim().length > 25; }).slice(0, 5);
        if (!parts.length) return "الصق نص أطول وأنا ألخّصه في نقاط.";
        return "الملخص:\n" + parts.map(function (p, i) { return (i + 1) + ") " + p.trim().slice(0, 160); }).join("\n") + "\n\nالكلمات الأصلية: " + countWords(v.t);
      } },

    { id: "clean", name: "منظّف نص", icon: "🧹", desc: "مسافات وترقيم عربي مرتب.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "t", label: "النص", type: "textarea" }],
      run: function (v) { return clean(v.t) || "الصق نص الأول."; } },

    { id: "count", name: "عدّاد كلمات", icon: "🔢", desc: "كلمات وحروف وأسطر في لحظة.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "t", label: "النص", type: "textarea" }],
      run: function (v) {
        var t = String(v.t || "");
        return "الكلمات: " + countWords(t) + "\nالحروف (من غير مسافات): " + t.replace(/\s/g, "").length + "\nالأسطر: " + (t.trim() ? t.trim().split(/\n/).length : 0) + "\nوقت القراءة التقريبي: " + Math.max(1, Math.round(countWords(t) / 200)) + " دقيقة";
      } },

    { id: "seo", name: "عنوان وصفي (SEO)", icon: "🔍", desc: "عنوان ووصف مناسبين للبحث.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "p", label: "الخدمة/المنتج" }, { id: "c", label: "المدينة" }],
      run: function (v) {
        var p = v.p || "الخدمة", c = v.c || "القاهرة";
        return "العنوان: " + p + " في " + c + " — أسعار ومواعيد\nالوصف: " + p + " في " + c + " بجودة مضمونة وسعر واضح. كلّمنا دلوقتي واعرف التفاصيل.\nكلمات مفتاحية: " + p + " " + c + "، " + p + " قريب مني، أفضل " + p;
      } }
  ];

  TOOLS.push(
    { id: "numfix", name: "توحيد الأرقام", icon: "🔢", desc: "يحوّل الأرقام العربية لإنجليزية وبالعكس.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "t", label: "النص", type: "textarea" }, { id: "d", label: "الاتجاه", type: "select", options: ["عربي ← إنجليزي", "إنجليزي ← عربي"] }],
      run: function (v) {
        var map = {"٠":"0","١":"1","٢":"2","٣":"3","٤":"4","٥":"5","٦":"6","٧":"7","٨":"8","٩":"9"};
        var rev = {}; Object.keys(map).forEach(function (k) { rev[map[k]] = k; });
        var table = v.d === "إنجليزي ← عربي" ? rev : map;
        return String(v.t || "").replace(/[0-9٠-٩]/g, function (ch) { return table[ch] || ch; }) || "الصق نص فيه أرقام.";
      } },

    { id: "price", name: "حاسبة سعر وضريبة", icon: "🧮", desc: "سعر بعد الخصم والضريبة في سطر.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "p", label: "السعر" }, { id: "d", label: "خصم %" }, { id: "t", label: "ضريبة %" }],
      run: function (v) {
        var p = Number(v.p) || 0, d = Number(v.d) || 0, t = Number(v.t) || 0;
        var afterD = p - (p * d / 100), withT = afterD + (afterD * t / 100);
        return "السعر: " + p + "\nبعد خصم " + d + "%: " + afterD.toFixed(2) + "\nبعد ضريبة " + t + "%: " + withT.toFixed(2) + "\nوفّرت: " + (p - afterD).toFixed(2);
      } },

    { id: "compare", name: "مقارنة منتجين", icon: "⚖️", desc: "جدول نصي يقارن اتنين.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "a", label: "المنتج الأول" }, { id: "b", label: "المنتج التاني" }, { id: "c", label: "أهم فرق" }],
      run: function (v) { return "مقارنة سريعة\n\n" + (v.a || "الأول") + " ضد " + (v.b || "التاني") + "\n• الفرق الأساسي: " + (v.c || "السعر والجودة") + "\n• الأنسب لو عايز توفير: " + (v.a || "الأول") + "\n• الأنسب لو عايز أعلى جودة: " + (v.b || "التاني") + "\n\nالاختيار بيرجع لاستخدامك إنت."; } },

    { id: "sorry", name: "رسالة اعتذار", icon: "🙏", desc: "اعتذار مهني من غير مبالغة.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "c", label: "العميل" }, { id: "r", label: "السبب" }, { id: "f", label: "اللي هتعمله" }],
      run: function (v) { return "أهلاً " + (v.c || "يا فندم") + "،\n\nأنا آسف على " + (v.r || "اللي حصل") + ". مش هحاول أبرر، بس هقولك اللي هعمله: " + (v.f || "هصلّح الموضوع وأرجعلك بالتفاصيل") + ".\n\nشكراً لصبرك،\nمستر يوسف"; } },

    { id: "remind", name: "تذكير بموعد", icon: "⏰", desc: "رسالة تذكير قصيرة.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "c", label: "العميل" }, { id: "w", label: "الموعد" }, { id: "p", label: "المكان" }],
      run: function (v) { return "تذكير ودّي " + (v.c || "يا فندم") + " 👋\nموعدك " + (v.w || "بكرة") + " في " + (v.p || "المكان المعتاد") + ".\nلو محتاج تغيّره قولّي وأنا أظبطه."; } },

    { id: "thanks", name: "شكر بعد شراء", icon: "💚", desc: "رسالة شكر تفتح باب التقييم.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "c", label: "العميل" }, { id: "p", label: "المنتج" }],
      run: function (v) { return "شكراً " + (v.c || "يا فندم") + " 🙏\nاتمنى " + (v.p || "الطلب") + " يكون عجبك.\nلو حابب، قيّمنا بكلمة — رأيك بيساعدنا نتحسن."; } },

    { id: "review", name: "طلب تقييم", icon: "⭐", desc: "طلب تقييم على جوجل أو فيسبوك.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "c", label: "العميل" }, { id: "l", label: "اللينك" }],
      run: function (v) { return (v.c || "يا فندم") + "، لو تجربتك كانت كويسة، تقييمك بيفرق معانا جدًا:\n" + (v.l || "(حط لينك التقييم هنا)") + "\nشكراً لوقتك."; } },

    { id: "negreply", name: "رد على تعليق سلبي", icon: "🛡", desc: "رد هادي بيحفظ سمعتك.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "c", label: "الموضوع" }],
      run: function (v) { return "شكراً إنك كتبت تجربتك بخصوص " + (v.c || "الموضوع") + ".\nأنا آسف إنها مكانتش على المستوى اللي تستحقه. لو تحب، ابعتلي رسالة وأنا أحل الموضوع بنفسي.\n— مستر يوسف"; } },

    { id: "adcopy3", name: "٣ نسخ إعلان", icon: "📣", desc: "تلات زوايا مختلفة لنفس المنتج.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "p", label: "المنتج" }, { id: "b", label: "الفايدة" }],
      run: function (v) {
        var p = v.p || "المنتج", b = v.b || "الجودة";
        return "نسخة ١ (مشكلة/حل):\nبتعاني في " + p + "؟ " + b + " بتحل الموضوع.\n\nنسخة ٢ (فايدة مباشرة):\n" + p + " — " + b + " من غير تعقيد.\n\nنسخة ٣ (دليل اجتماعي):\nكتير جرّبوا " + p + " ورجعوا طلبوا تاني.";
      } },

    { id: "subject", name: "عناوين إيميل", icon: "📨", desc: "٦ عناوين تفتح الإيميل.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "t", label: "الموضوع" }],
      run: function (v) { var t = v.t || "الموضوع"; return ["سؤال سريع عن " + t, t + ": التفاصيل اللي طلبتها", "قبل ما تقرر " + t + " اقرأ ده", t + " — عرض محدود", "آخر حاجة عن " + t, "ملخص " + t + " في دقيقة"].join("\n"); } },

    { id: "catdesc", name: "وصف قسم متجر", icon: "🗂", desc: "وصف قصير لفئة أو قسم.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "c", label: "القسم" }, { id: "n", label: "أهم حاجة فيه" }],
      run: function (v) { return (v.c || "القسم") + "\n\nكل اللي محتاجه في " + (v.c || "القسم") + " في مكان واحد: " + (v.n || "أفضل اختياراتنا") + ".\nاختار اللي يناسبك واطلبه في دقيقة."; } },

    { id: "cta", name: "نصوص أزرار", icon: "🔘", desc: "١٠ نصوص زر جاهزة.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "p", label: "المنتج" }],
      run: function (v) { var p = v.p || "الطلب"; return ["اطلب " + p + " دلوقتي", "اعرف السعر", "كلّمنا على واتساب", "احجز مكانك", "جرّبه مجانًا", "شوف التفاصيل", "ابدأ دلوقتي", "اطلب عرض سعر", "احسب التكلفة", "خد استشارة"].join("\n"); } },

    { id: "interview", name: "أسئلة مقابلة", icon: "🧑‍💻", desc: "٨ أسئلة مقابلة للوظيفة.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "r", label: "الوظيفة" }],
      run: function (v) { var r = v.r || "الوظيفة"; return ["اتكلم عن نفسك في دقيقة", "ليه " + r + "؟", "إيه أصعب مشكلة قابلتك وحلّيتها إزاي؟", "إزاي بتنظّم وقتك؟", "إيه اللي بتتعلمه دلوقتي؟", "شغلت مع فريق ازاي؟", "لو اختلفت مع مديرك تعمل إيه؟", "أسئلتك ليّ؟"].map(function (q, i) { return (i + 1) + ") " + q; }).join("\n"); } },

    { id: "minutes", name: "نقاط اجتماع", icon: "📋", desc: "يحوّل كلام اجتماع لنقاط وقرارات.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "t", label: "كلام الاجتماع", type: "textarea" }],
      run: function (v) {
        var rows = String(v.t || "").split(/[\n.؟!]+/).map(function (s) { return s.trim(); }).filter(function (s) { return s.length > 8; }).slice(0, 8);
        if (!rows.length) return "الصق كلام الاجتماع وأنا أطلع النقاط.";
        return "محضر مختصر\n\n" + rows.map(function (r, i) { return (i + 1) + ") " + r; }).join("\n") + "\n\nالقرارات: " + (rows.length > 2 ? rows[0] : "لسه مفيش قرار واضح");
      } },

    { id: "planweek", name: "خطة محتوى أسبوعية", icon: "🗓", desc: "٧ أيام × فكرة جاهزة.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "p", label: "المجال" }],
      run: function (v) {
        var p = v.p || "شغلك";
        var days = ["السبت", "الأحد", "الاتنين", "الثلاثا", "الأربع", "الخميس", "الجمعة"];
        var kinds = ["فايدة سريعة عن " + p, "سؤال وجواب", "قبل/بعد", "نصيحة من تجربة", "عرض محدود", "كواليس الشغل", "ملخص الأسبوع"];
        return days.map(function (d, i) { return d + ": " + kinds[i]; }).join("\n");
      } },

    { id: "mdtable", name: "قائمة ← جدول", icon: "📊", desc: "قائمة سطور لجدول Markdown.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "t", label: "الأسطر (كل سطر: اسم | قيمة)", type: "textarea" }],
      run: function (v) {
        var rows = String(v.t || "").split(/\n/).map(function (l) { return l.split("|").map(function (c) { return c.trim(); }); }).filter(function (r) { return r.join("").trim(); });
        if (!rows.length) return "اكتب سطور بالشكل: اسم | قيمة";
        var head = rows[0], body = rows.slice(1);
        return ["| " + head.join(" | ") + " |", "| " + head.map(function () { return "---"; }).join(" | ") + " |"].concat(body.map(function (r) { return "| " + r.join(" | ") + " |"; })).join("\n");
      } },

    { id: "bullets", name: "نص ← نقاط", icon: "•", desc: "يحوّل فقرة لنقاط مرتبة.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "t", label: "النص", type: "textarea" }],
      run: function (v) {
        var parts = String(v.t || "").split(/[.؟!\n]+/).map(function (s) { return s.trim(); }).filter(function (s) { return s.length > 5; });
        return parts.length ? parts.map(function (p) { return "• " + p; }).join("\n") : "الصق فقرة وأنا أقسّمها نقاط.";
      } },

    { id: "dates", name: "توحيد التاريخ", icon: "📅", desc: "يحوّل التاريخ لصيغة موحدة.", limit: "مجاني بلا حد · محلي", daily: 0,
      fields: [{ id: "t", label: "التاريخ كما هو مكتوب" }],
      run: function (v) {
        var raw = String(v.t || "").trim();
        var d = new Date(raw.replace(/(\d+)\/(\d+)\/(\d+)/, "$3-$2-$1"));
        if (isNaN(d.getTime())) return "مش قادر أقرا التاريخ ده. اكتبه بالشكل 2026-12-31 أو 31/12/2026.";
        return "التاريخ الموحد: " + d.toISOString().slice(0, 10) + "\nاليوم: " + d.toLocaleDateString("ar-EG", { weekday: "long" });
      } },

    { id: "translate", name: "ترجمة فورية", icon: "🌍", desc: "يترجم نص عربي↔إنجليزي بمزوّد مجاني حقيقي.", limit: "مجاني: ٥٠٠٠ حرف/يوم · بدون مفتاح", daily: 0, api: true,
      fields: [
        { id: "t", label: "النص", type: "textarea", placeholder: "اكتب أو الصق النص" },
        { id: "from", label: "من", type: "select", options: ["ar", "en"] },
        { id: "to", label: "إلى", type: "select", options: ["en", "ar"] }
      ],
      run: function (v) {
        var text = String(v.t || "").trim();
        if (!text) return "اكتب نص الأول.";
        var from = v.from || "ar", to = v.to || "en";
        if (from === to) return "اختار لغتين مختلفتين.";
        var url = "https://api.mymemory.translated.net/get?q=" + encodeURIComponent(text.slice(0, 500)) + "&langpair=" + from + "|" + to;
        return fetch(url, { cache: "no-store" }).then(function (r) {
          if (!r.ok) throw new Error("المزوّد رد بـ " + r.status);
          return r.json();
        }).then(function (j) {
          var out = j && j.responseData && j.responseData.translatedText;
          if (!out) throw new Error((j && j.responseDetails) || "مفيش ترجمة راجعة");
          var left = text.length > 500 ? "\n\n(اتترجم أول ٥٠٠ حرف بس — المزوّد المجاني بحد أقصى ٥٠٠ حرف للطلب.)" : "";
          return "الترجمة:\n" + out + left + "\n\n— المصدر: MyMemory (مجاني بدون مفتاح، ٥٠٠٠ حرف في اليوم).";
        });
      } },

    { id: "speech", name: "تفريغ صوت", icon: "🎙", desc: "اتكلم وأنا أكتب اللي بتقوله نص.", limit: "مجاني · من المتصفح · بدون مفتاح", daily: 0, api: true,
      html: function () {
        return '<p class="tk-hint">دوس «ابدأ التسجيل» واتكلم — الكلام بيتحوّل نص وهو ماشي. كله من المتصفح، مفيش مفتاح ومفيش رفع لملف.</p>' +
          '<div class="tk-actions"><button class="tk-btn" type="button" id="tk-sp-start">ابدأ التسجيل</button>' +
          '<button class="tk-btn tk-btn--g" type="button" id="tk-sp-stop">وقّف</button></div>' +
          '<textarea class="tk-input tk-area" id="tk-sp-out" style="margin-top:10px" placeholder="النص هيظهر هنا…"></textarea>' +
          '<p class="tk-hint" id="tk-sp-msg">جاهز.</p>';
      },
      wire: function (rootEl) {
        var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        var out = rootEl.querySelector("#tk-sp-out");
        var msg = rootEl.querySelector("#tk-sp-msg");
        var rec = null;
        if (!SR) { msg.textContent = "المتصفح ده مش بيدعم تحويل الكلام لنص. جرّب Chrome."; return; }
        rootEl.querySelector("#tk-sp-start").addEventListener("click", function () {
          if (rec) return;
          rec = new SR();
          rec.lang = "ar-EG";
          rec.continuous = true;
          rec.interimResults = true;
          var finalText = out.value;
          rec.onresult = function (e) {
            var interim = "";
            for (var i = e.resultIndex; i < e.results.length; i++) {
              var t = e.results[i][0].transcript;
              if (e.results[i].isFinal) finalText += t + " "; else interim += t;
            }
            out.value = finalText + interim;
          };
          rec.onerror = function (e) { msg.textContent = "خطأ من المتصفح: " + (e.error || "غير معروف"); };
          rec.onend = function () { msg.textContent = "وقف التسجيل."; rec = null; };
          try { rec.start(); msg.textContent = "بسجّل… اتكلم عادي."; } catch (e) { msg.textContent = "مش قادر أبدأ: " + e.message; rec = null; }
        });
        rootEl.querySelector("#tk-sp-stop").addEventListener("click", function () {
          if (rec) { rec.stop(); msg.textContent = "وقّفت."; }
          else msg.textContent = "مفيش تسجيل شغّال.";
        });
      } },

    { id: "imagegen", name: "توليد صورة", icon: "🖼", desc: "اكتب وصف الصورة وأنا أولّدها.", limit: "مجاني · صورة كل ٤٥ ثانية · بدون مفتاح", daily: 0, api: true,
      html: function () {
        return '<div class="tk-form"><label class="tk-label">وصف الصورة<input class="tk-input" id="tk-ig-p" placeholder="مثال: جرة عسل سدر على طاولة خشب، إضاءة دافية"></label></div>' +
          '<div class="tk-actions"><button class="tk-btn" type="button" id="tk-ig-go">ولّد الصورة</button></div>' +
          '<p class="tk-hint" id="tk-ig-msg">مجاني بدون مفتاح — المزوّد بيدّي صورة واحدة كل ٤٥ ثانية، والتوليد ممكن ياخد من ثواني لنص دقيقة.</p>' +
          '<div id="tk-ig-box" style="margin-top:10px"></div>';
      },
      wire: function (rootEl) {
        var box = rootEl.querySelector("#tk-ig-box");
        var msg = rootEl.querySelector("#tk-ig-msg");
        rootEl.querySelector("#tk-ig-go").addEventListener("click", function () {
          var p = String(rootEl.querySelector("#tk-ig-p").value || "").trim();
          if (!p) { msg.textContent = "اكتب وصف الأول."; return; }
          gen(p);
        });

        function gen(p) {
          msg.textContent = "بولّد… استنى شوية (ممكن توصل لنص دقيقة).";
          var url = "https://image.pollinations.ai/prompt/" + encodeURIComponent(p.slice(0, 300)) + "?width=512&height=512&nologo=true&seed=" + Date.now();
          box.innerHTML = '<img id="tk-ig-img" alt="صورة متولدة" style="width:100%;border-radius:12px;border:1px solid var(--my-line)">' +
            '<div class="tk-actions" id="tk-ig-links" style="margin-top:8px;display:none">' +
            '<a class="tk-btn" id="tk-ig-dl" download="pollinations-image.jpg" target="_blank" rel="noopener">نزّل الصورة</a>' +
            '<a class="tk-btn tk-btn--g" id="tk-ig-open" target="_blank" rel="noopener">افتح في تاب</a></div>' +
            '<div class="tk-actions" id="tk-ig-retry-box" style="margin-top:8px;display:none">' +
            '<button class="tk-btn" type="button" id="tk-ig-retry">جرّب تاني</button></div>';
          var img = rootEl.querySelector("#tk-ig-img");
          var links = rootEl.querySelector("#tk-ig-links");
          var retryBox = rootEl.querySelector("#tk-ig-retry-box");
          var retryBtn = rootEl.querySelector("#tk-ig-retry");
          if (retryBtn) retryBtn.addEventListener("click", function () {
            var p2 = String(rootEl.querySelector("#tk-ig-p").value || "").trim();
            if (p2) gen(p2);
          });
          img.onload = function () {
            msg.textContent = "خلصت. الصورة من المزوّد المجاني (Pollinations) بدون مفتاح — تقدر تنزّلها أو تفتحها في تاب.";
            rootEl.querySelector("#tk-ig-dl").href = url;
            rootEl.querySelector("#tk-ig-open").href = url;
            links.style.display = "flex";
          };
          img.onerror = function () {
            msg.textContent = "المزوّد مردّش الصورة دلوقتي. بشوف السبب…";
            retryBox.style.display = "flex";
            fetch(url, { cache: "no-store" }).then(function (r) {
              if (r.status === 402 || r.status === 429) {
                msg.textContent = "المزوّد رافض دلوقتي (HTTP " + r.status + ") — مسموح صورة واحدة كل ٤٥ ثانية. استنى شوية ودوس «جرّب تاني».";
              } else if (r.ok) {
                msg.textContent = "الصورة اتأخرت في التحميل بس المزوّد رد. دوس «جرّب تاني» أو «افتح في تاب».";
                rootEl.querySelector("#tk-ig-open").href = url;
                links.style.display = "flex";
              } else {
                msg.textContent = "المزوّد رد بـ HTTP " + r.status + " — جرّب تاني بعد شوية.";
              }
            }).catch(function (e) {
              msg.textContent = "مش قادر أوصل للمزوّد: " + e.message + " — جرّب تاني بعد شوية.";
            });
          };
          img.src = url;
        }
      } }
  );

  /* ---------- حفظ آخر شغل لكل أداة على السيرفر ----------
     كل أداة محتوى بتحفظ اللي كتبته والنتيجة، فلو قفلت الصفحة أو
     عملت ريفريش، تفتح الأداة تلاقي شغلك زي ما هو. */
  var LAST = "content.last.";
  function lastGet(id) { try { return CoreTenant.get(LAST + id, null); } catch (e) { return null; } }
  function lastSet(id, vals, out) {
    try { CoreTenant.set(LAST + id, { v: vals || {}, out: String(out == null ? "" : out), at: new Date().toISOString() }); } catch (e) {}
  }
  function lastFill(id) {
    var s = lastGet(id);
    if (!s) return;
    Object.keys(s.v || {}).forEach(function (k) {
      var el = document.getElementById("tk-f-" + k);
      if (el && !el.value) el.value = s.v[k];
    });
    var outEl = document.getElementById("tk-out");
    if (outEl && s.out) {
      var when = "";
      try { when = new Date(s.at).toLocaleString("ar-EG-u-nu-latn", { dateStyle: "short", timeStyle: "short" }); } catch (e) {}
      outEl.textContent = s.out + (when ? "\n\n— محفوظ من " + when : "");
    }
  }
  TOOLS.forEach(function (t) {
    if (typeof t.run !== "function") return;
    var orig = t.run;
    t.run = function (v) {
      var res = orig.apply(this, arguments);
      if (res && typeof res.then === "function") {
        return res.then(function (text) { lastSet(t.id, v, text); return text; });
      }
      lastSet(t.id, v, res);
      return res;
    };
  });
  document.addEventListener("click", function (ev) {
    var el = ev.target && ev.target.closest ? ev.target.closest("[data-run]") : null;
    if (!el) return;
    var id = el.getAttribute("data-run");
    setTimeout(function () { lastFill(id); }, 60);
  }, true);

  CoreToolkit.mountPage({
    site: "content",
    title: "المحتوى Mr Youssef",
    note: "كل أداة شاشتها لوحدها، ومعاها تشغيل وإيقاف، ونسخ وحذف لصاحب الصلاحية. والليميت المجاني مكتوب على كل أداة.",
    tools: TOOLS
  });

  if (window.CoreShell) CoreShell.mount({ name: "المحتوى", logo: "../shared/logo.svg", hub: "../hub/" });
})();
