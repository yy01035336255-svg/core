/* ============================================================
   مستر يوسف — المساعد الصوتي (v3.99.0)
   ------------------------------------------------------------
   بتتكلم وهو بيفهم: يفتح الأقسام، يضيف مهام وملاحظات، يشغّل
   المؤقّت، ويقولك وقته.
   طبقتين فهم: (١) عقل الموديل في modelbrain.js — لو فيه مفتاح
   محفوظ في الإعدادات بيفهم الكلام الحر؛ (٢) الفهم المحلي هنا — مطابقة
   أوامر على الجهاز، بيشتغل من غير مفتاح ومن غير نت ودايمًا موجود
   كخطة احتياطية. الصوت من المتصفح نفسه.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;

  var KEY = "voice.mute.v1";
  var LANG = "ar-EG-u-nu-latn";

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

  /* فتح قسم من المساعد — لو القسم مش من دور اللي داخل، بنقولها له صريحة
     بدل ما ندوس على حاجة السيرفر هيرفضها بعدين. (الرفض الحقيقي على السيرفر) */
  function roleBlocked(key) {
    var roles = window.CoreRoles;
    if (!roles || !roles.can) return false;
    if (roles.can(key)) return false;
    var name = key;
    try {
      var item = document.querySelector('.section-item[data-open="' + key + '"]');
      if (item) name = (item.textContent || "").trim().slice(0, 40) || key;
    } catch (e) {}
    return { name: name };
  }

  function openSection(key) {
    var blocked = roleBlocked(key);
    if (blocked) {
      try {
        reply("الشاشة «" + blocked.name + "» مش متاحة لدورك الحالي (" + (window.CoreRoles.label(window.CoreRoles.current()) || "بدون دور") + "). مش هحاول أفتحها وأقولك إني فتحتها — اطلب من الأدمن يرفع دورك لو محتاجها.");
      } catch (e) {}
      return false;
    }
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

  // مين بيفهم دلوقتي: عقل الموديل ولا الفهم المحلي — بنقولها صريحة في نفس القسم
  function brainLine() {
    var brain = window.CoreModelBrain;
    if (!brain) return "الإعدادات فهم محلي على الجهاز: أوامر جاهزة بس — من غير مفتاح ومن غير نت.";
    var info = brain.enabled() ? brain.savedKey() : null;
    if (info) {
      var name = String(info.provider || "المزوّد");
      if (name === "openrouter_free") name = "OpenRouter";
      return "عقل الموديل شغال على"+ name +"— بيفهم أي كلام حر. جملتك بتتبعت للمزوّد صاحب المفتاح بس، ومحليًا مفيش حاجة بتتخزن.";
    }
    return "الإعدادات فهم محلي على الجهاز: أوامر جاهزة بس (من غير مفتاح ومن غير نت). عشان يفهم أي كلام حر، حط مفتاح مجاني في الإعدادات.";
  }

  var panelInited = false;

  function initVoicePanel() {
    if (panelInited) return;
    panelInited = true;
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

    // صفوف المخزون — بنلاقي الصنف بالاسم وبندوس + أو − زي ما إيدك بتعمل بالظبط
    function findStockRow(name) {
      var wanted = normalize(name);
      if (!wanted) return null;
      var rows = Array.prototype.slice.call(document.querySelectorAll("#st-list .price-row"));
      var exact = rows.filter(function (row) {
        var label = row.querySelector(".price-name");
        return label && normalize(label.textContent) === wanted;
      })[0];
      if (exact) return exact;
      return rows.filter(function (row) {
        var label = row.querySelector(".price-name");
        var text = label ? normalize(label.textContent) : "";
        return text && (text.indexOf(wanted) > -1 || wanted.indexOf(text) > -1);
      })[0] || null;
    }

    function stockQtyOf(name) {
      if (!window.CoreStock) return null;
      var wanted = normalize(name);
      var item = window.CoreStock.load().filter(function (row) { return normalize(row.name) === wanted; })[0];
      return item ? item : null;
    }

    function adjustStock(name, delta) {
      if (!window.CoreStock) return { ok: false, message: "المخزون مش متاح دلوقتي." };
      if (!delta) return { ok: false, message: "الكمية لازم تكون أكبر من صفر." };
      if (!findStockRow(name)) return { ok: false, message: "مش لاقي «" + name + "» في المخزون — ضيفه الأول." };
      var sign = delta < 0 ? "−" : "+";
      var steps = Math.abs(delta);
      for (var i = 0; i < steps; i++) {
        var row = findStockRow(name);
        if (!row) break;
        var button = Array.prototype.slice.call(row.querySelectorAll("button")).filter(function (b) {
          return String(b.textContent || "").trim() === sign;
        })[0];
        if (!button) break;
        button.click();
      }
      var item = stockQtyOf(name);
      var unit = item && item.unit ? " " + item.unit : "";
      var left = item ? item.qty : "?";
      return {
        ok: true,
        message: (delta < 0 ? "خصمت " : "ضفت ") + arNum(steps) + " من " + name + " — باقي " + arNum(left) + unit + "."
      };
    }

    function execute(parsed) {
      var intent = parsed.intent;
      var arg = parsed.arg;
      var F = parsed.fields || null;
      if (F && F.text) arg = F.text;
      if (F && F.section) arg = F.section;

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
        if (muteEl) muteEl.textContent = muted ?"الصوت مقفول":"الصوت شغال";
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
        var bits = F || parseStock(arg);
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

      if (intent === "stock-out" || intent === "stock-in") {
        var move = F || parseStock(arg);
        if (!move.name || move.qty == null) { reply("قول الصنف والكمية، مثال: بعت ٣ كيلو كنافة."); return "no-arg"; }
        openSection("stock");
        var moved = adjustStock(move.name, intent === "stock-out" ? -Math.round(move.qty) : Math.round(move.qty));
        reply(moved.message);
        return moved.ok ? intent : "no-stock";
      }

      if (intent === "customer-add") {
        var person = F || parseCustomer(arg);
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
        var debt = F || parseDebt(arg);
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
        var exp = F || parseExpense(arg);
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
        var rem = F || parseReminder(arg);
        if (F) {
          rem.offset = rem.date === isoDate(2) ? 2 : rem.date === isoDate(1) ? 1 : rem.date === isoDate(0) ? 0 : -1;
        }
        if (!rem.title) { reply("قول الميعاد، مثال: فكرني بكرة الساعة ٥ مقابلة المورد."); return "no-arg"; }
        openSection("reminders");
        var rtEl = $("rm-title"), rdEl = $("rm-date"), rtmEl = $("rm-time"), raEl = $("rm-add");
        if (!rtEl || !raEl) { reply("قسم المواعيد مش متاح دلوقتي."); return "no-panel"; }
        rtEl.value = rem.title;
        if (rdEl) rdEl.value = rem.date;
        if (rtmEl) rtmEl.value = rem.time || "";
        raEl.click();
        reply("فكرتك: " + rem.title + " — " + (rem.offset === 2 ? "بعد بكرة" : rem.offset === 1 ? "بكرة" : rem.offset === 0 ? "النهاردة" : rem.date) + (rem.time ? " الساعة " + arNum(rem.time.slice(0, 2)) : "") + ".");
        return "reminder-added";
      }

      if (intent === "shopping-add") {
        var shop = F || parseStock(arg);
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
        var dMode, dPrice, dValue;
        if (F && F.price != null && F.value != null) {
          dPrice = F.price;
          dValue = F.value;
          dMode = F.mode === "amount" ? "amount" : "percent";
        } else {
          if (dNums.length < 2) { reply("قول الخصم والسعر، مثال: احسب خصم ٢٠ على ٣٠٠."); return "no-arg"; }
          var dPercent = /في الميه|بالميه|%/ .test(arg) || dNums[0] <= 100;
          dMode = dPercent ? "percent" : "amount";
          dPrice = dNums[1];
          dValue = dNums[0];
        }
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
        var iAmount, iMonths, iRate = 0;
        if (F && F.amount != null && F.months != null) {
          iAmount = F.amount;
          iMonths = F.months;
          if (F.rate != null) iRate = F.rate;
        } else {
          if (iNums.length < 2) { reply("قول المبلغ وعدد الشهور، مثال: احسب قسط ١٢٠٠٠ على ١٢ شهر."); return "no-arg"; }
          iAmount = iNums[0];
          iMonths = iNums[1];
          var rateMatch = enDigits(arg).match(/(?:فايده|فايدة|فايده)\s*(\d+(?:[.,]\d+)?)/);
          if (rateMatch) iRate = Number(rateMatch[1].replace(",", "."));
        }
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
        try { if (window.CoreVAHelp && window.CoreVAHelp.show) window.CoreVAHelp.show(); } catch (e) {}
        var helpText = "بأعرف: افتح <قسم>، ضيف صنف <اسم وكمية>، ضيف عميل <اسم ورقم>، سجل دين <اسم ومبلغ>، سجل مصروف <مبلغ وكلام>، فكرني <ميعاد>، ضيف للتسوق <حاجة>، المخزون ناقص إيه، الديون كام، مصروف النهاردة كام، التقرير، احسب خصم <نسبة> على <سعر>، احسب قسط <مبلغ> على <شهور>، ضيف مهمة، سجل ملاحظة، استخدم مفتاح، غير الموديل، مين بيرد عليّا، ابدأ الوقت، وقّف الوقت، وامسح الشات.";
        if (window.CoreModelBrain && window.CoreModelBrain.enabled()) {
          helpText += " وفيه عقل موديل شغال: قول أي حاجة عادي — «بعت ٣ كيلو كنافة لعم أحمد وخدت منه ٢٠٠ ولسه عليه ٥٠» — وأنا أفهمها وأنفّذها.";
        } else {
          helpText += "عشان أفهم كلام حر مش أوامر، حط مفتاح مجاني في الإعدادات — والكلام المحلي شغال زي ما هو.";
        }
        reply(helpText);
        return "help";
      }

      reply("مش فاهم ده. جرّب: افتح الترجمة، أو ضيف مهمة اكتب المنيو، أو وقتي النهارده.");
      return "unknown";
    }

    // الفهم المحلي — الخطة الاحتياطية اللي بتشتغل دايمًا (من غير مفتاح ومن غير نت)
    function runLocal(text) {
      var parsed = parseCommand(text);
      var outcome = execute(parsed);
      return { parsed: parsed, outcome: outcome, engine: "local" };
    }

    function shortReason(message) {
      var m = String(message || "");
      if (/مفتاح/.test(m)) return "مفيش مفتاح محفوظ";
      if (/نت|اتصال|network|fetch/i.test(m)) return "مفيش نت";
      if (/401|403|مرفوض|unauthor/i.test(m)) return "المفتاح مرفوض";
      if (/JSON/.test(m)) return "رد غريب";
      if (/429|حد/.test(m)) return "الحد خلص";
      return "الموديل مش راح";
    }

    // سبب عادي ومفهوم لفشل أداة — من غير أي تفاصيل تقنية
    function toolReason(error) {
      var code = error && error.code;
      var status = error && error.status;
      if (status === 401 || status === 403) return "المفتاح مرفوض";
      if (status === 429) return "الحد خلص";
      if (status) return "المزوّد رفض (" + status + ")";
      if (code === "no-key") return "مفيش مفتاح للأداة";
      if (code === "wrong-domain") return "الدومين مش مسموح";
      if (code === "off") return "الأداة متقفلة";
      if (code === "paid-off") return "الأداة مدفوعة والسماح بالمدفوع مقفول";
      if (code === "network") return "مفيش نت";
      if (code === "no-tool") return "الأداة مش موجودة";
      return "مش راضية ترد";
    }

    // الأدوات: بتتنادى بس لما كلامه يطلبها، والمفتاح بيروح لدومين الأداة بس.
    // ولو الأداة مش ردت أو مش مسموح، مفيش تنفيذ أعمى — بنرجع للفهم المحلي بقول صريح.
    function runToolCalls(calls, original) {
      var T = window.CoreTools;
      var used = [];
      if (!T || !T.call) {
        setStatus("الأدوات مش متاحة دلوقتي — نفّذت بالفهم المحلي.", "bad");
        runLocal(original);
        return Promise.resolve({ used: used, fellBack: true });
      }
      var chain = Promise.resolve();
      calls.slice(0, 2).forEach(function (call) {
        chain = chain.then(function () {
          var fields = (call && call.fields) || {};
          var tool = T.find(fields.tool) || (T.findByName ? T.findByName(fields.tool) : null);
          if (!tool) {
            setStatus("أداة مش معروفة — نفّذت بالفهم المحلي.", "bad");
            runLocal(original);
            return null;
          }
          var label = tool.name || "الأداة";
          setStatus("بسأل"+ label +"…","ok");
          return T.call(tool.id, fields.query || original).then(function (out) {
            used.push(tool.id);
            setStatus(""+ label +"ردّت","ok");
            reply((out && out.text) || "الأداة مردّتش بحاجة مفهومة.");
            return out;
          }, function (error) {
            var why = toolReason(error);
            setStatus("أداة " + label + " مش ردت (" + why + ") — نفّذت بالفهم المحلي.", "bad");
            reply("أداة " + label + " مش ردت (" + why + ") — هفهمها محليًا.");
            runLocal(original);
            return null;
          });
        });
      });
      return chain.then(function () { return { used: used }; });
    }

    function handleText(raw, opts) {
      var text = String(raw == null ? "" : raw).trim();
      if (!text) return null;
      if (!(opts && opts.quiet)) addLine("user", text);
      if (textEl) textEl.value = "";

      var brain = window.CoreModelBrain;
      if (brain && brain.enabled()) {
        setStatus("بيفهم كلامك…","ok");
        return brain.understand(text).then(function (plan) {
          var actions = (plan && plan.actions) || [];
          var toolCalls = actions.filter(function (action) { return action && action.intent === "tool-call"; });
          var direct = actions.filter(function (action) { return !action || action.intent !== "tool-call"; });
          if (!actions.length) {
            if (plan && plan.say) {
              setStatus("الموديل رد — مش أمر.","");
              reply(plan.say);
              return { engine: "model", outcome: "said" };
            }
            return runLocal(text);
          }
          if (direct.length) {
            setStatus("الموديل فهم — نفّذت " + arNum(direct.length) + (direct.length === 1 ? " أمر." : " أوامر."), "ok");
            direct.forEach(function (action) { execute(action); });
          }
          if (!toolCalls.length) return { engine: "model", outcome: "done", actions: direct };
          return runToolCalls(toolCalls, text).then(function (result) {
            return { engine: "model", outcome: "done", actions: direct.concat((result && result.used) || []) };
          });
        }).catch(function (error) {
          setStatus("الموديل مش راح (" + shortReason(error && error.message) + ") — نفّذت بالفهم المحلي.", "bad");
          return runLocal(text);
        });
      }

      setStatus("الإعدادات فهم محلي — من غير مفتاح.","");
      return runLocal(text);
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
          micEl.textContent = "اتكلم";
        };
        recognition.onend = function () {
          listening = false;
          micEl.classList.remove("va-listening");
          micEl.textContent = "اتكلم";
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
      micEl.textContent = "اتكلم";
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
      muteEl.textContent = muted ?"الصوت مقفول":"الصوت شغال";
      muteEl.addEventListener("click", function () {
        muted = !muted;
        store.set(KEY, muted ? "1" : "0");
        muteEl.textContent = muted ?"الصوت مقفول":"الصوت شغال";
        setStatus(muted ? "الصوت مقفول — ردود كتابة بس." : "الصوت شغال.", "ok");
      });
    }

    if (clearEl) {
      clearEl.addEventListener("click", function () {
        logEl.innerHTML = "";
        setStatus("الشات اتمسح","ok");
      });
    }

    if (helpEl) {
      helpEl.addEventListener("click", function () { handleText("ساعدني", { quiet: true }); });
    }

    if (noteEl) {
      var lines = [brainLine()];
      if (!Recognition) {
        lines.push("المتصفح ده مش فيه تعرّف على الكلام — الصندوق اللي تحت شغال عادي ويفهم نفس الأوامر.");
      } else if (!hasArabicVoice()) {
        lines.push("المتصفح فيه تعرّف كلام، بس مفيش صوت عربي متثبّت على الجهاز — هفهمك وأرد عليك كتابة، وممكن تسمع لو ثبّتت صوت عربي.");
      }
      noteEl.textContent = lines.join(" ");
      noteEl.hidden = false;
      // المفاتيح بتتحمّل بعدنا، فبنعيد السطر بعد ما الصفحة تستقر
      setTimeout(function () {
        try {
          if (!window.CoreModelBrain) return;
          noteEl.textContent = [brainLine()].concat(lines.slice(1)).join(" ");
        } catch (error) { /* مفيش */ }
      }, 1500);
    }

    addLine("bot", window.CoreModelBrain && window.CoreModelBrain.enabled()
      ? "أهلًا — اتكلم عادي، هفهم كلامك. جرّب: «بعت ٣ كيلو كنافة لعم أحمد وخدت منه ٢٠٠ ولسه عليه ٥٠»."
      :"أهلًا — اتكلم أو اكتب. جرّب: افتح الترجمة، أو ضيف مهمة اكتب المنيو، أو وقتي النهارده. (فهم الكلام الحر محتاج مفتاح مجاني في الإعدادات.)");
    setStatus(Recognition ? "دوس «اتكلم» وابدأ." : "اكتب أمرك في الصندوق — التعرّف على الكلام مش متاح هنا.", Recognition ? "" : "bad");
  }

  // شبكة المساعد (الشيت اللي بيطلع من تحت): بنوصلها هنا كمان، عشان تشتغل
  // حتى لو ملف التطبيق نادى init قبل ما الملف ده يتحمّل.
  function wireSheet() {
    var sheet = $("va-sheet"), fab = $("va-fab"), openBtn = $("va-open-here"), closeBtn = $("va-close");
    function open() {
      if (!sheet) return false;
      sheet.hidden = false;
      if (fab) fab.setAttribute("aria-expanded", "true");
      document.body.classList.add("va-sheet-open");
      return true;
    }
    function close() {
      if (!sheet) return false;
      sheet.hidden = true;
      if (fab) fab.setAttribute("aria-expanded", "false");
      document.body.classList.remove("va-sheet-open");
      return true;
    }
    if (fab && !fab.dataset.vaBound) { fab.dataset.vaBound = "1"; fab.addEventListener("click", open); }
    // تاب «المساعد» في القايمة بيفتح الشيت كمان (تفويض — التاب بيتعاد رسمه مع كل فتح)
    if (!document.documentElement.dataset.vaTabBound) {
      document.documentElement.dataset.vaTabBound = "1";
      document.addEventListener("click", function (event) {
        var node = event.target && event.target.closest ? event.target.closest("#va-tab") : null;
        if (node) setTimeout(open, 80);
      }, true);
    }
    if (openBtn && !openBtn.dataset.vaBound) { openBtn.dataset.vaBound = "1"; openBtn.addEventListener("click", open); }
    if (closeBtn && !closeBtn.dataset.vaBound) { closeBtn.dataset.vaBound = "1"; closeBtn.addEventListener("click", close); }
    if (sheet && !sheet.dataset.vaBound) {
      sheet.dataset.vaBound = "1";
      sheet.addEventListener("click", function (event) { if (event.target === sheet) close(); });
      document.addEventListener("keydown", function (event) { if (event.key === "Escape") close(); });
    }
    window.CoreVoiceOpen = open;
    window.CoreVoiceClose = close;
    return !!(fab && sheet);
  }

  window.CoreVoice = Object.assign({}, window.CoreVoice || {}, {
    init: initVoicePanel,
    wireSheet: wireSheet,
    normalize: normalize,
    parseCommand: parseCommand,
    findSectionLabel: findSectionLabel,
    hasArabicVoice: hasArabicVoice,
    speak: speak
  });

  try { initVoicePanel(); } catch (error) { console.error("voice panel failed", error); }
  try { wireSheet(); } catch (error) { console.error("voice sheet wiring failed", error); }
})();
