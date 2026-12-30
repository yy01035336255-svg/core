/* ============================================================
   agent-build — محرّك بناء المشاريع متعددة الملفات
   ------------------------------------------------------------
   • توجيه بالموديل بدل الكلمات المفتاحية (ولو مفيش موديل: قالب محلي).
   • تخطيط: الطلب → قايمة ملفات {path, purpose, spec}.
   • توليد متوازي: كل ملف بيتكتب في نداء مستقل، والوكلاء بيتعرضوا وهما شغالين.
   • تجميع: الملفات بتتركّب في معاينة شغالة جوه الصفحة.
   • مفيش نشر تلقائي: النشر بزرار وتأكيد بس.
   المفتاح بيتقرا من إعدادات المنصة (localStorage) — مفيش مفتاح في الكود.
   ============================================================ */
(function () {
  "use strict";

  var MODEL = "gemini-flash-lite-latest";
  var KEY_NAMES = ["core.key.google", "core.key.gemini", "core.key.google.ai"];

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function esc(v) {
    return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function modelKey() {
    for (var i = 0; i < KEY_NAMES.length; i += 1) {
      var v = "";
      try { v = String(localStorage.getItem(KEY_NAMES[i]) || "").trim(); } catch (e) { v = ""; }
      if (v.length > 10) return v;
    }
    return "";
  }

  function extractJson(text) {
    var s = String(text || "");
    var a = s.indexOf("{");
    var b = s.lastIndexOf("}");
    if (a === -1 || b === -1 || b <= a) return null;
    try { return JSON.parse(s.slice(a, b + 1)); } catch (e) { return null; }
  }

  function callModel(prompt, system, maxTokens) {
    var key = modelKey();
    if (!key) return Promise.reject(new Error("NO_KEY"));
    var url = "https://generativelanguage.googleapis.com/v1beta/models/" + MODEL +
      ":generateContent?key=" + encodeURIComponent(key);
    var body = {
      contents: [{ role: "user", parts: [{ text: (system ? system + "\n\n" : "") + prompt }] }],
      generationConfig: { temperature: 0.25, maxOutputTokens: maxTokens || 4096, responseMimeType: "application/json" }
    };
    var ctl = (typeof AbortController === "function") ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 28000) : 0;
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: ctl ? ctl.signal : undefined,
      body: JSON.stringify(body)
    }).then(function (r) {
      if (timer) clearTimeout(timer);
      return r.json().then(function (data) {
        if (!r.ok) {
          var msg = (data && data.error && data.error.message) || ("HTTP " + r.status);
          throw new Error(msg);
        }
        var parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
        return parts.map(function (p) { return p.text || ""; }).join("");
      });
    });
  }

  /* ---------- ١) التوجيه: الطلب ده محتاج إيه؟ ---------- */
  function route(request) {
    var prompt = "الطلب من المستخدم: «" + request + "»\n" +
      "حدّد نوع الشغل. اختر واحد بس:\n" +
      "- build: طلب يبني تطبيق/سيستم/أداة متعددة الملفات (فيه بيانات وإجراءات).\n" +
      "- single: طلب صفحة واحدة ساكنة أو نص أو شرح.\n" +
      "- plan: طلب خطة أو أفكار بس.\n" +
      'رد بـJSON فقط: {"mode":"build|single|plan","reason":"سطر واحد"}';
    return callModel(prompt, "انت موجّه طلبات دقيق. رد JSON صحيح بس.", 300).then(function (t) {
      var d = extractJson(t) || {};
      var mode = d.mode === "single" || d.mode === "plan" ? d.mode : "build";
      return { mode: mode, reason: String(d.reason || ""), source: "model" };
    }, function () {
      return { mode: "build", reason: "مفيش مفتاح موديل — المسار المحلي", source: "local" };
    });
  }

  /* ---------- ٢) التخطيط: قايمة ملفات ---------- */
  function plan(request) {
    var prompt = "المشروع المطلوب: «" + request + "»\n" +
      "خطّط مشروع ويب صغير من ٥ لـ٨ ملفات. لازم يكون فيه: ملف HTML للواجهة، ملف CSS، " +
      "وملفات JavaScript منفصلة للمنطق (تخزين، عمليات، تقارير).\n" +
      'رد بـJSON فقط بالشكل ده: {"title":"اسم المشروع","files":[{"path":"index.html","purpose":"وصف قصير","spec":"المطلوب في الملف بالتفصيل: العناصر والحقول والدوال"}]}';
    return callModel(prompt, "انت مهندس معماري لتطبيقات ويب صغيرة. رد JSON صحيح بس.", 2000).then(function (t) {
      var d = extractJson(t);
      var files = (d && Array.isArray(d.files)) ? d.files : null;
      if (!files || !files.length) throw new Error("PLAN_EMPTY");
      files = files.filter(function (f) { return f && f.path; }).slice(0, 8);
      return { title: String((d && d.title) || request), files: files, source: "model" };
    });
  }

  /* ---------- ٣) كتابة ملف واحد (وكيل) ---------- */
  function writeFile(request, file, siblings) {
    var names = siblings.map(function (f) { return f.path; }).join(", ");
    var prompt = "المشروع: «" + request + "»\n" +
      "الملفات في المشروع: " + names + "\n" +
      "اكتب محتوى الملف: " + file.path + "\n" +
      "الغرض: " + (file.purpose || "") + "\n" +
      "المطلوب: " + (file.spec || "") + "\n" +
      "قواعد: كود نضيف من غير مكتبات خارجية، عربي في الواجهة، وكل حقل إدخال له معنى. " +
      "لو الملف HTML اربطه بملفات الـCSS والـJS بالأسماء اللي فوق. " +
      "لو الملف JS استخدم localStorage كمخزن، وحط كل الدوال المطلوبة.\n" +
      'رد بـJSON فقط: {"content":"محتوى الملف كامل كنص"}';
    return callModel(prompt, "انت مبرمج دقيق. بتكتب ملف واحد بس، كامل، من غير شرح. رد JSON صحيح بس.", 8192).then(function (t) {
      var d = extractJson(t) || {};
      var content = String(d.content || "");
      if (!content.trim()) throw new Error("EMPTY_FILE");
      return content;
    });
  }

  /* ---------- ٤) قالب محلي (لما مفيش مفتاح) ---------- */
  function localProject(request) {
    var title = request.replace(/^اعمل\s+/, "").slice(0, 60);
    var store = [
      "var DB_KEY = 'pharmacy.stock.v1';",
      "function load() { try { return JSON.parse(localStorage.getItem(DB_KEY) || '[]'); } catch (e) { return []; } }",
      "function save(list) { localStorage.setItem(DB_KEY, JSON.stringify(list)); }",
      "function addItem(name, price, qty) {",
      "  var list = load();",
      "  list.push({ id: Date.now(), name: String(name).trim(), price: Number(price) || 0, qty: Number(qty) || 0 });",
      "  save(list); return list;",
      "}",
      "function sell(id, count) {",
      "  var list = load();",
      "  var item = null;",
      "  for (var i = 0; i < list.length; i += 1) { if (String(list[i].id) === String(id)) item = list[i]; }",
      "  if (!item) return { ok: false, note: 'الصنف مش موجود' };",
      "  var n = Number(count) || 1;",
      "  if (item.qty < n) return { ok: false, note: 'المخزون مش كفاية' };",
      "  item.qty -= n; save(list);",
      "  return { ok: true, total: item.price * n, item: item };",
      "}",
      "function totalValue() {",
      "  return load().reduce(function (sum, it) { return sum + it.price * it.qty; }, 0);",
      "}"
    ].join("\n");
    var ui = [
      "var form = document.getElementById('add-form');",
      "var rows = document.getElementById('rows');",
      "var out = document.getElementById('out');",
      "function money(n) { return Number(n).toFixed(2) + ' ج.م'; }",
      "function render() {",
      "  var list = load();",
      "  rows.innerHTML = '';",
      "  list.forEach(function (it) {",
      "    var tr = document.createElement('tr');",
      "    tr.innerHTML = '<td>' + it.name + '</td><td>' + money(it.price) + '</td><td>' + it.qty + '</td>' +",
      "      '<td><input type=\"number\" min=\"1\" value=\"1\" id=\"q-' + it.id + '\"><button data-sell=\"' + it.id + '\">بيع</button></td>';",
      "    rows.appendChild(tr);",
      "  });",
      "  document.getElementById('total').textContent = money(totalValue());",
      "}",
      "form.addEventListener('submit', function (e) {",
      "  e.preventDefault();",
      "  addItem(form.name.value, form.price.value, form.qty.value);",
      "  form.reset(); render();",
      "  out.textContent = 'اتضاف الصنف.';",
      "});",
      "rows.addEventListener('click', function (e) {",
      "  var id = e.target.getAttribute('data-sell');",
      "  if (!id) return;",
      "  var q = document.getElementById('q-' + id);",
      "  var res = sell(id, q ? q.value : 1);",
      "  out.textContent = res.ok ? 'اتبيع — الإجمالي ' + money(res.total) : res.note;",
      "  render();",
      "});",
      "render();"
    ].join("\n");
    var html = [
      "<!doctype html><html lang=\"ar\" dir=\"rtl\"><head><meta charset=\"utf-8\">",
      "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">",
      "<title>" + esc(title) + "</title><link rel=\"stylesheet\" href=\"app.css\"></head><body>",
      "<header><h1>" + esc(title) + "</h1><p class=\"sub\">إضافة صنف · قايمة الأصناف · خصم من المخزون عند البيع · الإجمالي</p></header>",
      "<main>",
      "<section class=\"card\"><h2>إضافة صنف</h2>",
      "<form id=\"add-form\">",
      "<label>اسم الصنف<input name=\"name\" required></label>",
      "<label>السعر<input name=\"price\" type=\"number\" min=\"0\" step=\"0.01\" required></label>",
      "<label>الكمية<input name=\"qty\" type=\"number\" min=\"0\" required></label>",
      "<button type=\"submit\">ضيف</button>",
      "</form></section>",
      "<section class=\"card\"><h2>الأصناف</h2>",
      "<table><thead><tr><th>الصنف</th><th>السعر</th><th>المتبقي</th><th>بيع</th></tr></thead>",
      "<tbody id=\"rows\"></tbody></table>",
      "<p class=\"total\">قيمة المخزون: <strong id=\"total\">0</strong></p>",
      "<p class=\"out\" id=\"out\"></p></section>",
      "</main>",
      "<script src=\"store.js\"></script><script src=\"sales.js\"></script></body></html>"
    ].join("\n");
    var css = [
      ":root{--ink:#12151c;--line:#e5e7eb;--brand:#b91c1c;--soft:#f8fafc}",
      "*{box-sizing:border-box}",
      "body{margin:0;font-family:system-ui,Tahoma,sans-serif;color:var(--ink);background:var(--soft);line-height:1.8}",
      "header{padding:28px 20px 12px}h1{margin:0;font-size:22px}.sub{margin:6px 0 0;color:#5b6270;font-size:13px}",
      "main{display:grid;gap:14px;padding:16px 20px 40px;max-width:760px}",
      ".card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:16px}",
      "h2{margin:0 0 12px;font-size:16px}",
      "label{display:block;font-size:13px;margin-bottom:10px}",
      "input{width:100%;padding:9px 11px;border:1px solid var(--line);border-radius:9px;font:inherit;margin-top:4px}",
      "button{padding:9px 16px;border:0;border-radius:9px;background:var(--brand);color:#fff;font-weight:700;cursor:pointer}",
      "table{width:100%;border-collapse:collapse;font-size:13px}",
      "th,td{padding:8px 6px;border-bottom:1px solid var(--line);text-align:right}",
      "td input{width:64px;margin:0}",
      ".total{margin:12px 0 0}.out{margin:6px 0 0;font-size:13px;color:#0f766e}"
    ].join("\n");
    var reports = [
      "function stockReport() {",
      "  var list = load();",
      "  var low = list.filter(function (it) { return it.qty <= 3; });",
      "  return { items: list.length, value: totalValue(), low: low.map(function (i) { return i.name; }) };",
      "}"
    ].join("\n");
    return {
      title: title,
      source: "local",
      files: [
        { path: "index.html", purpose: "الواجهة", content: html },
        { path: "app.css", purpose: "التنسيق", content: css },
        { path: "store.js", purpose: "التخزين والأصناف", content: store },
        { path: "sales.js", purpose: "البيع والواجهة", content: ui },
        { path: "reports.js", purpose: "تقارير المخزون", content: reports }
      ]
    };
  }

  /* ---------- ٥) التجميع ---------- */
  function assemble(files) {
    var byPath = {};
    files.forEach(function (f) { byPath[f.path] = f.content; });
    var main = files.filter(function (f) { return /index\.html$/i.test(f.path); })[0] || files[0];
    var html = main ? main.content : "";
    files.forEach(function (f) {
      if (f === main) return;
      if (/\.css$/i.test(f.path)) {
        var linkRe = new RegExp("<link[^>]*href=[\"'][^\"']*" + f.path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[\"'][^>]*>", "i");
        html = html.replace(linkRe, "<style>" + f.content + "</style>");
      }
      if (/\.js$/i.test(f.path)) {
        var srcRe = new RegExp("<script[^>]*src=[\"'][^\"']*" + f.path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[\"'][^>]*></script>", "i");
        html = html.replace(srcRe, "<script>" + f.content + "</script>");
      }
    });
    return html;
  }

  /* ---------- ٦) الواجهة ---------- */
  var state = { running: false, files: [], title: "", source: "" };
  var host = null;

  function status(text, kind) {
    var s = $("ab-status");
    if (!s) return;
    s.textContent = text || "";
    s.className = "ab-status" + (kind ? " " + kind : "");
  }

  function renderRoster(rows) {
    var box = $("ab-agents");
    if (!box) return;
    box.innerHTML = "";
    rows.forEach(function (r) {
      var line = el("div", "ab-agent" + (r.state === "done" ? " ok" : r.state === "failed" ? " bad" : ""));
      line.appendChild(el("span", "ab-agent-path", r.path));
      line.appendChild(el("span", "ab-agent-note", r.note || ""));
      line.appendChild(el("span", "ab-agent-state", r.state === "done" ? "خلص" : r.state === "failed" ? "فشل" : "بيكتب"));
      box.appendChild(line);
    });
  }

  function renderFiles(files) {
    var box = $("ab-files");
    if (!box) return;
    box.innerHTML = "";
    files.forEach(function (f) {
      var row = el("div", "ab-file");
      row.appendChild(el("b", "", f.path));
      row.appendChild(el("span", "", String(f.content || "").split("\n").length + " سطر"));
      var b = el("button", "ab-mini", "شوف");
      b.addEventListener("click", function () {
        var pre = $("ab-code");
        pre.textContent = f.content || "";
        pre.dataset.path = f.path;
      });
      row.appendChild(b);
      box.appendChild(row);
    });
  }

  function preview(html) {
    var frame = $("ab-frame");
    if (frame) frame.srcdoc = html;
    var box = $("ab-preview-box");
    if (box) box.hidden = false;
  }

  function run(request) {
    if (state.running) return;
    state.running = true;
    var started = Date.now();
    var btn = $("ab-run");
    if (btn) btn.disabled = true;
    $("ab-agents").innerHTML = "";
    $("ab-files").innerHTML = "";
    $("ab-code").textContent = "";
    $("ab-preview-box").hidden = true;
    status("بفهم الطلب…");

    route(request).then(function (r) {
      status("التوجيه: " + (r.mode === "build" ? "بناء مشروع" : r.mode) + " — " + (r.reason || "") + " (" + (r.source === "model" ? "بالموديل" : "محلي") + ")");
      if (r.mode !== "build") {
        return { title: request, files: [{ path: "index.html", purpose: "صفحة", content: "<!doctype html><html lang='ar' dir='rtl'><body><p>" + esc(request) + "</p></body></html>" }], source: "model" };
      }
      status("بخطّط الملفات…");
      return plan(request).then(function (p) { return p; }, function () { return localProject(request); });
    }).then(function (p) {
      state.title = p.title || request;
      state.source = p.source || "model";
      if (p.source === "local") {
        state.files = p.files;
        renderFiles(state.files);
        preview(assemble(state.files));
        var secs = Math.round((Date.now() - started) / 1000);
        status("خلص في " + secs + " ثانية — " + state.files.length + " ملف (المسار المحلي: مفيش مفتاح موديل في الإعدادات).", "ok");
        return null;
      }
      var rows = p.files.map(function (f) { return { path: f.path, note: f.purpose || "", state: "writing" }; });
      renderRoster(rows);
      status("بكتب " + rows.length + " ملف بالتوازي…");
      var jobs = p.files.map(function (f, i) {
        return writeFile(request, f, p.files).then(function (content) {
          rows[i].state = "done";
          renderRoster(rows);
          return { path: f.path, purpose: f.purpose, content: content };
        }, function (err) {
          rows[i].state = "failed";
          rows[i].note = (err && err.message) || "خطأ";
          renderRoster(rows);
          return { path: f.path, purpose: f.purpose, content: "/* فشل: " + ((err && err.message) || "") + " */", failed: true };
        });
      });
      return Promise.all(jobs).then(function (files) {
        var ok = files.filter(function (f) { return !f.failed; });
        state.files = files;
        renderFiles(files);
        preview(assemble(ok.length ? ok : files));
        var secs = Math.round((Date.now() - started) / 1000);
        status("خلص في " + secs + " ثانية — " + ok.length + " من " + files.length + " ملف.", ok.length === files.length ? "ok" : "bad");
        return null;
      });
    }).catch(function (err) {
      status("وقفت: " + ((err && err.message) || "خطأ"), "bad");
    }).then(function () {
      state.running = false;
      if (btn) btn.disabled = false;
    });
  }

  function build() {
    host = $("ab-root");
    if (!host) return;
    var form = $("ab-form");
    if (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var input = $("ab-input");
        var text = String((input && input.value) || "").trim();
        if (!text) { status("اكتب الطلب الأول."); return; }
        run(text);
      });
    }
    var key = modelKey();
    status(key ? "الموديل متاح — " + MODEL : "مفيش مفتاح موديل في الإعدادات: هبني بالقالب المحلي.", key ? "" : "warn");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", build);
  } else {
    build();
  }
})();
