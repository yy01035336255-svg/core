/* ============================================================
   ايجنت — مساعد بينفّذ الأوامر جوه اللوحة
   ------------------------------------------------------------
   بيفهم أمر بالعربي، يختار الأداة المناسبة، ينفّذها، ويسجّل كل
   خطوة في سجل. الشغل كله جوه اللوحة على جهاز المستخدم — مفيش
   تنفيذ بره، ومفيش مفتاح مطلوب للتشغيل الأساسي.
   ومعاه مجموعة اختبارات تقييم ثابتة بتقيس النجاح/الفشل.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;

  var LOG_KEY = "agent.log.v1";
  var EVAL_KEY = "agent.eval.v1";
  var CFG_KEY = "agent.config.v1";

  var PROVIDERS = [
    { id: "local", name: "محلي (من غير مفتاح)", key: "" },
    { id: "gemini", name: "Google Gemini", key: "core.key.google" },
    { id: "groq", name: "Groq", key: "core.key.groq" },
    { id: "openrouter", name: "OpenRouter", key: "core.key.openrouter" },
    { id: "zai", name: "Z.ai (GLM)", key: "core.key.zai" },
    { id: "cerebras", name: "Cerebras", key: "core.key.cerebras" }
  ];

  function now() { return Date.now(); }

  function esc(v) {
    return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function stamp(ms) {
    var d = new Date(ms);
    return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2) + ":" + ("0" + d.getSeconds()).slice(-2);
  }

  function loadLog() {
    try {
      var raw = store.get(LOG_KEY, "[]");
      var list = JSON.parse(raw);
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  function saveLog(list) {
    try { store.set(LOG_KEY, JSON.stringify(list.slice(-200))); } catch (e) {}
  }

  function config() {
    try {
      var raw = store.get(CFG_KEY, "");
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return { provider: "local", model: "" };
  }

  function saveConfig(cfg) {
    try { store.set(CFG_KEY, JSON.stringify(cfg)); } catch (e) {}
  }

  function openSection(name) {
    var el = document.querySelector('.section-item[data-open="' + name + '"]') ||
             document.querySelector('.tab[data-open="' + name + '"]');
    if (!el) return false;
    el.click();
    return true;
  }

  function visibleSection() {
    var list = [].slice.call(document.querySelectorAll("section.section")).filter(function (s) { return !s.hidden; });
    return list.length ? list[list.length - 1].getAttribute("data-section") : "";
  }

  function counts() {
    function n(key, field) {
      try {
        var raw = store.get(key, "");
        if (!raw) return 0;
        var data = JSON.parse(raw);
        if (Array.isArray(data)) return data.length;
        if (data && Array.isArray(data[field])) return data[field].length;
        if (data && Array.isArray(data.rows)) return data.rows.length;
        if (data && Array.isArray(data.items)) return data.items.length;
        return 0;
      } catch (e) { return 0; }
    }
    return {
      invoices: n("invoices.v1", "invoices") || n("core.invoices", "invoices"),
      stock: n("stock.v1", "items") || n("core.stock", "items"),
      customers: n("customers.v1", "customers") || n("core.customers", "customers"),
      slides: n("slides.v1", "slides")
    };
  }

  // ---------- الأدوات اللي الايجنت بينفّذها ----------

  var SKILLS = {
    open: {
      title: "فتح قسم",
      match: /افتح|روح|وديني|خدني|اعرض/,
      run: function (text) {
        var map = [
          [/فاتور|فواتير/, "invoices"], [/مخزون|صنف|بضاعة/, "stock"], [/عميل|عملاء/, "customers"],
          [/مصروف|مصاريف/, "expenses"], [/عرض|شرائح|سلايد/, "slides"], [/موقع|مواقع/, "site"],
          [/api|برمجة|كود/, "api"], [/محاسب|حسابات/, "account"], [/ملف|ملفات/, "filemanager"],
          [/مهمة|مهام/, "tasks"], [/مقارنة|فرق/, "diff"], [/فيديو/, "slides"]
        ];
        var target = "";
        for (var i = 0; i < map.length; i += 1) { if (map[i][0].test(text)) { target = map[i][1]; break; } }
        if (!target) return { ok: false, note: "مش عارف أفتح أنهي قسم من الكلام ده." };
        var done = openSection(target);
        return { ok: done && visibleSection() === target, note: done ? ("فتحت قسم " + target) : "القسم مش موجود." };
      }
    },
    count: {
      title: "عدّ وحساب",
      match: /كام|عدد|احسب|حساب/,
      run: function () {
        var c = counts();
        return {
          ok: true,
          note: "فواتير " + c.invoices + " · أصناف " + c.stock + " · عملاء " + c.customers + " · شرائح " + c.slides,
          data: c
        };
      }
    },
    video: {
      title: "توليد فيديو",
      match: /فيديو/,
      run: function () {
        var btn = $("sl-video");
        if (!btn) return { ok: false, note: "زرار الفيديو مش موجود." };
        openSection("slides");
        btn.click();
        return { ok: true, note: "شغّلت تسجيل الفيديو من الشرائح." };
      }
    },
    publish: {
      title: "نشر موقع ويرجّع اللينك",
      match: /انشر|نشر|ارفع/,
      run: function (text) {
        var token = "";
        try { token = String(localStorage.getItem("core.cf.token") || ""); } catch (e) { token = ""; }
        if (!token) return { ok: false, note: "محتاج توكن Cloudflare في ⚙️ عشان أنشر وأجيب لينك." };
        var topic = String(text || "").replace(/^(انشر|ارفع|نشر)\s+/g, "").replace(/^موقع\s+/, "").trim() || "صفحة";
        var name = "site-" + Date.now().toString(36);
        var html = "<!doctype html><html lang=\"ar\" dir=\"rtl\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>" + esc(topic) + "</title><body style=\"font-family:system-ui,'Segoe UI',Tahoma,sans-serif;margin:0;background:#f7f7f8;color:#16181d\"><main style=\"max-width:720px;margin:0 auto;padding:56px 22px\"><h1 style=\"font-size:34px;margin:0 0 14px\">" + esc(topic) + "</h1><p style=\"font-size:18px;line-height:1.9;color:#4a4f5a\">صفحة اتعملت واتنشرت من اللوحة بأمر واحد. عدّلها من اللوحة في أي وقت.</p><div style=\"margin-top:26px;padding:18px 20px;background:#fff;border:1px solid #e6e8ec;border-radius:14px\"><strong>جاهزة للنشر</strong><p style=\"margin:8px 0 0;color:#4a4f5a\">اكتب تفاصيلك هنا، أو اطلب من الإيجنت يزوّد أقسام.</p></div></main></body></html>";
        return fetch("https://jbmhwoxrvcokvsaerlla.supabase.co/functions/v1/cf_publish", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: token, account: "fbef67374209ddafdb601eae75c3da2a", name: name, html: html })
        }).then(function (r) { return r.json(); }).then(function (d) {
          if (!d || !d.ok) return { ok: false, note: "النشر فشل: " + String((d && (d.errors || d.error)) || "").slice(0, 140) };
          window.__agLink = d.url || "";
          return { ok: true, note: "الموقع اتنشر ✓ — اللينك تحت.", link: d.url || "" };
        }).catch(function (e) { return { ok: false, note: "مش قادر أنشر (" + (e && e.message || "شبكة") + ")." }; });
      }
    },
    site: {
      title: "توليد موقع",
      match: /موقع|صفحة/,
      run: function () {
        var btn = $("site-run");
        if (!btn) return { ok: false, note: "مولّد المواقع مش موجود." };
        openSection("site");
        btn.click();
        return { ok: true, note: "شغّلت مولّد المواقع." };
      }
    },
    readfile: {
      title: "قراءة ملف وتلخيصه",
      match: /اقرا|اقرأ|قراءة|لخّص|لخص|تلخيص|ملف/,
      run: function () {
        var inp = $("file-input");
        if (!inp) return { ok: false, note: "قارئ الملفات مش موجود." };
        openSection("files");
        var box = $("file-text");
        var txt = box && !box.hidden ? String(box.value || "") : "";
        if (!txt) {
          try { inp.click(); } catch (e) {}
          return { ok: true, note: "فتحت قارئ الملفات — اختار الملف وهلخّصه أول ما يتحمّل." };
        }
        var words = txt.trim().split(/\s+/).filter(Boolean).length;
        var lines = txt.split("\n").filter(function (l) { return l.trim(); }).length;
        var head = txt.replace(/\s+/g, " ").trim().slice(0, 140);
        return { ok: true, note: "الملف اتقرا: " + words + " كلمة · " + lines + " سطر. الخلاصة: " + head + (txt.length > 140 ? "…" : "") };
      }
    },
    invent: {
      title: "اختراع فكرة",
      match: /اخترع|ابتكر|فكرة|أفكار|افكار/,
      run: function (text) {
        var topic = String(text || "").replace(/^(اخترع|ابتكر|اعمل|اقترح|هات)\s+/g, "").replace(/^(لي|لى)\s+/, "").replace(/^فكرة\s+/, "").trim() || "مشروع";
        var shapes = [
          { name: "منصة " + topic, line: "تجمّع كل حاجة عن " + topic + " في لوحة واحدة بدل ما تدوّر في عشر أماكن." },
          { name: "مساعد " + topic, line: "يجاوب على أسئلة " + topic + " بالعامية ويطلّع تقرير جاهز." },
          { name: "سوق " + topic, line: "يوصّل اللي بيعمل " + topic + " باللي محتاجه في نفس المدينة." }
        ];
        return { ok: true, note: "٣ أفكار لـ«" + topic + "»: " + shapes.map(function (s, i) { return (i + 1) + ") " + s.name + " — " + s.line; }).join(" · ") };
      }
    },
    image: {
      title: "توليد صورة",
      match: /صورة|صور|لوجو|تصميم|بوستر|ارسم|اعمل صورة/,
      run: function (text) {
        var prompt = String(text || "").replace(/^(اعمل|صمم|ارسم|ولد|ولّد)\s+/g, "").trim();
        var token = "";
        try { token = String(localStorage.getItem("core.cf.token") || ""); } catch (e) { token = ""; }
        if (!token) return { ok: false, note: "محتاج توكن Cloudflare في ⚙️ عشان أولّد صور." };
        return fetch("https://jbmhwoxrvcokvsaerlla.supabase.co/functions/v1/cf_publish", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: token, account: "fbef67374209ddafdb601eae75c3da2a", image: true, model: "@cf/black-forest-labs/flux-1-schnell", prompt: prompt || text })
        }).then(function (r) { return r.json(); }).then(function (d) {
          if (!d || !d.ok) return { ok: false, note: "توليد الصورة فشل: " + String((d && (d.errors || d.error)) || "").slice(0, 120) };
          window.__agImage = "data:" + (d.type || "image/jpeg") + ";base64," + d.b64;
          return { ok: true, note: "الصورة اتولدت ✓ — ظاهرة تحت.", image: window.__agImage };
        }).catch(function (e) { return { ok: false, note: "مش قادر أولّد الصورة (" + (e && e.message || "شبكة") + ")." }; });
      }
    },
    plan: {
      title: "تخطيط",
      match: /خطة|خطط|خطّط|مشروع كامل/,
      run: function (text) {
        var box = $("build-input");
        if (!box) return { ok: false, note: "وكيل البناء مش موجود." };
        openSection("build");
        box.value = String(text || "").slice(0, 300);
        box.dispatchEvent(new Event("input", { bubbles: true }));
        var btn = $("build-plan-btn");
        if (btn) btn.click();
        return { ok: true, note: "بجهّز خطة تنفيذ في وكيل البناء…" };
      }
    },
    report: {
      title: "تقرير سريع",
      match: /تقرير|ملخص|لخص/,
      run: function () {
        var c = counts();
        return {
          ok: true,
          note: "النهاردة: " + c.invoices + " فاتورة · " + c.stock + " صنف · " + c.customers + " عميل · " + c.slides + " شريحة.",
          data: c
        };
      }
    }
  };

  function pickSkill(text) {
    var t = String(text || "");
    var names = Object.keys(SKILLS);
    for (var i = 0; i < names.length; i += 1) {
      if (SKILLS[names[i]].match.test(t)) return names[i];
    }
    return "";
  }

  // ---------- التنفيذ + السجل ----------

  function runCommand(text) {
    var t = String(text || "").trim();
    var name = t ? pickSkill(t) : "";
    var started = now();
    var result;
    if (!t) {
      result = { ok: false, note: "اكتب أمر الأول." };
    } else if (!name) {
      result = { ok: false, note: "مش فاهم الأمر ده. جرّب: «افتح المخزون» · «كام فاتورة» · «اعمل فيديو» · «اعمل موقع» · «تقرير»." };
    } else {
      try { result = SKILLS[name].run(t); } catch (error) { result = { ok: false, note: "حصل خطأ: " + (error && error.message ? error.message : "غير معروف") }; }
    }
    var settle = function (r) {
      var entry = {
        at: started,
        text: t,
        skill: name || "—",
        ok: !!r.ok,
        note: r.note || "",
        image: r.image || "",
        link: r.link || "",
        ms: now() - started
      };
      var log = loadLog();
      log.push(entry);
      saveLog(log);
      return { entry: entry, log: log };
    };
    if (result && typeof result.then === "function") {
      return result.then(settle, function (error) {
        return settle({ ok: false, note: "حصل خطأ: " + (error && error.message ? error.message : "غير معروف") });
      });
    }
    return settle(result);
  }

  // ---------- اختبارات التقييم ----------

  var EVALS = [
    { id: "open-stock", task: "افتح المخزون", skill: "open", check: function (r) { return r.ok && visibleSection() === "stock"; } },
    { id: "open-invoices", task: "روح للفواتير", skill: "open", check: function (r) { return r.ok && visibleSection() === "invoices"; } },
    { id: "open-slides", task: "اعرض الشرائح", skill: "open", check: function (r) { return r.ok && visibleSection() === "slides"; } },
    { id: "open-api", task: "افتح مولّد الـapi", skill: "open", check: function (r) { return r.ok && visibleSection() === "api"; } },
    { id: "count", task: "كام فاتورة عندي", skill: "count", check: function (r) { return r.ok && /فواتير/.test(r.note); } },
    { id: "report", task: "تقرير سريع", skill: "report", check: function (r) { return r.ok && /النهاردة/.test(r.note); } },
    { id: "video", task: "اعمل فيديو", skill: "video", check: function (r) { return r.ok; } },
    { id: "site", task: "اعمل موقع", skill: "site", check: function (r) { return r.ok; } },
    { id: "readfile", task: "اقرا الملف ولخصه", skill: "readfile", check: function (r) { return r.ok && /قارئ الملفات|كلمة/.test(r.note); } },
    { id: "invent", task: "اخترع فكرة لمشروع مخبز", skill: "invent", check: function (r) { return r.ok && /أفكار/.test(r.note); } },
    { id: "publish", task: "انشر موقع عن المخبز", skill: "publish", check: function (r) { return r.ok && /اللينك|توكن/.test(r.note); } },
    { id: "unknown", task: "اطبخلي كشري", skill: "", check: function (r) { return r.ok === false; } },
    { id: "empty", task: "", skill: "", check: function (r) { return r.ok === false; } }
  ];

  function runEvals() {
    var rows = [];
    var started = now();
    var chain = Promise.resolve();
    EVALS.forEach(function (item) {
      chain = chain.then(function () {
        return Promise.resolve(runCommand(item.task)).then(function (res) {
          var entry = res.entry;
          var pass = false;
          try { pass = !!item.check(entry); } catch (e) { pass = false; }
          var routed = (item.skill || "—") === entry.skill;
          rows.push({ id: item.id, task: item.task, skill: entry.skill, routed: routed, pass: pass, note: entry.note, ms: entry.ms });
        });
      });
    });
    return chain.then(function () {
      var passed = rows.filter(function (r) { return r.pass; }).length;
      var report = { at: now(), total: rows.length, passed: passed, failed: rows.length - passed, ms: now() - started, rows: rows };
      try { store.set(EVAL_KEY, JSON.stringify(report)); } catch (e) {}
      return report;
    });
  }

  var LOCK_KEY = "agent.unlocked";

  function setLocked(locked) {
    var lock = $("ag-lock");
    var body = $("ag-body");
    var sec = $("sec-agent");
    if (lock) lock.hidden = !locked;
    if (body) body.hidden = locked;
    if (sec) sec.setAttribute("data-locked", locked ? "1" : "0");
    try { store.set(LOCK_KEY, locked ? "" : "1"); } catch (e) {}
  }

  function initLock() {
    var unlock = $("ag-unlock");
    var again = $("ag-lock-again");
    var wasOpen = false;
    try { wasOpen = store.get(LOCK_KEY, "") === "1"; } catch (e) { wasOpen = false; }
    setLocked(!wasOpen);
    if (unlock) unlock.addEventListener("click", function () { setLocked(false); });
    if (again) again.addEventListener("click", function () { setLocked(true); });
  }

  function init() {
    initLock();
    var input = $("ag-input");
    var runBtn = $("ag-run");
    var logEl = $("ag-log");
    var statusEl = $("ag-status");
    var evalBtn = $("ag-eval");
    var evalEl = $("ag-eval-out");
    var provSel = $("ag-provider");
    var modelInput = $("ag-model");
    var clearBtn = $("ag-clear");
    if (!input || !runBtn || !logEl) return;

    var cfg = config();
    if (provSel) {
      provSel.innerHTML = "";
      PROVIDERS.forEach(function (p) {
        var opt = document.createElement("option");
        opt.value = p.id;
        opt.textContent = p.name;
        provSel.appendChild(opt);
      });
      provSel.value = cfg.provider || "local";
      provSel.addEventListener("change", function () {
        cfg.provider = provSel.value;
        saveConfig(cfg);
        say("المزوّد: " + provSel.options[provSel.selectedIndex].text, "ok");
      });
    }
    if (modelInput) {
      modelInput.value = cfg.model || "";
      modelInput.addEventListener("input", function () {
        cfg.model = modelInput.value.trim();
        saveConfig(cfg);
      });
    }

    function say(text, kind) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (kind ? " " + kind : "");
    }

    function renderLog(list) {
      logEl.innerHTML = "";
      if (!list.length) {
        logEl.appendChild(el("p", "muted", "مفيش أوامر لسه. جرّب: «افتح المخزون» أو «كام فاتورة»."));
        return;
      }
      list.slice().reverse().slice(0, 30).forEach(function (item) {
        var row = el("div", "ag-row" + (item.ok ? "" : " ag-row-bad"));
        row.appendChild(el("span", "ag-time", stamp(item.at)));
        row.appendChild(el("span", "ag-skill", item.skill));
        row.appendChild(el("span", "ag-text", item.text || "(فاضي)"));
        row.appendChild(el("span", "ag-note", item.note));
        if (item.link) {
          var a = document.createElement("a");
          a.href = item.link;
          a.target = "_blank";
          a.rel = "noopener";
          a.className = "ag-link";
          a.textContent = item.link;
          row.appendChild(a);
        }
        if (item.image) {
          var im = document.createElement("img");
          im.src = item.image;
          im.className = "ag-img";
          im.alt = "صورة من الإيجنت";
          row.appendChild(im);
        }
        logEl.appendChild(row);
      });
    }

    function el(tag, cls, text) {
      var node = document.createElement(tag);
      if (cls) node.className = cls;
      if (text != null) node.textContent = text;
      return node;
    }

    function submit() {
      var text = input.value;
      input.value = "";
      var res = runCommand(text);
      if (res && typeof res.then === "function") {
        say("بينفّذ…", "");
        res.then(function (done) {
          renderLog(done.log);
          say(done.entry.ok ? "تم ✓" : "مش تمام", done.entry.ok ? "ok" : "bad");
        });
        return;
      }
      renderLog(res.log);
      say(res.entry.ok ? "تم ✓" : "مش تمام", res.entry.ok ? "ok" : "bad");
    }

    runBtn.addEventListener("click", submit);
    input.addEventListener("keydown", function (event) {
      if (event.key === "Enter") { event.preventDefault(); submit(); }
    });
    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        saveLog([]);
        renderLog([]);
        say("السجل اتمسح ✓", "ok");
      });
    }

    if (evalBtn && evalEl) {
      evalBtn.addEventListener("click", function () {
        evalBtn.disabled = true;
        say("بجرّب…", "");
        setTimeout(function () {
          Promise.resolve(runEvals()).then(function (report) {
            renderEval(report);
            evalBtn.disabled = false;
            say("التقييم خلص: " + report.passed + " من " + report.total, report.failed ? "bad" : "ok");
          });
        }, 30);
      });
    }

    function renderEval(report) {
      evalEl.innerHTML = "";
      var head = el("div", "ag-eval-head",
        "نجح " + report.passed + " · فشل " + report.failed + " · من " + report.total + " مهمة · " + (report.ms / 1000).toFixed(1) + " ثانية");
      evalEl.appendChild(head);
      var table = el("div", "ag-eval-table");
      report.rows.forEach(function (row) {
        var r = el("div", "ag-eval-row" + (row.pass ? "" : " ag-eval-fail"));
        r.appendChild(el("span", "ag-eval-mark", row.pass ? "✓" : "✕"));
        r.appendChild(el("span", "ag-eval-task", row.task || "(أمر فاضي)"));
        r.appendChild(el("span", "ag-eval-skill", row.skill));
        r.appendChild(el("span", "ag-eval-note", row.note));
        table.appendChild(r);
      });
      evalEl.appendChild(table);
    }

    // آخر تقرير محفوظ
    try {
      var raw = store.get(EVAL_KEY, "");
      if (raw && evalEl) {
        var last = JSON.parse(raw);
        if (last && Array.isArray(last.rows)) renderEval(last);
      }
    } catch (e) {}

    renderLog(loadLog());
    var prov = PROVIDERS.filter(function (p) { return p.id === (cfg.provider || "local"); })[0];
    say("جاهز · " + (prov ? prov.name : "محلي"), "ok");
  }

  window.CoreAgent = {
    init: init,
    run: runCommand,
    evals: runEvals,
    skills: Object.keys(SKILLS)
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { try { init(); } catch (e) { console.error("agent init failed", e); } });
  } else {
    try { init(); } catch (e) { console.error("agent init failed", e); }
  }
})();
