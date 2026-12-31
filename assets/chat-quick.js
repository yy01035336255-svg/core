/* ============================================================
   شات المنصة — طبقة سريعة قبل app.js
   ------------------------------------------------------------
   الشات الرئيسي في /core/ كان بيعامل كل رسالة كطلب شغل: «هلا» كان
   بيرد عليها بسؤال متطلبات، وأي سؤال محتاج معلومة حديثة كان بيرد
   «مش عارف». الملف ده بيعترض الحالتين قبل ما app.js يعالجهم:
     • التحية والكلام العادي → رد قصير طبيعي.
     • «ابحث عن …» → بحث حي على worker البحث، ويرجّع نتايج بمصادرها.
   أي رسالة تانية بتسيبها لـapp.js زي ما هي (بأدواتها وتنفيذها).
   الرسايل بتتحفظ في نفس مخزن المحادثات (core.threads) بنفس الشكل،
   فأي محادثة بعدها بتلاقيها في القايمة.
   ============================================================ */
(function () {
  "use strict";

  var HOST = "https://muddy-lab-5564.yy01035336255.workers.dev";
  var THREADS = "core.threads";
  var CURRENT = "core.current";

  /* \b مش بيشتغل مع الحروف العربية في جافاسكريبت — الحد هنا صريح */
  var GREET = /^(هلا|اهلا|أهلا|مرحبا|مرحباً|سلام عليكم|سلام|هاي|hi|hello|hey|ازيك|إزيك|اخبارك|أخبارك|صباح الخير|مساء الخير|تمام|ماشي|شكرا|شكراً|تسلم)(?:\s|$)/i;
  var SEARCH = /(?:^|\s)(?:ابحث|ابحثلي|بحث|دور|دورلي|هاتلي|هات لي|عايز اعرف|عايز أعرف|اخبار|أخبار)(?:\s|$)|(?:سعر|اسعار|أسعار|اصدار|إصدار|نسخه|نسخة)\s/i;

  function norm(text) {
    return String(text || "")
      .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
      .replace(/[\u0623\u0625\u0622]/g, "\u0627")
      .replace(/\u0649/g, "\u064A")
      .replace(/\u0629/g, "\u0647")
      .replace(/[\u061F?!.,\u060C\u061B:;"']/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function kindOf(text) {
    var n = norm(text);
    if (!n) return "";
    if (n.split(" ").length <= 5 && GREET.test(n)) return "greet";
    if (SEARCH.test(n)) return "search";
    return "";
  }

  function queryOf(text) {
    return String(text || "")
      .replace(/^\s*(?:ابحثلي|ابحث|بحث|دورلي|دور|هاتلي|هات لي|عايز اعرف|عايز أعرف)\s*/i, "")
      .replace(/^\s*(?:عن|علي|على|في)\s+/i, "")
      .trim() || String(text || "").trim();
  }

  function nowIso() { return new Date().toISOString(); }

  function loadThreads() {
    try {
      var raw = localStorage.getItem(THREADS);
      var v = raw ? JSON.parse(raw) : [];
      if (typeof v === "string") v = JSON.parse(v);
      return Array.isArray(v) ? v : [];
    } catch (e) { return []; }
  }

  function currentId() {
    try { return String(localStorage.getItem(CURRENT) || ""); } catch (e) { return ""; }
  }

  function pickThread(text) {
    var id = currentId();
    var list = loadThreads();
    var found = null;
    for (var i = 0; i < list.length; i += 1) {
      if (list[i] && list[i].id === id) found = list[i];
    }
    if (!found) {
      found = { id: "t" + Date.now(), title: String(text || "محادثة").slice(0, 60), at: nowIso(), model: "", messages: [] };
      list.unshift(found);
    }
    if (!Array.isArray(found.messages)) found.messages = [];
    return { thread: found, list: list };
  }

  function save(thread, list) {
    if (!thread.messages.length) return;
    thread.at = thread.messages[thread.messages.length - 1].at;
    var others = list.filter(function (item) { return item && item.id !== thread.id; });
    others.unshift(thread);
    try { localStorage.setItem(THREADS, JSON.stringify(others)); } catch (e) {}
    try { localStorage.setItem(CURRENT, thread.id); } catch (e) {}
    document.dispatchEvent(new CustomEvent("core:threads-changed"));
  }

  function draw(thread) {
    var box = document.getElementById("answer");
    if (!box) return;
    box.innerHTML = "";
    thread.messages.forEach(function (message) {
      var row = document.createElement("div");
      row.className = "msg " + (message.role === "user" ? "me" : "bot");
      if (message.steps && message.steps.length) {
        var chips = document.createElement("div");
        chips.className = "msg-tools";
        message.steps.forEach(function (step) {
          var chip = document.createElement("span");
          chip.className = "chip";
          chip.textContent = step.tool || "خطوة";
          chips.appendChild(chip);
        });
        row.appendChild(chips);
      }
      var bubble = document.createElement("div");
      bubble.className = "bubble";
      bubble.textContent = message.content;
      row.appendChild(bubble);
      box.appendChild(row);
    });
    box.scrollTop = box.scrollHeight;
    var title = document.getElementById("chat-title");
    if (title) title.textContent = thread.title || "محادثة";
  }

  function searchWeb(query) {
    return fetch(HOST + "/search?q=" + encodeURIComponent(query) + "&max=5", { headers: { Accept: "application/json" } })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        if (!data || data.ok === false || !Array.isArray(data.results) || !data.results.length) return null;
        return data.results;
      })
      .catch(function () { return null; });
  }

  function answerText(query, results) {
    var lines = results.slice(0, 3).map(function (r) {
      var title = String((r && r.title) || "نتيجة").trim();
      var url = String((r && r.url) || "").trim();
      var snip = String((r && r.snippet) || "").replace(/\s+/g, " ").trim();
      if (snip.length > 110) snip = snip.slice(0, 110) + "…";
      return "• " + title + (snip ? " — " + snip : "") + (url ? "\n  " + url : "");
    });
    return "بحثت فعلًا عن «" + query + "» — دي أقرب النتايج:\n" + lines.join("\n") +
      "\n\nالمصادر دي من الويب دلوقتي، افتح اللينك اللي يهمك وأنا أكمّل عليه.";
  }

  function handle(text) {
    var promptEl = document.getElementById("prompt");
    var made = pickThread(text);
    made.thread.messages.push({ role: "user", content: text, at: nowIso() });
    var kind = kindOf(text);
    if (kind === "greet") {
      made.thread.messages.push({
        role: "assistant",
        content: "أهلاً يا مستر يوسف 👋 أنا معاك. عايز تعمل إيه، ولا عندك سؤال؟",
        at: nowIso()
      });
      save(made.thread, made.list);
      draw(made.thread);
      if (promptEl) { promptEl.value = ""; promptEl.style.height = "auto"; }
      return;
    }
    var query = queryOf(text);
    draw(made.thread);
    if (promptEl) { promptEl.value = ""; promptEl.style.height = "auto"; }
    var status = document.getElementById("run-status");
    if (status) status.textContent = "بيدوّر على الويب…";
    searchWeb(query).then(function (results) {
      if (status) status.textContent = "";
      made.thread.messages.push({
        role: "assistant",
        content: results ? answerText(query, results)
          : "بحثت عن «" + query + "» ومالقيتش نتايج واضحة دلوقتي. جرّب صيغة تانية وأنا أدوّر تاني.",
        at: nowIso(),
        steps: results ? [{ tool: "بحث في الويب", ok: true }] : null
      });
      made.thread.model = made.thread.model || "بحث حي";
      save(made.thread, made.list);
      draw(made.thread);
    });
  }

  function intercept(event) {
    var promptEl = document.getElementById("prompt");
    if (!promptEl) return false;
    var text = String(promptEl.value || "").trim();
    if (!kindOf(text)) return false;
    event.preventDefault();
    event.stopImmediatePropagation();
    handle(text);
    return true;
  }

  document.addEventListener("click", function (event) {
    var target = event.target;
    var button = target && target.closest ? target.closest("#run") : null;
    if (!button) return;
    intercept(event);
  }, true);

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Enter" || event.shiftKey) return;
    var promptEl = document.getElementById("prompt");
    if (!promptEl || event.target !== promptEl) return;
    intercept(event);
  }, true);
})();
