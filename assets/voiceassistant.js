/* ============================================================
   مستر يوسف — المساعد الصوتي (v3.98.0)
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
    s = s.replace(/[^\u0600-\u06FF\u0660-\u0669a-z0-9\s]/g, " ");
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

  // أرقام عربية → إنجليزي، عشان «١٠» و«10» يبقوا زي بعض
  function enDigits(text) {
    return String(text == null ? "" : text)
      .replace(/[\u0660-\u0669]/g, function (d) { return String("\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669".indexOf(d)); })
      .replace(/[\u06F0-\u06F9]/g, function (d) { return String("\u06F0\u06F1\u06F2\u06F3\u06F4\u06F5\u06F6\u06F7\u06F8\u06F9".indexOf(d)); });
  }

  function numbersIn(text) {
    var found = enDigits(text).match(/\d+(?:[.,]\d+)?/g);
    return (found || []).map(function (n) { return Number(String(n).replace(",", ".")); });
  }

  function isoDate(offsetDays) {
    var d = new Date();
    d.setDate(d.getDate() + (offsetDays || 0));
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + m + "-" + day;
  }

  function openSection(key) {
    var btn = document.querySelector('.section-item[data-open="' + key + '"]');
    if (btn) btn.click();
    return !!btn;
  }

  function clean(text) { return enDigits(text).replace(/\s+/g, " ").trim(); }

  // «سكر ١٠ كيلو حد أدنى ٣» → اسم + كمية + وحدة + حد أدنى
  function parseStock(text) {
    var t = clean(text);
    var min = null;
    var minMatch = t.match(/حد\s*(?:ادني|ادنى|أدنى)\s*(\d+(?:[.,]\d+)?)/);
    if (minMatch) { min = Number(minMatch[1].replace(",", ".")); t = t.replace(minMatch[0], " "); }
    var qty = null, unit = "", name = t;
    var qtyMatch = t.match(/(\d+(?:[.,]\d+)?)\s*(.*)$/);
    if (qtyMatch) {
      qty = Number(qtyMatch[1].replace(",", "."));
      unit = String(qtyMatch[2] || "").trim();
      name = t.slice(0, qtyMatch.index).trim();
    }
    return { name: clean(name), qty: qty, min: min, unit: clean(unit) };
  }

  function parseCustomer(text) {
    var t = clean(text);
    var phoneMatch = t.match(/(\d[\d\s]{6,})$/);
    var phone = "", rest = t;
    if (phoneMatch) { phone = phoneMatch[1].replace(/\s/g, ""); rest = t.slice(0, phoneMatch.index).trim(); }
    return { name: clean(rest), phone: phone };
  }

  // شيل التشكيل بس، من غير ما نغيّر حروف الاسم نفسه
  function undiacritic(text) {
    return String(text || "").replace(/[\u064B-\u0652\u0670\u0640]/g, "");
  }

  function parseDebt(text) {
    var t = clean(text);
    var plain = undiacritic(t);
    var dir = /(^|\s)(ليا|ليه)(\s|$)/.test(plain) && !/(^|\s)(عليا|عليه)(\s|$)/.test(plain) ? "for" : "on";
    var nums = numbersIn(t);
    var amount = nums.length ? nums[0] : null;
    var name = undiacritic(t).replace(/\d+(?:[.,]\d+)?/g, " ").replace(/(^|\s)(عليا|عليه|ليا|ليه)(\s|$)/g, " ").replace(/\s+/g, " ").trim();
    return { name: clean(name), amount: amount, dir: dir };
  }

  function parseExpense(text) {
    var t = clean(text);
    var nums = numbersIn(t);
    var amount = nums.length ? nums[0] : null;
    var note = t.replace(/\d+(?:[.,]\d+)?/g, " ").replace(/\s+/g, " ").trim();
    return { amount: amount, note: clean(note) };
  }

  function parseReminder(text) {
    var t = undiacritic(clean(text));
    var offset = 0;
    if (/بعد\s*بكره|بعد\s*بكرة/.test(t)) offset = 2;
    else if (/بكره|بكرة/.test(t)) offset = 1;
    t = t.replace(/بعد\s*بكره|بعد\s*بكرة|بكره|بكرة|النهارده|النهاردة/g, " ");
    var hour = null;
    var hm = t.match(/الساعه\s*(\d{1,2})/) || t.match(/الساعة\s*(\d{1,2})/);
    if (hm) { hour = Number(hm[1]); t = t.replace(hm[0], " "); }
    if (hour == null) { var nums = numbersIn(t); if (nums.length) { hour = nums[0]; t = t.replace(/\d+(?:[.,]\d+)?/, " "); } }
    var title = t.replace(/\d+(?:[.,]\d+)?/g, " ").replace(/\s+/g, " ").trim();
    var time = hour == null ? "" : String(hour).padStart(2, "0") + ":00";
    return { title: clean(title), date: isoDate(offset), time: time, offset: offset };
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

    /* ---- أوامر الأقسام الجديدة (شغل على الجهاز) ---- */
    var stockMatch = text.match(/^(?:ضيف|اضف|سجل) صنف\s+(.+)$/);
    if (stockMatch) return { intent: "stock-add", arg: dropWords(original, 2), raw: dropWords(original, 2) };

    var customerMatch = text.match(/^(?:ضيف|اضف|سجل) عميل\s+(.+)$/);
    if (customerMatch) return { intent: "customer-add", arg: dropWords(original, 2), raw: dropWords(original, 2) };

    var debtMatch = text.match(/^(?:سجل|ضيف|اضف) دين\s+(.+)$/);
    if (debtMatch) return { intent: "debt-add", arg: dropWords(original, 2), raw: dropWords(original, 2) };

    var expenseMatch = text.match(/^(?:سجل|ضيف|اضف) مصروف\s+(.+)$/);
    if (expenseMatch) return { intent: "expense-add", arg: dropWords(original, 2), raw: dropWords(original, 2) };

    var reminderMatch = text.match(/^(?:فكرني|فكرنى|ذكرني)\s+(.+)$/);
    if (reminderMatch) return { intent: "reminder-add", arg: dropWords(original, 1), raw: dropWords(original, 1) };

    var shoppingMatch = text.match(/^(?:ضيف|اضف)\s+(?:للتسوق|للقايمه|للقائمه|في التسوق)\s+(.+)$/);
    if (shoppingMatch) return { intent: "shopping-add", arg: dropWords(original, 2), raw: dropWords(original, 2) };

    if (/^المخزون( ناقص| قرب يخلص)?( ايه)?$/.test(text) || /^ايه اللي ناقص في المخزون$/.test(text)) return { intent: "stock-read", arg: "", raw: "" };
    if (/^(الديون|الدفتر)( كام| ايه)?$/.test(text)) return { intent: "debt-read", arg: "", raw: "" };
    if (/^مصروف( النهارده| الشهر| كام| قد ايه)?$/.test(text)) return { intent: "expense-read", arg: "", raw: "" };
    if (/^(التقرير|تقرير|تقرير سريع)$/.test(text)) return { intent: "digest-read", arg: "", raw: "" };

    var discountMatch = text.match(/^احسب\s+(?:خصم|الخصم)\s+(.+)$/);
    if (discountMatch) return { intent: "discount-calc", arg: dropWords(original, 2), raw: dropWords(original, 2) };

    var installmentMatch = text.match(/^احسب\s+(?:قسط|القسط|اقساط|تقسيط)\s+(.+)$/);
    if (installmentMatch) return { intent: "installment-calc", arg: dropWords(original, 2), raw: dropWords(original, 2) };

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

      if (intent === "stock-add") {
        var bits = parseStock(arg);
        if (!bits.name) { reply("قول اسم الصنف بعد «ضيف صنف»."); return "no-arg"; }
        openSection("stock");
        var nEl = $("st-name"), qEl = $("st-qty"), mEl = $("st-min"), uEl = $("st-unit"), aEl = $("st-add");
        if (!nEl || !aEl) { reply("قسم المخزون مش متاح دلوقتي."); return "no-panel"; }
        nEl.value = bits.name;
        if (qEl) qEl.value = bits.qty == null ? "0" : String(bits.qty);
        if (mEl) mEl.value = bits.min == null ? "0" : String(bits.min);
        if (uEl) uEl.value = bits.unit || "";
        aEl.click();
        var stockCount = window.CoreStock ? window.CoreStock.load().length : 0;
        reply("ضفت " + bits.name + (bits.qty == null ? "" : " — " + arNum(bits.qty) + (bits.unit ? " " + bits.unit : "")) + ". عندك " + arNum(stockCount) + " صنف.");
        return "stock-added";
      }

      if (intent === "customer-add") {
        var person = parseCustomer(arg);
        if (!person.name) { reply("قول اسم العميل بعد «ضيف عميل»."); return "no-arg"; }
        openSection("customers");
        var cnEl = $("cu-name"), cpEl = $("cu-phone"), caEl = $("cu-add");
        if (!cnEl || !caEl) { reply("سجل العملاء مش متاح دلوقتي."); return "no-panel"; }
        cnEl.value = person.name;
        if (cpEl) cpEl.value = person.phone || "";
        caEl.click();
        var cuCount = window.CoreCustomers ? window.CoreCustomers.load().length : 0;
        reply("ضفت " + person.name + (person.phone ? " برقم " + arNum(person.phone) : "") + ". بقى عندك " + arNum(cuCount) + " عميل.");
        return "customer-added";
      }

      if (intent === "debt-add") {
        var debt = parseDebt(arg);
        if (!debt.name || debt.amount == null) { reply("قول الاسم والمبلغ، مثال: سجل دين عم صابر ٢٠٠ عليّا."); return "no-arg"; }
        openSection("debts");
        var dnEl = $("debt-name"), daEl = $("debt-amount"), ddEl = $("debt-dir"), dbEl = $("debt-add");
        if (!dnEl || !dbEl) { reply("دفتر الديون مش متاح دلوقتي."); return "no-panel"; }
        dnEl.value = debt.name;
        if (daEl) daEl.value = String(debt.amount);
        if (ddEl) ddEl.value = debt.dir;
        dbEl.click();
        var totalsNow = window.CoreDebts ? window.CoreDebts.totals(window.CoreDebts.load()) : { onMe: 0, forMe: 0 };
        reply("سجلت " + arNum(debt.amount) + " ج.م " + (debt.dir === "for" ? "ليّا" : "عليّا") + " على " + debt.name + ". الصافي " + (totalsNow.forMe - totalsNow.onMe >= 0 ? "ليّا " : "عليّا ") + arNum(Math.abs(totalsNow.forMe - totalsNow.onMe)) + " ج.م.");
        return "debt-added";
      }

      if (intent === "expense-add") {
        var exp = parseExpense(arg);
        if (exp.amount == null) { reply("قول المبلغ، مثال: سجل مصروف ٥٠ أكل."); return "no-arg"; }
        openSection("expenses");
        var eaEl = $("ex-amount"), enEl = $("ex-note"), exAdd = $("ex-add");
        if (!eaEl || !exAdd) { reply("سجل المصاريف مش متاح دلوقتي."); return "no-panel"; }
        eaEl.value = String(exp.amount);
        if (enEl) enEl.value = exp.note || "";
        exAdd.click();
        var expTotals = window.CoreExpenses ? window.CoreExpenses.totals(window.CoreExpenses.load()) : { day: 0, month: 0 };
        reply("سجلت " + arNum(exp.amount) + " ج.م" + (exp.note ? " على " + exp.note : "") + ". مصروف النهاردة " + arNum(expTotals.day) + " ج.م.");
        return "expense-added";
      }

      if (intent === "reminder-add") {
        var rem = parseReminder(arg);
        if (!rem.title) { reply("قول الميعاد، مثال: فكرني بكرة الساعة ٥ مقابلة المورد."); return "no-arg"; }
        openSection("reminders");
        var rtEl = $("rm-title"), rdEl = $("rm-date"), rtmEl = $("rm-time"), raEl = $("rm-add");
        if (!rtEl || !raEl) { reply("قسم المواعيد مش متاح دلوقتي."); return "no-panel"; }
        rtEl.value = rem.title;
        if (rdEl) rdEl.value = rem.date;
        if (rtmEl) rtmEl.value = rem.time || "";
        raEl.click();
        reply("فكرتك: " + rem.title + " — " + (rem.offset === 2 ? "بعد بكرة" : rem.offset === 1 ? "بكرة" : "النهاردة") + (rem.time ? " الساعة " + arNum(rem.time.slice(0, 2)) : "") + ".");
        return "reminder-added";
      }

      if (intent === "shopping-add") {
        var shop = parseStock(arg);
        if (!shop.name) { reply("قول الحاجة بعد «ضيف للتسوق»."); return "no-arg"; }
        openSection("shopping");
        var siEl = $("sl-item"), sqEl = $("sl-qty"), saEl = $("sl-add");
        if (!siEl || !saEl) { reply("قايمة التسوق مش متاحة دلوقتي."); return "no-panel"; }
        siEl.value = shop.name;
        if (sqEl) sqEl.value = shop.qty == null ? "" : String(shop.qty) + (shop.unit ? " " + shop.unit : "");
        saEl.click();
        reply("ضفت " + shop.name + " للتسوق" + (shop.qty == null ? "" : " — " + arNum(shop.qty) + (shop.unit ? " " + shop.unit : "")) + ".");
        return "shopping-added";
      }

      if (intent === "stock-read") {
        openSection("stock");
        var stockList = window.CoreStock ? window.CoreStock.load() : [];
        if (!stockList.length) { reply("المخزون فاضي — مفيش أصناف لسه."); return "stock-empty"; }
        var low = stockList.filter(function (item) { return Number(item.qty) <= Number(item.min || 0); });
        if (!low.length) { reply("المخزون تمام — كل الأصناف فوق الحد الأدنى."); return "stock-ok"; }
        reply("ناقص " + arNum(low.length) + ": " + low.slice(0, 4).map(function (item) { return item.name; }).join("، ") + ".");
        return "stock-read";
      }

      if (intent === "debt-read") {
        openSection("debts");
        if (!window.CoreDebts) { reply("دفتر الديون مش متاح دلوقتي."); return "no-panel"; }
        var dt = window.CoreDebts.totals(window.CoreDebts.load());
        if (!dt.onMe && !dt.forMe) { reply("الدفتر فاضي — مفيش ديون مسجلة."); return "debt-empty"; }
        reply("عليّا " + arNum(dt.onMe) + " ج.م، وليّا " + arNum(dt.forMe) + " ج.م. الصافي " + (dt.net >= 0 ? "ليّا " : "عليّا ") + arNum(Math.abs(dt.net)) + " ج.م.");
        return "debt-read";
      }

      if (intent === "expense-read") {
        openSection("expenses");
        if (!window.CoreExpenses) { reply("سجل المصاريف مش متاح دلوقتي."); return "no-panel"; }
        var et = window.CoreExpenses.totals(window.CoreExpenses.load());
        reply("مصروف النهاردة " + arNum(et.day) + " ج.م، والشهر كله " + arNum(et.month) + " ج.م.");
        return "expense-read";
      }

      if (intent === "digest-read") {
        openSection("digest");
        if (!window.CoreDigest) { reply("التقرير مش متاح دلوقتي."); return "no-panel"; }
        var digest = window.CoreDigest.lines(window.CoreDigest.collect());
        reply(digest.slice(0, 3).join(". "));
        return "digest-read";
      }

      if (intent === "discount-calc") {
        if (!window.CoreDiscount) { reply("حاسبة الخصم مش متاحة دلوقتي."); return "no-panel"; }
        var dNums = numbersIn(arg);
        if (dNums.length < 2) { reply("قول الخصم والسعر، مثال: احسب خصم ٢٠ على ٣٠٠."); return "no-arg"; }
        var dPercent = /في الميه|بالميه|%/ .test(arg) || dNums[0] <= 100;
        var dMode = dPercent ? "percent" : "amount";
        var dPrice = dPercent ? dNums[1] : dNums[1];
        var dValue = dNums[0];
        var dRes = window.CoreDiscount.calc(dPrice, dMode, dValue);
        openSection("discount");
        var dpEl = $("dc-price"), dvEl = $("dc-value"), dmEl = $("dc-mode"), dcEl = $("dc-calc");
        if (dpEl) dpEl.value = String(dPrice);
        if (dvEl) dvEl.value = String(dValue);
        if (dmEl) dmEl.value = dMode;
        if (dcEl) dcEl.click();
        reply("السعر بعد الخصم " + arNum(dRes.final) + " ج.م، وبتوفر " + arNum(dRes.save) + " ج.م.");
        return "discount-calc";
      }

      if (intent === "installment-calc") {
        if (!window.CoreInstallments) { reply("حاسبة الأقساط مش متاحة دلوقتي."); return "no-panel"; }
        var iNums = numbersIn(arg);
        if (iNums.length < 2) { reply("قول المبلغ وعدد الشهور، مثال: احسب قسط ١٢٠٠٠ على ١٢ شهر."); return "no-arg"; }
        var iAmount = iNums[0], iMonths = iNums[1];
        var iRate = 0;
        var rateMatch = enDigits(arg).match(/(?:فايده|فايدة|فايده)\s*(\d+(?:[.,]\d+)?)/);
        if (rateMatch) iRate = Number(rateMatch[1].replace(",", "."));
        var plan = window.CoreInstallments.plan(iAmount, 0, iMonths, iRate);
        openSection("installments");
        var iaEl = $("inst-amount"), imEl = $("inst-months"), irEl = $("inst-rate"), icEl = $("inst-calc");
        if (iaEl) iaEl.value = String(iAmount);
        if (imEl) imEl.value = String(iMonths);
        if (irEl) irEl.value = String(iRate);
        if (icEl) icEl.click();
        reply("القسط " + arNum(plan.first) + " ج.م على " + arNum(plan.months) + " شهر، والإجمالي " + arNum(plan.total) + " ج.م.");
        return "installment-calc";
      }

      if (intent === "help") {
        reply("بأعرف: افتح <قسم>، ضيف صنف <اسم وكمية>، ضيف عميل <اسم ورقم>، سجل دين <اسم ومبلغ>، سجل مصروف <مبلغ وكلام>، فكرني <ميعاد>، ضيف للتسوق <حاجة>، المخزون ناقص إيه، الديون كام، مصروف النهاردة كام، التقرير، احسب خصم <نسبة> على <سعر>، احسب قسط <مبلغ> على <شهور>، ضيف مهمة، سجل ملاحظة، استخدم مفتاح، غير الموديل، مين بيرد عليّا، ابدأ الوقت، وقّف الوقت، وامسح الشات.");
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
