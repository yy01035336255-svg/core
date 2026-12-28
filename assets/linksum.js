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

  async function readLink(url) {
    var current = session();
    if (!current) throw new Error("سجّل دخولك من الإعدادات الأول عشان أقدر أجيب الصفحة.");
    var response = await fetch(SITE_HOST + "/functions/v1/readlink", {
      method: "POST",
      headers: { "Authorization": "Bearer " + current.access_token, "Content-Type": "application/json" },
      body: JSON.stringify({ url: url })
    });
    var data = await response.json().catch(function () { return null; });
    if (!response.ok) {
      var reason = data && data.error ? data.error : "HTTP " + response.status;
      if (reason ==="sign_in_required") throw new Error("الجلسة انتهت — سجّل دخولك من الإعدادات تاني.");
      if (reason === "not_text") throw new Error("اللينك ده مش صفحة نص — مش قادر ألخّصه.");
      throw new Error("مش قادر أجيب الصفحة (" + reason + ")");
    }
    return data || {};
  }

  function splitSentences(text) {
    return String(text || "")
      .replace(/\n+/g, " ")
      .split(/(?<=[.!؟?])\s+/)
      .map(function (part) { return part.trim(); })
      .filter(function (part) { return part.length > 30; });
  }

  var STOP = "في من على عن إلى الى مع هذا هذه ذلك التي الذي اللي كان كانت يكون تكون هو هي هم احنا انا ما لا لم لن قد كل بعض غير بين بعد قبل عند لكن أو او ثم كما حتى إذا اذا the and for that with this from have has are was were will would can could not but you your they their".split(" ");

  function localSummary(text) {
    var sentences = splitSentences(text);
    if (!sentences.length) {
      var fallback = String(text || "").slice(0, 400).trim();
      return { lead: fallback, points: [] };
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
      :"ملخص سريع بالكلمات المتكررة — حط مفتاح موديل في الإعدادات وهو يلخّص بالـAI."));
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
