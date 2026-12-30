(function () {
  "use strict";
  var STEPS = [
    { id: "ask", name: "١. الأمر" },
    { id: "file", name: "٢. الملف (اختياري)" },
    { id: "run", name: "٣. النتيجة" }
  ];
  var state = { step: "ask", command: "", fileName: "", fileText: "", fileFacts: "", result: "", seconds: 0, local: true };

  function esc(v) {
    return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function money(n) { return (Number(n) || 0).toLocaleString("ar-EG", { maximumFractionDigits: 1 }); }
  function fmtSize(bytes) {
    var b = Number(bytes) || 0;
    if (b < 1024) return money(b) + " بايت";
    if (b < 1048576) return money(b / 1024) + " كيلو";
    return money(b / 1048576) + " ميجا";
  }

  /* ---------- قراءة الملفات في المتصفح ---------- */
  async function inflate(bytes) {
    if (typeof DecompressionStream === "undefined") return null;
    var formats = ["deflate", "deflate-raw"];
    for (var i = 0; i < formats.length; i += 1) {
      try {
        var ds = new DecompressionStream(formats[i]);
        var stream = new Blob([bytes]).stream().pipeThrough(ds);
        var buf = await new Response(stream).arrayBuffer();
        return new Uint8Array(buf);
      } catch (e) { /* جرّب الصيغة التانية */ }
    }
    return null;
  }

  function zipEntries(bytes) {
    var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var out = [];
    for (var i = 0; i < bytes.length - 4; i += 1) {
      if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x03 && bytes[i + 3] === 0x04) {
        var method = view.getUint16(i + 8, true);
        var compSize = view.getUint32(i + 18, true);
        var nameLen = view.getUint16(i + 26, true);
        var extraLen = view.getUint16(i + 28, true);
        var nameStart = i + 30 + extraLen;
        var name = new TextDecoder("utf-8").decode(bytes.subarray(nameStart, nameStart + nameLen));
        var dataStart = nameStart + nameLen;
        if (name) out.push({ name: name, method: method, compSize: compSize, dataStart: dataStart });
        if (nameLen) i = dataStart - 1;
      }
    }
    return out;
  }

  async function zipRead(bytes) {
    var entries = zipEntries(bytes);
    var names = entries.map(function (e) { return e.name; });
    var texts = [];
    var wanted = entries.filter(function (e) { return /\.(txt|csv|md|json|html?)$/i.test(e.name); }).slice(0, 5);
    for (var i = 0; i < wanted.length; i += 1) {
      var entry = wanted[i];
      var raw = bytes.subarray(entry.dataStart, entry.dataStart + entry.compSize);
      var body = "";
      if (entry.method === 0) body = new TextDecoder("utf-8").decode(raw);
      else {
        var inflated = await inflate(raw);
        if (inflated) body = new TextDecoder("utf-8").decode(inflated);
      }
      body = body.replace(/\r/g, "").trim();
      if (body) texts.push("[" + entry.name + "]\n" + body.slice(0, 1200));
    }
    return { names: names, text: texts.join("\n\n") };
  }

  async function pdfText(bytes) {
    var lib = window.pdfjsLib || (typeof pdfjsLib !== "undefined" ? pdfjsLib : null);
    if (lib) {
      try {
        if (lib.GlobalWorkerOptions && !lib.GlobalWorkerOptions.workerSrc) {
          lib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
        }
        var doc = await lib.getDocument({ data: bytes.slice(0), isEvalSupported: false }).promise;
        var out = [];
        var pages = Math.min(doc.numPages, 20);
        for (var p = 1; p <= pages; p += 1) {
          var page = await doc.getPage(p);
          var content = await page.getTextContent();
          var line = content.items.map(function (it) { return it.str || ""; }).join(" ").replace(/\s+/g, " ").trim();
          if (line) out.push(line);
        }
        return { text: out.join("\n").trim(), pages: doc.numPages, engine: "pdf.js" };
      } catch (e) { /* هنحاول الطريقة الاحتياطية */ }
    }
    var raw = new TextDecoder("latin1").decode(bytes);
    var countMatch = raw.match(/\/Count\s+(\d+)/);
    var pages2 = countMatch ? parseInt(countMatch[1], 10) : (raw.match(/\/Type\s*\/Page[^s]/g) || []).length;
    return { text: "", pages: pages2 || 0, engine: "fallback" };
  }

  async function readFile(file) {
    var name = file.name || "ملف";
    var type = (file.type || "").toLowerCase();
    var facts = name + " — " + fmtSize(file.size);
    try {
      if (/\.zip$/i.test(name) || type.indexOf("zip") >= 0) {
        var zbuf = new Uint8Array(await file.arrayBuffer());
        var pack = await zipRead(zbuf);
        state.fileText = "ملفات داخل الـ ZIP:\n" + pack.names.join("\n") + (pack.text ? "\n\n" + pack.text : "");
        state.fileFacts = facts + " — " + pack.names.length + " ملف جواه: " + pack.names.slice(0, 6).join(" · ") +
          (pack.text ? " (وقريت محتوى " + (pack.text.split("[").length - 1) + " ملف نصي)" : "");
        return;
      }
      if (/\.pdf$/i.test(name) || type.indexOf("pdf") >= 0) {
        var pbuf = new Uint8Array(await file.arrayBuffer());
        var info = await pdfText(pbuf);
        state.fileText = info.text;
        var words = info.text ? info.text.split(/\s+/).filter(Boolean).length : 0;
        state.fileFacts = facts + (info.pages ? " — " + info.pages + " صفحة" : "") +
          (words ? "، ونص مقروء: " + words + " كلمة" : "، ومفيش طبقة نص جواه (ملف مصوّر/سكانر)");
        state.needsOcr = !words;
        return;
      }
      if (/^(text\/|application\/(json|csv|xml))/.test(type) || /\.(txt|csv|md|json|html?)$/i.test(name)) {
        var txt = await file.text();
        state.fileText = txt.slice(0, 20000);
        state.fileFacts = facts + " — " + txt.split(/\s+/).filter(Boolean).length + " كلمة";
        return;
      }
      state.fileText = "";
      state.fileFacts = facts + " — نوع مش مقروء كنص، هشتغل على بيانات الملف الأساسية.";
    } catch (e) {
      state.fileText = "";
      state.fileFacts = facts + " — مقدرتش أقرا الملف.";
    }
  }

  async function readLink(url) {
    var response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error("اللينك رجّع " + response.status);
    var blob = await response.blob();
    var name = decodeURIComponent((url.split("?")[0].split("/").pop()) || "ملف");
    await readFile(new File([blob], name, { type: blob.type }));
  }

  /* ---------- التنفيذ ---------- */
  function localResult() {
   var cmd = (state.command || "").trim();
   var topic = cmd.replace(/^(اعمل|اكتب|جهّز|حضّر|لخّص|سجّل)\s*(لي|لى|لنا)?\s*/, "").trim() || cmd || "الطلب";
   var L = [];
   L.push("الطلب: " + cmd);
   L.push("");
   var week = ["السبت", "الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"];
   if (/خطة محتوى|خطة أسبوعية|محتوى أسبوع|خطة/.test(cmd)) {
     L.push("خطة محتوى أسبوعية عن: " + topic);
     L.push("");
     var ideas = ["تعريف سريع بالمشكلة اللي بتحلها", "المنتج/الخدمة بالتفصيل مع السعر", "رأي عميل حقيقي", "وراء الكواليس", "نصيحة سريعة للمتابع", "عرض محدود", "سؤال للجمهور"];
     week.forEach(function (d, i) { L.push("• " + d + ": " + ideas[i]); });
     L.push("");
     L.push("كل بوست: هوك في أول سطر + فايدة واحدة + دعوة واضحة.");
   } else if (/إعلان|اعلان|بوست|كابشن/.test(cmd)) {
     L.push("٣ نسخ إعلان عن: " + topic);
     L.push("");
     L.push("١) مشكلة/حل: «" + topic + " — اللي كنت بتدوّر عليه.» اكتب المشكلة اللي بتواجه العميل، وبعدها الحل في سطر، واختم بدعوة للتواصل.");
     L.push("");
     L.push("٢) فايدة مباشرة: «" + topic + " في وقت أقل.» أهم فايدة واحدة برقم لو ينفع، وبعدها دعوة للتجربة.");
     L.push("");
     L.push("٣) دليل اجتماعي: «عملاء بيجربوا " + topic + " ويرجعوا تاني.» اقتبس رأي عميل حقيقي، وبعدها دعوة للطلب.");
   } else if (/وصف منتج|وصف/.test(cmd)) {
     L.push("وصف منتج: " + topic);
     L.push("");
     L.push("سطر تعريفي: " + topic + " — [إيه هو في جملة].");
     L.push("لمين: [العميل المستهدف].");
     L.push("المميزات: • [ميزة ١] • [ميزة ٢] • [ميزة ٣].");
     L.push("القيمة: [السعر] مقابل [الفايدة الأساسية].");
     L.push("دعوة: اطلبه دلوقتي و[الفايدة].");
   } else if (/إيميل|ايميل|رسالة/.test(cmd)) {
     L.push("مسودة إيميل: " + topic);
     L.push("");
     L.push("الموضوع: " + topic);
     L.push("أهلاً [الاسم]،");
     L.push("");
     L.push("بكتبلك بخصوص " + topic + ". [سطر واحد يوضح المطلوب].");
     L.push("");
     L.push("لو محتاج تفاصيل أكتر، رد على الإيميل ده وأنا أبعتلك.");
     L.push("");
     L.push("شكرًا،");
     L.push("[اسمك]");
   } else if (/تلخيص|لخّص|ملخص/.test(cmd)) {
     var src = state.fileText || cmd;
     var parts = src.split(/[.!؟\n]+/).filter(function (s) { return s.trim().length > 15; }).slice(0, 5);
     L.push("ملخص: " + topic);
     L.push("");
     if (parts.length) parts.forEach(function (p, i) { L.push((i + 1) + ") " + p.trim().slice(0, 140)); });
     else L.push("مفيش نص كفاية ألخّصه — اكتب النص في الأمر أو ارفع ملف.");
   } else if (/سعر|تكلفة|ضريبة|حساب/.test(cmd)) {
     var nums = (cmd.match(/[0-9٠-٩]+(?:[.,][0-9٠-٩]+)?/g) || []).map(function (n) {
       return Number(n.replace(/[٠-٩]/g, function (d) { return String("٠١٢٣٤٥٦٧٨٩".indexOf(d)); }).replace(",", "."));
     }).filter(function (n) { return !isNaN(n); });
     L.push("حساب: " + topic);
     L.push("");
     if (nums.length >= 2) {
       var sum = nums.reduce(function (a, b) { return a + b; }, 0);
       L.push("الأرقام: " + nums.join(" + "));
       L.push("المجموع: " + sum.toFixed(2));
       L.push("لو فيه ضريبة ١٤٪: " + (sum * 1.14).toFixed(2));
     } else {
       L.push("اكتب الأرقام في الأمر (مثال: احسب ٥٠٠ + ٣٠٠) وأنا أحسبها.");
     }
   } else {
     L.push("مش متأكد إيه المطلوب بالظبط، فمش هألف نتيجة من عندي.");
     L.push("");
     L.push("أقدر أنفّذ محليًا وبدون مفتاح: خطة محتوى أسبوعية · إعلان/بوست · وصف منتج · إيميل · تلخيص نص · حساب أرقام.");
     L.push("اكتب الطلب أوضح، مثال: «اعمل خطة محتوى أسبوعية لمتجر حلويات».");
   }
   if (state.fileFacts) {
     L.push("");
     L.push("الملف اللي معاك: " + state.fileFacts);
     if (state.fileText) {
       L.push("أول سطور من الملف:");
       state.fileText.split(/\n+/).filter(Boolean).slice(0, 4).forEach(function (x) { L.push("• " + x.slice(0, 110)); });
     }
   }
   L.push("");
   L.push("— تنفيذ محلي بقواعد، بدون مفتاح. لو عايز صياغة بالموديل، ضيف مفتاح Groq من صفحة الإيجنت.");
   return L.join("\n");
 }

 function pickProvider() {
    if (!window.CoreKeys) return null;
    var rows = CoreKeys.list().filter(function (r) { return r.routable; });
    if (!rows.length) return null;
    var models = window.CoreAgent ? CoreAgent.models() : {};
    var order = [models.build].concat(rows.map(function (r) { return r.id; }));
    for (var i = 0; i < order.length; i += 1) {
      var id = order[i];
      if (!id || id === "local") continue;
      if (rows.some(function (r) { return r.id === id; })) return id;
    }
    return null;
  }

  async function runWork() {
    var started = Date.now();
    var provider = pickProvider();
    var system = "أنت مساعد تنفيذي بالعربي المصري. بتاخد طلب المستخدم وأي ملف معاه، وترجّع النتيجة النهائية جاهزة للاستخدام: مختصرة، عملية، وبالعربي. مفيش مقدمات.";
    var prompt = "الطلب: " + state.command;
    if (state.fileFacts) prompt += "\n\nبيانات الملف: " + state.fileFacts;
    if (state.fileText) prompt += "\n\nمحتوى الملف:\n" + state.fileText.slice(0, 6000);
    var out = "";
    state.local = true;
    if (provider && window.CoreAgent) {
      try {
        var res = await CoreAgent.askModel(provider, prompt, system);
        if (res && res.ok && res.text) { out = res.text; state.local = false; }
      } catch (e) { out = ""; }
    }
    if (!out) out = localResult();
    state.result = out;
    state.seconds = Math.max(1, Math.round((Date.now() - started) / 1000));
    state.step = "run";
    render();
  }

  /* ---------- الواجهة ---------- */
  function stepsBar() {
    var back = state.step === "ask" ? "" : '<button class="fd-btn fd-btn--g fd-btn--sm" type="button" id="fd-back">→ رجوع</button>';
    return '<div class="fd-steps">' + back + STEPS.map(function (s) {
      var cls = state.step === s.id ? " fd-step--on" : (STEPS.findIndex(function (x) { return x.id === state.step; }) > STEPS.findIndex(function (x) { return x.id === s.id; }) ? " fd-step--done" : "");
      return '<span class="fd-step' + cls + '">' + s.name + "</span>";
    }).join("") + "</div>";
  }

  function panelAsk() {
    return '<section class="fd-card"><p class="fd-q">إيه اللي عايزه؟ اكتب الأمر بالبلدي وأنا أنفّذه.</p>' +
      '<textarea class="fd-area" id="fd-cmd" placeholder="مثال: جهّز لي ملخص لفاتورة العميل وطلبات الدفع">' + esc(state.command) + '</textarea>' +
      '<div class="fd-row"><button class="fd-btn" type="button" id="fd-next">التالي</button></div>' +
      '<p class="fd-facts" id="fd-cmd-msg"></p>' +
      '<details class="fd-key"><summary>عندك مفتاح؟ (اختياري — بيخلّي التنفيذ بالموديل)</summary>' +
      '<div class="fd-row"><input class="fd-in" id="fd-key" type="password" autocomplete="off" spellcheck="false" placeholder="الصق أي مفتاح — وأنا أعرف هو بتاع مين">' +
      '<button class="fd-btn fd-btn--g" type="button" id="fd-key-go">تعرّف عليه</button></div>' +
      '<p class="fd-facts" id="fd-key-msg">التعرّف على جهازك من غير أي إرسال. المفتاح بيفضل في الصفحة دي بس.</p></details>' +
      '<p class="fd-hint">مفيش خانات ولا مزوّدين — إنت بتكتب، وأنا بقرر.</p></section>';
  }

  function panelFile() {
    return '<section class="fd-card"><p class="fd-q">عندك ملف أبعته؟ (اختياري)</p>' +
      '<input class="fd-in" id="fd-file" type="file" accept=".pdf,.zip,.txt,.csv,.md,.json,.html">' +
      '<div class="fd-row"><input class="fd-in" id="fd-link" placeholder="أو الصق لينك ملف (PDF/ZIP)" style="flex:1;min-width:200px"><button class="fd-btn fd-btn--g" type="button" id="fd-link-go">هات الملف</button></div>' +
      '<p class="fd-facts" id="fd-facts">' + (state.fileFacts ? "✔ " + esc(state.fileFacts) : "مفيش ملف لسه.") + '</p>' +
      '<div class="fd-row"><button class="fd-btn" type="button" id="fd-run">نفّذ</button>' +
      '<button class="fd-btn fd-btn--g" type="button" id="fd-skip">نفّذ من غير ملف</button></div></section>';
  }

  function panelRun() {
    return '<section class="fd-card"><p class="fd-q">النتيجة <span class="fd-chip">خلص في ' + money(state.seconds) + ' ثانية</span>' +
      '<span class="fd-chip' + (state.local ? " fd-chip--bad" : "") + '">' + (state.local ? "تنفيذ محلي" : "بالموديل") + '</span></p>' +
      '<div class="fd-out" id="fd-out">' + esc(state.result) + '</div>' +
      '<div class="fd-row"><button class="fd-btn" type="button" id="fd-download">نزّل النتيجة</button>' +
      '<button class="fd-btn fd-btn--g" type="button" id="fd-copy">انسخ</button>' +
      '<button class="fd-btn fd-btn--g" type="button" id="fd-again">طلب جديد</button></div>' +
      (state.local ? '<p class="fd-hint">النتيجة دي اتعملت محليًا من غير موديل. لما تضيف مفتاح مجاني من صفحة الإيجنت، نفس الطلب هيتنفّذ بالموديل.</p>' : "") +
      '</section>';
  }

  function render() {
    document.getElementById("fd-steps").innerHTML = stepsBar();
    var host = document.getElementById("fd-panels");
    host.innerHTML = state.step === "ask" ? panelAsk() : (state.step === "file" ? panelFile() : panelRun());
    wire();
  }

  function wire() {
    var backBtn = document.getElementById("fd-back");
    if (backBtn) backBtn.addEventListener("click", function () {
      state.step = state.step === "run" ? "file" : "ask";
      render();
    });
    var next = document.getElementById("fd-next");
    if (next) next.addEventListener("click", function () {
      var value = document.getElementById("fd-cmd").value.trim();
      if (!value) {
        var fld = document.getElementById("fd-cmd");
        fld.focus();
        var msgEl = document.getElementById("fd-cmd-msg");
        if (msgEl) msgEl.textContent = "اكتب الأمر الأول — مثال: اعمل خطة محتوى أسبوعية لمتجر حلويات.";
        return;
      }
      var clearMsg = document.getElementById("fd-cmd-msg");
      if (clearMsg) clearMsg.textContent = "";
      state.command = value;
      state.step = "file";
      render();
    });
    var keyGo = document.getElementById("fd-key-go");
    if (keyGo) keyGo.addEventListener("click", function () {
      var input = document.getElementById("fd-key");
      var msg = document.getElementById("fd-key-msg");
      var key = input.value.trim();
      if (!key) { msg.textContent = "الصق المفتاح الأول."; return; }
      var res = CoreKeys.detect(key);
      if (!res.ok) {
        if (res.kind === "ambiguous") {
          msg.textContent = res.reason + " ";
          var pick = document.createElement("span");
          pick.id = "fd-key-pick";
          res.candidates.forEach(function (c) {
            var b = document.createElement("button");
            b.className = "fd-btn fd-btn--g";
            b.type = "button";
            b.textContent = c.label;
            b.addEventListener("click", function () {
              var saved = CoreKeys.save(key, { provider: c.id });
              msg.textContent = saved.ok ? ("اتحفظ " + saved.entry.label + " في الذاكرة — التنفيذ هيبقى بالموديل.") : saved.reason;
              input.value = "";
            });
            pick.appendChild(b);
          });
          msg.appendChild(pick);
          return;
        }
        msg.textContent = res.kind === "forbidden" ? ("مش هحفظ المفتاح ده: " + res.reason) : res.reason;
        return;
      }
      var saved2 = CoreKeys.save(key, res);
      msg.textContent = saved2.ok
        ? ("المفتاح ده بتاع " + res.label + " — اتحفظ في الذاكرة، والتنفيذ هيبقى بالموديل." + (res.routable ? "" : " (مش مزوّد نماذج — اتحفظ للمعرفة بس)"))
        : saved2.reason;
      input.value = "";
    });

    var fileInput = document.getElementById("fd-file");
    if (fileInput) fileInput.addEventListener("change", async function () {
      var file = this.files && this.files[0];
      if (!file) return;
      await readFile(file);
      state.fileName = file.name;
      document.getElementById("fd-facts").textContent = "✔ " + state.fileFacts;
    });
    var linkGo = document.getElementById("fd-link-go");
    if (linkGo) linkGo.addEventListener("click", async function () {
      var url = document.getElementById("fd-link").value.trim();
      if (!url) return;
      var facts = document.getElementById("fd-facts");
      facts.textContent = "بجيب الملف…";
      try { await readLink(url); facts.textContent = "✔ " + state.fileFacts; }
      catch (e) { facts.textContent = "مقدرتش أجيب اللينك: " + e.message; }
    });
    var run = document.getElementById("fd-run");
    if (run) run.addEventListener("click", function () { run.disabled = true; runWork(); });
    var skip = document.getElementById("fd-skip");
    if (skip) skip.addEventListener("click", function () { skip.disabled = true; runWork(); });
    var again = document.getElementById("fd-again");
    if (again) again.addEventListener("click", function () {
      state = { step: "ask", command: "", fileName: "", fileText: "", fileFacts: "", result: "", seconds: 0, local: true };
      render();
    });
    var copy = document.getElementById("fd-copy");
    if (copy) copy.addEventListener("click", function () {
      var text = (document.getElementById("fd-out") || {}).textContent || "";
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text);
    });
    var download = document.getElementById("fd-download");
    if (download) download.addEventListener("click", function () {
      var blob = new Blob([state.result], { type: "text/plain;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "نتيجة-" + new Date().toISOString().slice(0, 10) + ".txt";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
    });
  }

  render();
  if (window.CoreShell) CoreShell.mount({ name: "الباب الواحد", logo: "../shared/logo.svg", hub: "../hub/" });
})();
