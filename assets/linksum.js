/* ============================================================
   مستر يوسف — ملخّص اللينكات (v3.49.0)
   ------------------------------------------------------------
   لينك → الصفحة تتجاب من السيرفر، تتنضّف، وتتلخّص في سطور ونقط.
   بمفتاح موديل بيلخّص بالـAI، ومن غيره بيلخّص محلياً بالكلمات
   المتكررة (ومكتوب بوضوح إنه ملخص سريع).
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var el = B.el;
  var store = B.store;

  var SITE_HOST = "https://jbmhwoxrvcokvsaerlla.supabase.co";

  function session() {
    try {
      var value = JSON.parse(store.get("core.sb.session", ""));
      return value && value.access_token ? value : null;
    } catch (error) { return null; }
  }

  /* قارئ صفحات مجاني بدون مفتاح وبدون تسجيل دخول (r.jina.ai).
     بيرجّع نص الصفحة في صيغة ماركداون، وبيشتغل من المتصفح عادي. */
  var READER = "https://r.jina.ai/";

  async function readViaReader(url) {
    var response = await fetch(READER + url, { headers: { "Accept": "text/plain" } });
    if (!response.ok) throw new Error("قارئ الصفحات المجاني رفض الطلب (HTTP " + response.status + ") — جرّب تاني بعد شوية.");
    var raw = await response.text();
    if (!raw || raw.trim().length < 40) throw new Error("الصفحة رجعت فاضية — يمكن محتاجة تسجيل دخول.");
    var title = "";
    var titleMatch = raw.match(/^Title:\s*(.+)$/m);
    if (titleMatch) title = titleMatch[1].trim();
    var body = raw;
    var cut = raw.indexOf("Markdown Content:");
    if (cut > -1) body = raw.slice(cut + "Markdown Content:".length);
    body = body
      .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/^\s*[*_`>#-]+\s*/gm, "")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/[ \t]+/g, " ")
      .trim();
    if (body.length < 60) throw new Error("الصفحة مفيهاش نص كفاية ألخّصه.");
    return { title: title, url: url, text: body, via: "reader" };
  }

  async function readFromServer(url, current) {
    var response = await fetch(SITE_HOST + "/functions/v1/readlink", {
      method: "POST",
      headers: { "Authorization": "Bearer " + current.access_token, "Content-Type": "application/json" },
      body: JSON.stringify({ url: url })
    });
    var data = await response.json().catch(function () { return null; });
    if (!response.ok) {
      var reason = data && data.error ? data.error : "HTTP " + response.status;
      throw new Error(reason);
    }
    return data || {};
  }

  async function readLink(url) {
    var current = session();
    var serverError = null;
    if (current) {
      try {
        var data = await readFromServer(url, current);
        if (data && data.text && String(data.text).length >= 60) return data;
        serverError = "not_text";
      } catch (error) {
        serverError = (error && error.message) || "server";
      }
    }
    try {
      return await readViaReader(url);
    } catch (error) {
      if (serverError === "not_text") throw new Error("اللينك ده مش صفحة نص — مش قادر ألخّصه.");
      if (!current) throw new Error((error && error.message) || "مش قادر أجيب الصفحة — جرّب لينك تاني.");
      throw new Error("مش قادر أجيب الصفحة (" + serverError + ") — و" + ((error && error.message) || "القارئ المجاني مش راد."));
    }
  }

  function splitSentences(text) {
    return String(text || "")
      .replace(/\n+/g, " ")
      .split(/(?<=[.!؟?])\s+/)
      .map(function (part) { return part.trim(); })
      .filter(function (part) { return part.length > 30; })
      // الجمل اللي مش منتهية بنقطة غالبًا عناوين أو تعليقات صور — مش كلام مفيد
      .filter(function (part) { return /[.!؟?]$/.test(part); });
  }

  var STOP = "في من على عن إلى الى مع هذا هذه ذلك التي الذي اللي كان كانت يكون تكون هو هي هم احنا انا ما لا لم لن قد كل بعض غير بين بعد قبل عند لكن أو او ثم كما حتى إذا اذا the and for that with this from have has are was were will would can could not but you your they their".split(" ");

  var NAV_WORDS = ["القائمة", "المحتويات", "بحث", "تبرع", "دخول", "إنشاء حساب", "تعديل", "مصدر", "اقرأ", "تصفح", "انتقل إلى المحتوى", "الرئيسة", "تبديل", "أخف", "ثبِّت", "المزيد", "اقرأ أيضاً", "وصلات خارجية"];

  var JUNK = ["تعدى إلى الأعلى", "طالع", "(توضيح)", "لمعلومات عن", "آخر تعديل", "جميع الحقوق", "سياسة الخصوصية", "ويكيبيديا", "تصنيف:", "استشهاد"];

  function looksLikeNav(sentence) {
    var hits = 0;
    NAV_WORDS.forEach(function (word) { if (sentence.indexOf(word) > -1) hits += 1; });
    if (hits >= 2 || /\|/.test(sentence)) return true;
    for (var i = 0; i < JUNK.length; i++) if (sentence.indexOf(JUNK[i]) > -1) return true;
    return false;
  }

  function localSummary(text) {
    var sentences = splitSentences(text).filter(function (sentence) { return !looksLikeNav(sentence); });
    var solid = sentences.filter(function (sentence) { return sentence.length >= 70; });
    if (solid.length >= 2) sentences = solid;
    if (!sentences.length) {
      // مفيش جمل منتهية بنقطة (صفحة عناوين أو تعليقات صور): ناخد أطول مقطع نصي
      var parts = String(text || "").split(/\n+/).map(function (line) { return line.trim(); })
        .filter(function (line) { return line.length > 60; })
        .sort(function (a, b) { return b.length - a.length; });
      var best = (parts[0] || String(text || "").trim()).slice(0, 280);
      return { lead: best, points: [] };
    }
    var counts = {};
    sentences.forEach(function (sentence) {
      sentence.split(/[\s،,.؛;:()"']+/).forEach(function (word) {
        var clean = word.trim().toLowerCase();
        if (clean.length < 4 || STOP.indexOf(clean) > -1) return;
        counts[clean] = (counts[clean] || 0) + 1;
      });
    });
    var scored = sentences.map(function (sentence, index) {
      var score = 0;
      sentence.split(/[\s،,.؛;:()"']+/).forEach(function (word) {
        var clean = word.trim().toLowerCase();
        score += counts[clean] || 0;
      });
      return { sentence: sentence, score: score / Math.max(6, sentence.length / 8), index: index };
    }).sort(function (a, b) { return b.score - a.score; });

    var picked = scored.slice(0, 5).sort(function (a, b) { return a.index - b.index; }).map(function (item) {
      return item.sentence.length > 220 ? item.sentence.slice(0, 217) + "…" : item.sentence;
    });
    return { lead: sentences[0].slice(0, 300), points: picked };
  }

  function render(data, summary, mode) {
    var out = $("ls-out");
    if (!out) return;
    out.innerHTML = "";
    out.hidden = false;

    var head = el("div", "ls-head");
    head.appendChild(el("div", "ls-title", data.title || "بدون عنوان"));
    head.appendChild(el("div", "ls-url", data.url || ""));
    out.appendChild(head);

    out.appendChild(el("div", "ls-lead", summary.lead || ""));

    if (summary.points && summary.points.length) {
      var list = el("ul", "ls-points");
      summary.points.forEach(function (point) {
        var item = document.createElement("li");
        item.textContent = point;
        list.appendChild(item);
      });
      out.appendChild(list);
    }

    out.appendChild(el("p", "hint", mode === "ai"
      ? "ملخص بالذكاء الاصطناعي من نص الصفحة."
      : "ملخص سريع بالكلمات المتكررة، شغال من غير تسجيل دخول ومن غير مفتاح. حط مفتاح موديل في الإعدادات وهو يلخّص بالـAI."));
  }

  function initLinkSumPanel() {
    var urlEl = $("ls-url"), runBtn = $("ls-run"), statusEl = $("ls-status");
    var outEl = $("ls-out"), actions = $("ls-actions");
    if (!urlEl || !runBtn) return;
    var last = { text: "", title: "" };

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function buildActions() {
      if (!actions) return;
      actions.hidden = false;
      actions.innerHTML = "";

      var copy = el("button","mini","انسخ الملخص");
      copy.type = "button";
      copy.addEventListener("click", function () {
        try { navigator.clipboard.writeText(last.text); setStatus("اتنسخ","ok"); }
        catch (error) { setStatus("مش قادر أنسخ.", "bad"); }
      });
      actions.appendChild(copy);

      var save = el("button","mini primary","احفظه في مكتبتك");
      save.type = "button";
      save.addEventListener("click", async function () {
        if (!window.CoreKB) { setStatus("المكتبة مش متاحة — سجّل دخولك من الإعدادات.","bad"); return; }
        try {
          await window.CoreKB.save("ملخص: " + (last.title || "لينك").slice(0, 40), last.text, "content");
          try { await window.CoreKB.index(); } catch (error) {}
          setStatus("اتحفظ في مكتبتك","ok");
        } catch (error) { setStatus("مش قادر أحفظ.", "bad"); }
      });
      actions.appendChild(save);
    }

    runBtn.addEventListener("click", async function () {
      var url = (urlEl.value || "").trim();
      if (!/^https?:\/\//i.test(url)) { setStatus("حط لينك كامل يبدأ بـ https://", "bad"); urlEl.focus(); return; }
      runBtn.disabled = true;
      setStatus("بجيب الصفحة…");
      if (outEl) outEl.hidden = true;
      if (actions) actions.hidden = true;
      try {
        var data = await readLink(url);
        if (!data.text || data.text.length < 60) {
          setStatus("الصفحة مفيهاش نص كفاية ألخّصه.", "bad");
          return;
        }
        setStatus("بلخّص…");
        var summary = null;
        var mode = "local";
        try {
          var answer = "";
          if (window.CoreBridge && window.CoreBridge.askTask) {
            answer = await window.CoreBridge.askTask("analyze",
              "لخّص الصفحة دي في جملة واحدة قصيرة + ٥ نقط أساسية بالعامية المصرية، من غير مقدمات.\n\nالعنوان: " + (data.title || "") + "\n\nالنص:\n" + String(data.text).slice(0, 6000),
              "إنت بتلخّص صفحات ويب لمستخدم عربي. رجّع: سطر واحد فيه الخلاصة، وبعده ٥ نقط كل واحدة في سطر تبدأ بـ •. من غير أي كلام زيادة.", 700);
          }
          if (answer && answer.length > 40) {
            var lines = String(answer).split("\n").map(function (line) { return line.trim(); }).filter(Boolean);
            var points = lines.filter(function (line) { return line.indexOf("•") === 0 || line.indexOf("-") === 0; })
              .map(function (line) { return line.replace(/^[•-]\s*/, ""); });
            var lead = lines.filter(function (line) { return line.indexOf("•") !== 0 && line.indexOf("-") !== 0; })[0] || lines[0] || "";
            summary = { lead: lead, points: points };
            mode = "ai";
          }
        } catch (error) { summary = null; }
        if (!summary) summary = localSummary(data.text);

        last = {
          title: data.title || "",
          text: (data.title ? data.title + "\n\n" : "") + (summary.lead || "") + "\n\n" + (summary.points || []).map(function (point) { return "• " + point; }).join("\n") + "\n\n" + (data.url || "")
        };
        render(data, summary, mode);
        buildActions();
        setStatus("تم","ok");
      } catch (error) {
        setStatus(error && error.message ? error.message : "حصلت مشكلة.", "bad");
      } finally {
        runBtn.disabled = false;
      }
    });
  }

  window.CoreLinkSum = { init: initLinkSumPanel, localSummary: localSummary };

  try { initLinkSumPanel(); } catch (error) { console.error("linksum panel failed", error); }
})();
