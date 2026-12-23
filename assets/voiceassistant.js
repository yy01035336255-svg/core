/* ============================================================
   مستر يوسف — المساعد الصوتي (v3.60.0)
   ------------------------------------------------------------
   بتتكلم وهو بيفهم: يفتح الأقسام، يضيف مهام وملاحظات، يشغّل
   المؤقّت، ويقولك وقته. الفهم محلي على الجهاز (مطابقة أوامر)،
   والصوت من المتصفح نفسه — مفيش مفتاح ولا سيرفر.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;

  var KEY = "voice.mute.v1";
  var LANG = "ar-EG";

  function normalize(text) {
    var s = String(text == null ? "" : text).toLowerCase();
    s = s.replace(/[\u064B-\u0652\u0670\u0640]/g, "");
    s = s.replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/ؤ/g, "و").replace(/ئ/g, "ي");
    s = s.replace(/[^\u0600-\u06FFa-z0-9\s]/g, " ");
    return s.replace(/\s+/g, " ").trim();
  }

  function arNum(value) {
    return String(value).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[Number(d)]; });
  }

  function stripFillers(text) {
    return normalize(text)
      .replace(/^(يا )?مستر يوسف /, "")
      .replace(/^(من فضلك|لو سمحت) /, "")
      .trim();
  }

  /* ---------- فهم الأمر (محلي بالكامل) ---------- */
  function dropWords(raw, count) {
    var parts = String(raw || "").trim().split(/\s+/);
    return parts.slice(count).join(" ").trim();
  }

  function parseCommand(raw) {
    var original = String(raw == null ? "" : raw).trim();
    var text = stripFillers(original);
    var rawBody = original;
    // شيل نفس الكلمات اللي stripFillers شالها من الأصل
    var normFull = normalize(original);
    var dropped = normFull.length - text.length;
    if (dropped > 0) {
      var wordsOriginal = original.split(/\s+/);
      var wordsText = text.split(/\s+/);
      var remove = Math.max(0, wordsOriginal.length - wordsText.length);
      rawBody = dropWords(original, remove);
    }
    if (!text) return { intent: "empty", arg: "", raw: "" };

    var openMatch = text.match(/^(افتح|اذهب الي|روح علي|وديني علي|خدني علي|انتقل الي)\s+(.+)$/);
    if (openMatch) return { intent: "open", arg: openMatch[2].trim(), raw: dropWords(rawBody, 1) };

    var taskMatch = text.match(/^(ضيف|اضف|سجل) مهمه\s*(.+)?$/);
    if (taskMatch) return { intent: "task", arg: (taskMatch[2] || "").trim(), raw: dropWords(rawBody, 2) };

    var noteMatch = text.match(/^(سجل|اكتب|خد) ملاحظه\s*(.+)?$/);
    if (noteMatch) return { intent: "note", arg: (noteMatch[2] || "").trim(), raw: dropWords(rawBody, 2) };

    if (/^(ابدأ|ابدا|شغل) (الوقت|المؤقت|التايمر)$/.test(text) || text === "ابدأ الوقت") return { intent: "timer-start", arg: "", raw: "" };
    if (/^(وقف|اوقف|اقفل) (الوقت|المؤقت|التايمر)$/.test(text)) return { intent: "timer-stop", arg: "", raw: "" };
    if (/^(وقتي|الوقت)(\s|$)/.test(text) || /(كام|قد ايه|كم) (وقتي|الوقت)/.test(text)) return { intent: "timer-today", arg: "", raw: "" };

    if (/^(قول|قولي|اتكلم|كلمني)\s+(.+)$/.test(text)) {
      var say = text.match(/^(قول|قولي|اتكلم|كلمني)\s+(.+)$/);
      return { intent: "say", arg: say[2].trim(), raw: dropWords(rawBody, 1) };
    }

    if (/^(امسح|فضي|نضف) (الشات|المحادثه|الكلام)$/.test(text)) return { intent: "clear", arg: "", raw: "" };
    if (/^(ساعدني|مساعده|بتعرف تعمل ايه|ايه اللي تعرفه)$/.test(text)) return { intent: "help", arg: "", raw: "" };
    // تبديل المفتاح أو الموديل بالكلام
    var modelMatch = text.match(/^(?:غير|بدل|حول)\s+(?:الموديل|المودل)\s*(?:الي|ل|علي)?\s*(.+)$/)
      || text.match(/^(?:استخدم|اختار|شغل)\s+(?:موديل|الموديل)\s+(.+)$/);
    if (modelMatch) return { intent: "use-model", arg: modelMatch[1].trim(), raw: modelMatch[1].trim() };

    if (/(مين|ايه|ايهو)\s+(بيرد|شغال|المفتاح|الموديل)/.test(text) || /^المفتاح الشغال$/.test(text)) {
      return { intent: "brain-status", arg: "", raw: "" };
    }

    var keyMatch = text.match(/^(?:استخدم|فعل|شغل|بدل علي|بدل الي|حول علي|خليك علي)\s+(?:مفتاح\s+)?(.+)$/);
    if (keyMatch) return { intent: "use-key", arg: keyMatch[1].trim(), raw: keyMatch[1].trim() };

    if (/^(اسكت|اقفل الصوت|مش عايز صوت)$/.test(text)) return { intent: "mute", arg: "", raw: "" };
    if (/^(اتكلم|شغل الصوت|افتح الصوت)$/.test(text)) return { intent: "unmute", arg: "", raw: "" };

    return { intent: "unknown", arg: text, raw: rawBody };
  }

  function findSectionLabel(name) {
    var wanted = normalize(name);
    if (!wanted) return null;
    var buttons = Array.prototype.slice.call(document.querySelectorAll(".section-item[data-open]"));
    var exact = buttons.find(function (b) {
      var label = b.querySelector(".section-label");
      return label && normalize(label.textContent) === wanted;
    });
    if (exact) return exact;
    return buttons.find(function (b) {
      var label = b.querySelector(".section-label");
      var text = label ? normalize(label.textContent) : "";
      return text && (text.indexOf(wanted) > -1 || wanted.indexOf(text) > -1);
    }) || null;
  }

  function speak(text, opts) {
    var settings = opts || {};
    try {
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return false;
      if (settings.muted) return false;
      var utterance = new window.SpeechSynthesisUtterance(String(text || ""));
      utterance.lang = LANG;
      var voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
      var arabic = (voices || []).find(function (v) { return String(v.lang || "").toLowerCase().indexOf("ar") === 0; });
      if (arabic) utterance.voice = arabic;
      utterance.rate = 1;
      window.speechSynthesis.speak(utterance);
      return true;
    } catch (error) { return false; }
  }

  function hasArabicVoice() {
    try {
      var voices = window.speechSynthesis && window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
      return (voices || []).some(function (v) { return String(v.lang || "").toLowerCase().indexOf("ar") === 0; });
    } catch (error) { return false; }
  }

  function initVoicePanel() {
    var micEl = $("va-mic"), textEl = $("va-text"), sendEl = $("va-send");
    var logEl = $("va-log"), statusEl = $("va-status"), noteEl = $("va-note");
    var muteEl = $("va-mute"), clearEl = $("va-clear"), helpEl = $("va-help");
    if (!micEl || !logEl) return;

    var muted = store.get(KEY, "0") === "1";
    var listening = false;
    var recognition = null;
    var Recognition = window.SpeechRecognition || window.webkitSpeechRecognition || null;
    var heard = [];

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function addLine(who, text) {
      var row = document.createElement("div");
      row.className = "va-line va-" + who;
      var label = document.createElement("span");
      label.className = "va-who";
      label.textContent = who === "user" ? "إنت" : "المساعد";
      var body = document.createElement("span");
      body.className = "va-text";
      body.textContent = text;
      row.appendChild(label);
      row.appendChild(body);
      logEl.appendChild(row);
      logEl.scrollTop = logEl.scrollHeight;
    }

    function reply(text, opts) {
      addLine("bot", text);
      var settings = opts || {};
      if (!settings.silent && !muted) speak(text, { muted: muted });
    }

    function activeProject() {
      try {
        var raw = store.get("workspace.projects.v1", "");
        if (!raw) return null;
        var data = JSON.parse(raw);
        if (!data || !Array.isArray(data.projects) || !data.projects.length) return null;
        var found = data.projects.find(function (p) { return p.id === data.activeId; });
        return found || data.projects[0];
      } catch (error) { return null; }
    }

    function execute(parsed) {
      var intent = parsed.intent;
      var arg = parsed.arg;

      if (intent === "empty") { setStatus("مسمعتش حاجة — جرّب تاني.", "bad"); return "مسمعتش حاجة — جرّب تاني."; }

      if (intent === "open") {
        var button = findSectionLabel(arg);
        if (!button) {
          reply("مش لاقي قسم بالاسم ده. جرّب: الترجمة، الجداول، مدير الملفات، مساحة المشروع.");
          return "not-found";
        }
        button.click();
        var label = button.querySelector(".section-label");
        reply("فتحت " + (label ? label.textContent : arg) + ".");
        return "opened";
      }

      if (intent === "task") {
        arg = parsed.raw || arg;
        if (!arg) { reply("قول المهمة بعد كلمة «ضيف مهمة»."); return "no-arg"; }
        var input = $("ws-task-input"), addBtn = $("ws-task-add");
        if (!input || !addBtn) { reply("مساحة المشروع مش مفتوحة — افتحها الأول."); return "no-panel"; }
        input.value = arg;
        addBtn.click();
        reply("ضفت مهمة: " + arg);
        return "task-added";
      }

      if (intent === "note") {
        arg = parsed.raw || arg;
        if (!arg) { reply("قول الملاحظة بعد كلمة «سجل ملاحظة»."); return "no-arg"; }
        var noteInput = $("ws-note-input"), noteAdd = $("ws-note-add");
        if (!noteInput || !noteAdd) { reply("مساحة المشروع مش مفتوحة — افتحها الأول."); return "no-panel"; }
        noteInput.value = arg;
        noteAdd.click();
        reply("سجلت الملاحظة.");
        return "note-added";
      }

      if (intent === "timer-start" || intent === "timer-stop") {
        var toggle = $("tt-toggle");
        if (!toggle) { reply("تتبّع الوقت مش مفتوح — افتحه الأول."); return "no-panel"; }
        var running = toggle.textContent.indexOf("وقّف") > -1;
        if (intent === "timer-start" && running) { reply("المؤقّت شغال أصلاً."); return "already"; }
        if (intent === "timer-stop" && !running) { reply("المؤقّت مش شغال."); return "already"; }
        toggle.click();
        reply(intent === "timer-start" ? "بدأت المؤقّت." : "وقفت المؤقّت وسجلت الجلسة.");
        return intent;
      }

      if (intent === "timer-today") {
        var todayEl = $("tt-today");
        var value = todayEl ? todayEl.textContent : "";
        if (!value) { reply("افتح تتبّع الوقت الأول عشان أقدر أقرا الرقم."); return "no-panel"; }
        reply("وقتك النهاردة " + value + ".");
        return "today";
      }

      if (intent === "say") {
        arg = parsed.raw || arg;
        if (!arg) { reply("قولي أعيد إيه؟"); return "no-arg"; }
        reply(arg);
        return "said";
      }

      if (intent === "clear") {
        logEl.innerHTML = "";
        reply("مسحت الكلام.", { silent: true });
        return "cleared";
      }

      if (intent === "mute" || intent === "unmute") {
        muted = intent === "mute";
        store.set(KEY, muted ? "1" : "0");
        if (muteEl) muteEl.textContent = muted ? "🔇 الصوت مقفول" : "🔊 الصوت شغال";
        reply(muted ? "قفلت الصوت — هرد عليك كتابة." : "فتحت الصوت.", { silent: muted });
        return intent;
      }

      if (intent === "use-key") {
        if (!window.CoreKeys) { reply("لستة المفاتيح مش متاحة دلوقتي."); return "no-keys"; }
        var switched = window.CoreKeys.useSpoken(arg);
        reply(switched.message);
        return switched.ok ? "key-switched" : "no-key";
      }

      if (intent === "use-model") {
        if (!window.CoreKeys) { reply("لستة المفاتيح مش متاحة دلوقتي."); return "no-keys"; }
        var modelResult = window.CoreKeys.setModelSpoken(arg);
        reply(modelResult.message);
        return modelResult.ok ? "model-switched" : "no-model";
      }

      if (intent === "brain-status") {
        if (!window.CoreKeys) { reply("مش قادر أقرا المفاتيح دلوقتي."); return "no-keys"; }
        reply(window.CoreKeys.whoAnswers().message);
        return "brain-status";
      }

      if (intent === "help") {
        reply("بأعرف: افتح <قسم>، ضيف مهمة <كلام>، سجل ملاحظة <كلام>، استخدم مفتاح <اسم المزوّد>، غير الموديل <اسم>، مين بيرد عليّا، ابدأ الوقت، وقّف الوقت، وقتي النهاردة، وامسح الشات.");
        return "help";
      }

      reply("مش فاهم ده. جرّب: افتح الترجمة، أو ضيف مهمة اكتب المنيو، أو وقتي النهارده.");
      return "unknown";
    }

    function handleText(raw, opts) {
      var text = String(raw == null ? "" : raw).trim();
      if (!text) return null;
      if (!(opts && opts.quiet)) addLine("user", text);
      var parsed = parseCommand(text);
      var outcome = execute(parsed);
      if (textEl) textEl.value = "";
      return { parsed: parsed, outcome: outcome };
    }

    function startListening() {
      if (!Recognition) { setStatus("المتصفح ده مش بيدعم الكلام — اكتب في الصندوق وأنا هنفّذ.", "bad"); return false; }
      try {
        recognition = new Recognition();
        recognition.lang = LANG;
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;
        recognition.onresult = function (event) {
          var text = "";
          try { text = event.results[0][0].transcript || ""; } catch (error) { text = ""; }
          heard.push(text);
          handleText(text);
        };
        recognition.onerror = function (event) {
          var code = event && event.error ? event.error : "unknown";
          if (code === "not-allowed" || code === "service-not-allowed") setStatus("المتصفح مش سامح بالميكروفون — اسمح من إعدادات الموقع.", "bad");
          else if (code === "no-speech") setStatus("مسمعتش صوت — دوس تاني.", "bad");
          else setStatus("حصلت مشكلة في الاستماع: " + code, "bad");
          listening = false;
          micEl.classList.remove("va-listening");
          micEl.textContent = "🎤 اتكلم";
        };
        recognition.onend = function () {
          listening = false;
          micEl.classList.remove("va-listening");
          micEl.textContent = "🎤 اتكلم";
        };
        recognition.start();
        listening = true;
        micEl.classList.add("va-listening");
        micEl.textContent = "⏹ وقّف الاستماع";
        setStatus("بسمعك… اتكلم عادي.", "ok");
        return true;
      } catch (error) {
        setStatus("مش قادر أفتح الميكروفون.", "bad");
        return false;
      }
    }

    function stopListening() {
      try { if (recognition && recognition.stop) recognition.stop(); } catch (error) { /* مفيش */ }
      listening = false;
      micEl.classList.remove("va-listening");
      micEl.textContent = "🎤 اتكلم";
    }

    micEl.addEventListener("click", function () {
      if (listening) stopListening();
      else startListening();
    });

    if (sendEl && textEl) {
      sendEl.addEventListener("click", function () { handleText(textEl.value); });
      textEl.addEventListener("keydown", function (event) {
        if (event.key === "Enter") { event.preventDefault(); handleText(textEl.value); }
      });
    }

    if (muteEl) {
      muteEl.textContent = muted ? "🔇 الصوت مقفول" : "🔊 الصوت شغال";
      muteEl.addEventListener("click", function () {
        muted = !muted;
        store.set(KEY, muted ? "1" : "0");
        muteEl.textContent = muted ? "🔇 الصوت مقفول" : "🔊 الصوت شغال";
        setStatus(muted ? "الصوت مقفول — ردود كتابة بس." : "الصوت شغال.", "ok");
      });
    }

    if (clearEl) {
      clearEl.addEventListener("click", function () {
        logEl.innerHTML = "";
        setStatus("الشات اتمسح ✓", "ok");
      });
    }

    if (helpEl) {
      helpEl.addEventListener("click", function () { handleText("ساعدني", { quiet: true }); });
    }

    if (noteEl) {
      if (!Recognition) {
        noteEl.textContent = "المتصفح ده مش فيه تعرّف على الكلام — الصندوق اللي تحت شغال عادي ويفهم نفس الأوامر.";
        noteEl.hidden = false;
      } else if (!hasArabicVoice()) {
        noteEl.textContent = "المتصفح فيه تعرّف كلام، بس مفيش صوت عربي متثبّت على الجهاز — هفهمك وأرد عليك كتابة، وممكن تسمع لو ثبّتت صوت عربي.";
        noteEl.hidden = false;
      } else {
        noteEl.hidden = true;
      }
    }

    addLine("bot", "أهلًا — اتكلم أو اكتب. جرّب: افتح الترجمة، أو ضيف مهمة اكتب المنيو، أو وقتي النهارده.");
    setStatus(Recognition ? "دوس «اتكلم» وابدأ." : "اكتب أمرك في الصندوق — التعرّف على الكلام مش متاح هنا.", Recognition ? "" : "bad");
  }

  window.CoreVoice = {
    init: initVoicePanel,
    normalize: normalize,
    parseCommand: parseCommand,
    findSectionLabel: findSectionLabel,
    hasArabicVoice: hasArabicVoice,
    speak: speak
  };

  try { initVoicePanel(); } catch (error) { console.error("voice panel failed", error); }
})();
