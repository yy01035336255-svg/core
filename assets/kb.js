/* ============================================================
   مستر يوسف — مكتبة المعرفة
   ------------------------------------------------------------
   بتحفظ نصوصك في سوبابيز (kb_docs + kb_chunks)، وبتقطّعها، وبتدور
   فيها بالمتجهات (pgvector). النداءات للموديل بتتعمل من المتصفح بمفتاح
   Google اللي في ⚙️ (Google AI Studio) — المفتاح بيفضل في المتصفح
   ومش بيتكتب في الريبو.

   من غير مفتاح: الحفظ والتقطيع والبحث بالكلمات شغالين، والجزء اللي
   محتاج موديل بيقولك بالعربي إنه محتاج مفتاح.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var store = B.store;
  var $ = B.$;
  var el = B.el;

  var SB_URL = "https://jbmhwoxrvcokvsaerlla.supabase.co";
  var SB_KEY = "sb_publishable_OSzoNao4Kz4uGyq3m-Lx3g_P4VwBqqa";
  var CHUNK_CHARS = 700;
  var CHUNK_OVERLAP = 100;

  // ---------------------------------------------------------------- سوبابيز
  function sbConfig() {
    return {
      url: String(store.get("core.sb.url", "") || SB_URL).replace(/\/+$/, ""),
      key: store.get("core.sb.key", "") || SB_KEY
    };
  }

  function sbSession() {
    try {
      var parsed = JSON.parse(store.get("core.sb.session", ""));
      return parsed && parsed.access_token ? parsed : null;
    } catch (e) { return null; }
  }

  function sbUser() {
    var session = sbSession();
    return session && session.user ? session.user : null;
  }

  async function sbRest(path, options) {
    var config = sbConfig();
    var session = sbSession();
    if (!session) throw new Error("سجّل دخولك من ⚙️ الأول.");
    var headers = Object.assign({
      "apikey": config.key,
      "Authorization": "Bearer " + session.access_token,
      "Content-Type": "application/json"
    }, (options && options.headers) || {});
    var response = await fetch(config.url + path, {
      method: (options && options.method) || "GET",
      headers: headers,
      body: options && options.body ? JSON.stringify(options.body) : undefined
    });
    var text = "";
    try { text = await response.text(); } catch (e) {}
    var data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    if (!response.ok) {
      throw new Error((data && (data.message || data.msg || data.hint)) || ("HTTP " + response.status));
    }
    return data;
  }

  // ---------------------------------------------------------------- التقطيع
  function splitText(text) {
    var clean = String(text || "").replace(/\r/g, "").replace(/[ \t]+/g, " ").trim();
    if (!clean) return [];
    var parts = [];
    var paragraphs = clean.split(/\n{2,}/);
    var buffer = "";
    paragraphs.forEach(function (paragraph) {
      var piece = paragraph.trim();
      if (!piece) return;
      if ((buffer + "\n\n" + piece).length <= CHUNK_CHARS) {
        buffer = buffer ? buffer + "\n\n" + piece : piece;
        return;
      }
      if (buffer) { parts.push(buffer); buffer = ""; }
      if (piece.length <= CHUNK_CHARS) { buffer = piece; return; }
      // فقرة طويلة: نقسمها على الجمل، ولو الجملة نفسها طويلة نقسمها بالعد
      var sentences = piece.split(/(?<=[.!؟\n])\s+/);
      var chunk = "";
      function flush() { if (chunk.trim()) parts.push(chunk.trim()); chunk = ""; }
      sentences.forEach(function (sentence) {
        var left = sentence;
        while (left.length > CHUNK_CHARS) {
          flush();
          parts.push(left.slice(0, CHUNK_CHARS).trim());
          left = left.slice(CHUNK_CHARS);
        }
        if (!left) return;
        if ((chunk + " " + left).length > CHUNK_CHARS) {
          flush();
          chunk = left;
        } else {
          chunk = chunk ? chunk + " " + left : left;
        }
      });
      flush();
    });
    if (buffer.trim()) parts.push(buffer.trim());
    // تداخل بسيط بين القطع عشان المعنى ميقطعش
    return parts.map(function (part, index) {
      if (index === 0) return part;
      var tail = parts[index - 1].slice(-CHUNK_OVERLAP);
      return (tail + " " + part).trim();
    });
  }

  // ---------------------------------------------------------------- الموديل (مفتاحه من ⚙️)
  var GOOGLE = "https://generativelanguage.googleapis.com/v1beta";
  var MODEL_CACHE = "core.kb.gmodels";

  var WORKER_DEFAULT = "https://muddy-lab-5564.yy01035336255.workers.dev";

  function workerUrl() {
    var value = store.get("core.search.proxy", "") || store.get("core.kb.worker", "") || WORKER_DEFAULT;
    return String(value || "").replace(/\/+$/, "");
  }

  function authHeaders() {
    var session = sbSession();
    if (!session || !session.access_token) return { "Content-Type": "application/json" };
    return { "Content-Type": "application/json", "Authorization": "Bearer " + session.access_token };
  }

  function sessionError() {
    return new Error("جلسة الدخول خلصت — سجّل دخولك من ⚙️ تاني، وبعدها جرّب.");
  }

  function googleKey() { return store.get("core.key.google", ""); }
  function groqKey() { return store.get("core.key.groq", ""); }

  async function googleModels(key) {
    try {
      var cached = JSON.parse(store.get(MODEL_CACHE, ""));
      if (cached && cached.at && Date.now() - cached.at < 86400000 && cached.tail === key.slice(-6)) return cached.models;
    } catch (e) {}
    var response = await fetch(GOOGLE + "/models?key=" + encodeURIComponent(key));
    if (!response.ok) throw new Error("مفتاح Google مش مقبول (HTTP " + response.status + "). جرّب تحفظه تاني في ⚙️.");
    var data = await response.json();
    var models = (data.models || []).map(function (m) {
      return { name: String(m.name || "").replace(/^models\//, ""), methods: m.supportedGenerationMethods || [] };
    });
    store.set(MODEL_CACHE, JSON.stringify({ at: Date.now(), tail: key.slice(-6), models: models }));
    return models;
  }

  function normalize(vec) {
    var sum = 0;
    for (var i = 0; i < vec.length; i++) sum += vec[i] * vec[i];
    var norm = Math.sqrt(sum) || 1;
    var out = new Array(vec.length);
    for (var j = 0; j < vec.length; j++) out[j] = vec[j] / norm;
    return out;
  }

  async function embedViaGoogle(texts) {
    var key = googleKey();
    var models = await googleModels(key);
    var canEmbed = models.filter(function (m) { return m.methods.indexOf("embedContent") > -1; });
    var pick = canEmbed.find(function (m) { return m.name === "gemini-embedding-001"; }) || canEmbed[0];
    if (!pick) throw new Error("مفيش موديل إمبدنج على مفتاح Google ده.");
    var vectors = [];
    for (var i = 0; i < texts.length; i += 16) {
      var chunk = texts.slice(i, i + 16);
      var body = {
        requests: chunk.map(function (text) {
          return { model: "models/" + pick.name, content: { parts: [{ text: text }] }, outputDimensionality: 768 };
        })
      };
      var response = await fetch(GOOGLE + "/models/" + pick.name + ":batchEmbedContents?key=" + encodeURIComponent(key), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      if (!response.ok) {
        var detail = "";
        try { detail = (await response.json()).error.message || ""; } catch (e) {}
        throw new Error("الإمبدنج فشل (HTTP " + response.status + ")" + (detail ? ": " + detail.slice(0, 80) : ""));
      }
      var data = await response.json();
      (data.embeddings || []).forEach(function (item) { vectors.push(normalize(item.values || [])); });
    }
    return vectors;
  }

  async function askViaGoogle(question, context) {
    var key = googleKey();
    var models = await googleModels(key);
    var canGen = models.filter(function (m) { return m.methods.indexOf("generateContent") > -1; });
    var preferred = (document.getElementById("model") || {}).value;
    var pick = canGen.find(function (m) { return m.name === preferred; })
      || canGen.find(function (m) { return /flash/i.test(m.name); })
      || canGen[0];
    if (!pick) throw new Error("مفيش موديل إجابة على مفتاح Google ده.");
    var body = {
      systemInstruction: { parts: [{ text: "انت مساعد مستر يوسف. بتجاوب بالعربي المصري البسيط، وبس من المقاطع اللي في السياق. لو المعلومة مش موجودة، قول «مفيش عندي حاجة عن ده في مكتبتك» ومتخترعش. ٣ جمل كحد أقصى." }] },
      contents: [{ role: "user", parts: [{ text: "المقاطع من مكتبتي:\n" + context + "\n\nالسؤال: " + question }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 400 }
    };
    var response = await fetch(GOOGLE + "/models/" + pick.name + ":generateContent?key=" + encodeURIComponent(key), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!response.ok) throw new Error("الإجابة فشلت (HTTP " + response.status + ")");
    var data = await response.json();
    var parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
    return parts.map(function (p) { return p.text || ""; }).join("").trim();
  }

  async function askViaGroq(question, context) {
    var key = groqKey();
    var response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
      body: JSON.stringify({
        model: "openai/gpt-oss-120b",
        messages: [
          { role: "system", content: "جاوب بالعربي المصري من المقاطع دي بس، ومتخترعش. ٣ جمل كحد أقصى." },
          { role: "user", content: "المقاطع:\n" + context + "\n\nالسؤال: " + question }
        ],
        temperature: 0.2,
        max_tokens: 400
      })
    });
    if (!response.ok) throw new Error("Groq: HTTP " + response.status);
    var data = await response.json();
    return String((((data.choices || [])[0] || {}).message || {}).content || "").trim();
  }

  function noModel() {
    return new Error("محتاج مفتاح موديل مجاني في ⚙️ (Google AI Studio أو Groq) — المفتاح بيفضل في المتصفح.");
  }

  async function embed(texts) {
    if (googleKey()) return await embedViaGoogle(texts);
    if (workerUrl()) return await embedViaWorker(texts);
    throw noModel();
  }

  async function askModel(question, context) {
    if (googleKey()) return await askViaGoogle(question, context);
    if (groqKey()) return await askViaGroq(question, context);
    if (workerUrl()) return await askViaWorker(question, context);
    throw noModel();
  }

  async function embedViaWorker(texts) {
    var base = workerUrl();
    if (!sbSession()) throw sessionError();
    var response = await fetch(base + "/kb/embed", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ texts: texts })
    });
    if (response.status === 401) throw sessionError();
    if (response.status === 501) throw new Error("الوكيل لسه محتاج تفعيل Workers AI.");
    if (!response.ok) throw new Error("الوكيل مردّش متجهات (" + response.status + ").");
    var data = await response.json();
    if (!data || !Array.isArray(data.vectors)) throw new Error("رد الوكيل مش مفهوم.");
    return data.vectors;
  }

  async function askViaWorker(question, context) {
    var base = workerUrl();
    if (!sbSession()) throw sessionError();
    var response = await fetch(base + "/kb/ask", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ question: question, context: context })
    });
    if (response.status === 401) throw sessionError();
    if (response.status === 501) throw new Error("الوكيل لسه محتاج تفعيل Workers AI.");
    if (!response.ok) throw new Error("الوكيل مردّش إجابة (" + response.status + ").");
    var data = await response.json();
    return (data && data.answer) || "";
  }

  // ---------------------------------------------------------------- الحفظ
  async function saveDoc(title, body, source) {
    var user = sbUser();
    if (!user) throw new Error("سجّل دخولك من ⚙️ الأول.");
    var docs = await sbRest("/rest/v1/kb_docs", {
      method: "POST",
      headers: { "Prefer": "return=representation" },
      body: [{ user_id: user.id, title: title, body: body, source: source || "paste" }]
    });
    var doc = Array.isArray(docs) ? docs[0] : docs;
    var parts = splitText(body);
    if (parts.length) {
      var rows = parts.map(function (part, index) {
        return { user_id: user.id, doc_id: doc.id, ord: index, text: part };
      });
      await sbRest("/rest/v1/kb_chunks", {
        method: "POST",
        headers: { "Prefer": "return=minimal" },
        body: rows
      });
    }
    return { doc: doc, chunks: parts.length };
  }

  async function listDocs() {
    var docs = await sbRest("/rest/v1/kb_docs?select=id,title,source,created_at&order=created_at.desc&limit=50");
    return Array.isArray(docs) ? docs : [];
  }

  async function countPending() {
    var rows = await sbRest("/rest/v1/kb_chunks?select=id&embedding=is.null&limit=1000");
    return Array.isArray(rows) ? rows.length : 0;
  }

  async function indexPending() {
    var rows = await sbRest("/rest/v1/kb_chunks?select=id,text&embedding=is.null&limit=40");
    if (!Array.isArray(rows) || !rows.length) return 0;
    var vectors = await embed(rows.map(function (row) { return row.text; }));
    for (var i = 0; i < rows.length; i++) {
      await sbRest("/rest/v1/kb_chunks?id=eq." + rows[i].id, {
        method: "PATCH",
        headers: { "Prefer": "return=minimal" },
        body: { embedding: vectors[i] }
      });
    }
    return rows.length;
  }

  async function searchByWords(query, limit) {
    var like = "%" + String(query).replace(/[%_]/g, " ") + "%";
    var rows = await sbRest("/rest/v1/kb_chunks?select=text,doc_id&text=ilike." + encodeURIComponent(like) + "&limit=" + (limit || 5));
    return Array.isArray(rows) ? rows : [];
  }

  // ---------------------------------------------------------------- الرسم
  var statusEl, docsEl, askEl;

  function setStatus(text, kind) {
    if (!statusEl) return;
    statusEl.textContent = text || "";
    statusEl.className = "status" + (kind ? " " + kind : "");
  }

  function shortDate(iso) {
    var date = new Date(iso);
    if (isNaN(date.getTime())) return "";
    try {
      return date.toLocaleString("ar-EG", { timeZone: "Africa/Cairo", day: "numeric", month: "long" });
    } catch (e) { return ""; }
  }

  async function renderDocs() {
    if (!docsEl) return;
    if (!sbUser()) {
      docsEl.innerHTML = "";
      docsEl.appendChild(el("p", "muted", "سجّل دخولك من ⚙️ عشان مكتبتك تتخزن في حسابك."));
      return;
    }
    try {
      var docs = await listDocs();
      var pending = 0;
      try { pending = await countPending(); } catch (e) { pending = 0; }
      docsEl.innerHTML = "";
      if (!docs.length) {
        docsEl.appendChild(el("p", "muted", "المكتبة فاضية. الصق نص فوق وابدأ."));
        return;
      }
      var countEl = $("kb-count");
      if (countEl) countEl.textContent = docs.length + " مستند" + (pending ? " · " + pending + " قطعة محتاجة فهرسة" : " · كله مفهرس");
      var head = el("p", "status", docs.length + " مستند · " + (pending ? pending + " قطعة لسه محتاجة فهرسة" : "كله مفهرس"));
      docsEl.appendChild(head);
      docs.forEach(function (doc) {
        var row = el("div", "kb-row");
        row.appendChild(el("span", "kb-title", doc.title));
        row.appendChild(el("span", "kb-meta", shortDate(doc.created_at)));
        var del = el("button", "mini", "امسح");
        del.type = "button";
        del.addEventListener("click", async function () {
          try {
            await sbRest("/rest/v1/kb_docs?id=eq." + doc.id, { method: "DELETE" });
            renderDocs();
          } catch (error) { setStatus(error.message, "bad"); }
        });
        row.appendChild(del);
        docsEl.appendChild(row);
      });
    } catch (error) {
      docsEl.innerHTML = "";
      docsEl.appendChild(el("p", "muted", "مش قادر أجيب المكتبة: " + error.message));
    }
  }

  async function renderAnswer(question, chunks, answer) {
    if (!askEl) return;
    askEl.innerHTML = "";
    if (answer) {
      var box = el("div", "kb-answer");
      String(answer).split("\n").forEach(function (line) {
        if (line.trim()) box.appendChild(el("p", "kb-line", line));
      });
      askEl.appendChild(box);
    }
    if (chunks && chunks.length) {
      var refs = el("div", "kb-refs");
      refs.appendChild(el("h3", "", "من مكتبتك"));
      chunks.forEach(function (chunk) {
        var item = el("div", "kb-ref");
        item.appendChild(el("div", "kb-ref-head", (chunk.title || "مستند") + (chunk.score ? " · تشابه " + Math.round(chunk.score * 100) + "%" : "")));
        item.appendChild(el("p", "kb-ref-text", String(chunk.body || "").slice(0, 260)));
        refs.appendChild(item);
      });
      askEl.appendChild(refs);
    }
    if (!answer && (!chunks || !chunks.length)) {
      askEl.appendChild(el("p", "muted", "مفيش حاجة في مكتبتك عن السؤال ده لسه."));
    }
  }

  async function ask(question) {
    setStatus("بدور في مكتبتك…");
    var chunks = [];
    try {
      var vectors = await embed([question]);
      var matches = await sbRest("/rest/v1/rpc/kb_match", {
        method: "POST",
        body: { q: vectors[0], k: 5 }
      });
      chunks = Array.isArray(matches) ? matches : [];
    } catch (error) {
      // من غير متجهات: دور بالكلمات
      try {
        var rows = await searchByWords(question, 5);
        chunks = rows.map(function (row) { return { title: "", body: row.text, score: 0 }; });
        setStatus(error.message + " — دورت بالكلمات بدل المتجهات.", "bad");
      } catch (inner) {
        setStatus(error.message, "bad");
      }
    }
    var context = chunks.map(function (chunk, index) {
      return "[" + (index + 1) + "] " + String(chunk.body || "");
    }).join("\n\n");
    var answer = "";
    if (chunks.length) {
      try {
        answer = await askModel(question, context);
        setStatus("تم ✓", "ok");
      } catch (error) {
        setStatus(error.message, "bad");
      }
    }
    renderAnswer(question, chunks, answer);
  }

  function init() {
    var titleEl = $("kb-title");
    var bodyEl = $("kb-body");
    var saveBtn = $("kb-save");
    var indexBtn = $("kb-index");
    var askInput = $("kb-ask-input");
    var askBtn = $("kb-ask");
    statusEl = $("kb-status");
    docsEl = $("kb-docs");
    askEl = $("kb-answer");
    if (!bodyEl || !saveBtn || !docsEl) return;

    saveBtn.addEventListener("click", async function () {
      var body = bodyEl.value.trim();
      if (body.length < 20) { setStatus("اكتب نص أطول شوية (٢٠ حرف على الأقل).", "bad"); return; }
      var title = (titleEl && titleEl.value.trim()) || body.slice(0, 40).replace(/\n/g, " ");
      setStatus("بحفظ…");
      try {
        var result = await saveDoc(title, body, "paste");
        bodyEl.value = "";
        if (titleEl) titleEl.value = "";
        setStatus("اتحفظ ✓ — " + result.chunks + " قطعة. اضغط «افهرس الجديد» عشان تبقى قابلة للبحث بالمعنى.", "ok");
        renderDocs();
      } catch (error) {
        setStatus(error.message, "bad");
      }
    });

    if (indexBtn) {
      indexBtn.addEventListener("click", async function () {
        setStatus("بفهرس بمفتاح Google…");
        try {
          var done = await indexPending();
          setStatus(done ? "اتفهرست " + done + " قطعة ✓" : "مفيش قطع جديدة محتاجة فهرسة.", "ok");
          renderDocs();
        } catch (error) {
          setStatus(error.message, "bad");
        }
      });
    }

    if (askBtn && askInput) {
      askBtn.addEventListener("click", function () {
        var question = askInput.value.trim();
        if (!question) { setStatus("اكتب سؤالك الأول.", "bad"); return; }
        ask(question);
      });
    }

    document.addEventListener("core:auth-changed", function () { renderDocs(); });
    var kbTab = document.querySelector('.tab[data-section="kb"]');
    if (kbTab) kbTab.addEventListener("click", function () { renderDocs(); });
    renderDocs();
  }

  try { init(); } catch (error) { console.error("kb failed", error); }

  window.CoreKB = { split: splitText, save: saveDoc, list: listDocs, embed: embed, ask: askModel, index: indexPending };
})();
