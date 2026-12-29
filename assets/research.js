/* ============================================================
   وكيل البحث: سؤال بالعربي -> مصادر حقيقية -> ملخص بالمصادر.
   ------------------------------------------------------------
   البحث عبر الوكيل على كلاودفلير (مجاني، من غير مفتاح). التلخيص
   بمفتاح الموديل اللي هو حاطه في الإعدادات (لو موجود)؛ من غيره بيعرض
   المصادر والمقتطفات زي ما هي — من غير ما يخترع أي حاجة.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;
  var store = B.store, $ = B.$ , el = B.el;

  var WORKER_DEFAULT = "https://muddy-lab-5564.yy01035336255.workers.dev";
  var SB_URL = "https://jbmhwoxrvcokvsaerlla.supabase.co";
  var SB_KEY = "sb_publishable_OSzoNao4Kz4uGyq3m-Lx3g_P4VwBqqa";
  var MODEL_GROQ = "openai/gpt-oss-120b";
  var MODEL_GOOGLE = "gemini-flash-lite-latest";

  var statusEl, resultsEl, summaryEl;
  var lastResults = [];

  function setStatus(text, kind) {
    if (!statusEl) return;
    statusEl.textContent = text || "";
    statusEl.className = "status" + (kind ? " " + kind : "");
  }

  function workerUrl() {
    var value = store.get("core.search.proxy", "") || WORKER_DEFAULT;
    return String(value || "").replace(/\/+$/, "");
  }

  function session() {
    try {
      var parsed = JSON.parse(store.get("core.sb.session", ""));
      return parsed && parsed.access_token ? parsed : null;
    } catch (e) { return null; }
  }

  function host(url) {
    try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return ""; }
  }

  async function search(query) {
    var response = await fetch(workerUrl() + "/?q=" + encodeURIComponent(query));
    if (!response.ok) throw new Error("البحث رجّع HTTP " + response.status);
    var data = await response.json();
    var list = (data && data.results) || [];
    if (!list.length) throw new Error("مفيش نتايج. جرّب صيغة تانية أو كلمات أقل.");
    return list;
  }

  function renderResults(list) {
    if (!resultsEl) return;
    resultsEl.innerHTML = "";
    list.slice(0, 8).forEach(function (item, index) {
      var row = el("div", "res-row");
      var head = el("div", "res-head");
      head.appendChild(el("span", "res-num", "[" + (index + 1) + "]"));
      var link = el("a", "res-title", item.title || item.url);
      link.href = item.url;
      link.target = "_blank";
      link.rel = "noopener";
      head.appendChild(link);
      head.appendChild(el("span", "res-host", host(item.url)));
      row.appendChild(head);
      if (item.snippet) row.appendChild(el("p", "res-snippet", String(item.snippet).slice(0, 300)));
      resultsEl.appendChild(row);
    });
  }

  async function askModel(question, list) {
    var context = list.slice(0, 6).map(function (item, index) {
      return "[" + (index + 1) + "] " + (item.title || "") + " — " + (item.url || "") + "\n" + String(item.snippet || "").slice(0, 400);
    }).join("\n\n");
    var system = [
      "انت وكيل بحث لمستر يوسف. عندك نتايج بحث حقيقية بمصادرها.",
      "اكتب ملخص قصير بالعربي المصري (٥ جمل كحد أقصى) مبني على المصادر دي بس.",
      "بعد كل جملة حط رقم المصدر بين قوسين زي [١].",
      "لو المصادر مش كفاية، قول كده بصراحة بدل ما تخمّن."
    ].join("\n");
    var user = "السؤال: " + question + "\n\nالنتايج:\n" + context;

    var groqKey = store.get("core.key.groq", "");
    if (groqKey) {
      var gctl = new AbortController();
      var gtimer = setTimeout(function () { gctl.abort(); }, 90000);
      var response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        signal: gctl.signal,
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + groqKey },
        body: JSON.stringify({ model: MODEL_GROQ, messages: [{ role: "system", content: system }, { role: "user", content: user }], temperature: 0.3, max_tokens: 700 })
      });
      clearTimeout(gtimer);
      if (!response.ok) throw new Error("Groq: HTTP " + response.status);
      var data = await response.json();
      return String((((data.choices || [])[0] || {}).message || {}).content || "").trim();
    }
    var googleKey = store.get("core.key.google", "");
    if (googleKey) {
      var ctrl = new AbortController();
      var timer = setTimeout(function () { ctrl.abort(); }, 90000);
      var g;
      try {
        g = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + MODEL_GOOGLE + ":generateContent?key=" + encodeURIComponent(googleKey), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: ctrl.signal,
          body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: user }] }], generationConfig: { temperature: 0.3 } })
        });
      } catch (error) {
        clearTimeout(timer);
        throw new Error(error && error.name === "AbortError" ? "التلخيص خد أكتر من دقيقة ونص ووقفناه — جرّب تاني." : "مش قادر أوصل للموديل (" + (error && error.message ? error.message : "شبكة") + ").");
      }
      clearTimeout(timer);
      if (!g.ok) throw new Error("Google: HTTP " + g.status);
      var gd = await g.json();
      var parts = (((gd.candidates || [])[0] || {}).content || {}).parts || [];
      return parts.map(function (p) { return p.text || ""; }).join("").trim();
    }
    throw new Error("no-key");
  }

  async function saveReport(question, summary, list) {
    var s = session();
    if (!s) throw new Error("سجّل دخولك من الإعدادات عشان التقرير يتحفظ.");
    var body = (summary ? summary + "\n\n" : "") + "المصادر:\n" + list.slice(0, 6).map(function (item, index) {
      return "[" + (index + 1) + "] " + (item.title || "") + " — " + item.url;
    }).join("\n");
    var url = String(store.get("core.sb.url", "") || SB_URL).replace(/\/+$/, "");
    var response = await fetch(url + "/rest/v1/watch_reports", {
      method: "POST",
      headers: {
        "apikey": store.get("core.sb.key", "") || SB_KEY,
        "Authorization": "Bearer " + s.access_token,
        "Content-Type": "application/json",
        "Prefer": "return=minimal"
      },
      body: JSON.stringify([{ user_id: s.user.id, title: "بحث: " + question.slice(0, 60), kind: "research", body: body }])
    });
    if (!response.ok) throw new Error("الحفظ فشل (HTTP " + response.status + ")");
  }

  async function run() {
    var input = $("res-input");
    if (!input) return;
    var question = input.value.trim();
    if (question.length < 3) { setStatus("اكتب سؤال أطول شوية.", "bad"); return; }
    setStatus("ببحث…");
    if (summaryEl) summaryEl.innerHTML = "";
    try {
      lastResults = await search(question);
      renderResults(lastResults);
      setStatus(lastResults.length + " مصدر — بلخّص…", "ok");
    } catch (error) {
      setStatus(error.message, "bad");
      return;
    }
    try {
      var summary = await askModel(question, lastResults);
      if (summaryEl) {
        summaryEl.innerHTML = "";
        var box = el("div", "kb-answer");
        summary.split("\n").forEach(function (line) { if (line.trim()) box.appendChild(el("p", "kb-line", line)); });
        summaryEl.appendChild(box);
      }
      setStatus("تم — المصادر تحت الملخص.","ok");
      try {
        await saveReport(question, summary, lastResults);
        setStatus("تم — الملخص اتحفظ في التنبيهات كمان.","ok");
      } catch (error) { /* الحفظ اختياري */ }
    } catch (error) {
      if (error.message === "no-key") {
        setStatus("المصادر جاهزة. عشان ألخّصها لي، محتاج مفتاح موديل مجاني في الإعدادات — من غيره بعرض المصادر بس.","bad");
      } else {
        setStatus("التلخيص فشل: " + error.message + " — المصادر تحت.", "bad");
      }
    }
  }

  function init() {
    statusEl = $("res-status");
    resultsEl = $("res-results");
    summaryEl = $("res-summary");
    var btn = $("res-go");
    var input = $("res-input");
    if (!btn || !input) return;
    btn.addEventListener("click", run);
    input.addEventListener("keydown", function (event) {
      if (event.key === "Enter") { event.preventDefault(); run(); }
    });
  }

  try { init(); } catch (error) { console.error("research failed", error); }

  window.CoreResearch = { search: search, run: run };
})();
