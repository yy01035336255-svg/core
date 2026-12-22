/* ============================================================
   مستر يوسف — مهام بالعربي بتشتغل لوحدها
   ------------------------------------------------------------
   بيفهم جملة عادية زي «راقب سعر الذهب كل يوم وقولّي»، ويحوّلها
   لمهمة في automation/jobs.json، والـ GitHub Actions بينفّذها على
   ميعادها ويرجّع التقرير هنا في تاب الأتمتة.

   من غير أي خدمة مدفوعة. التوكن (لو حبيت) بيتحفظ في المتصفح بس،
   مش في المستودع — زي باقي المفاتيح في التطبيق.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var store = B.store;
  var $ = B.$;
  var el = B.el;

  var TASKS_KEY = "core.agent.tasks";
  var REPORTS_KEY = "core.agent.reports";
  var TOKEN_KEY = "core.gh.token";
  var OWNER = "yy01035336255-svg";
  var REPO = "core";
  var BRANCH = "main";
  var JOBS_PATH = "automation/jobs.json";
  var WORKFLOW = "automation.yml";
  var MAX_REPORTS = 12;

  var KIND_LABEL = {
    gold: "سعر الذهب",
    crypto: "عملات رقمية",
    rates: "عملات",
    news: "أخبار",
    weather: "طقس",
    status: "حالة الموقع",
    page_watch: "متابعة صفحة"
  };

  // ---------------------------------------------------------- أدوات
  function normalize(text) {
    return String(text || "")
      .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/ة/g, "ه")
      .replace(/[٠-٩]/g, function (d) { return String("٠١٢٣٤٥٦٧٨٩".indexOf(d)); })
      .replace(/[۰-۹]/g, function (d) { return String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)); })
      .replace(/\s+/g, " ")
      .trim();
  }

  function has(text, words) {
    for (var i = 0; i < words.length; i++) if (text.indexOf(words[i]) !== -1) return true;
    return false;
  }

  function digits(text) {
    var match = text.match(/(\d{1,2})(?::(\d{2}))?/);
    if (!match) return null;
    var hour = parseInt(match[1], 10);
    var minute = match[2] ? parseInt(match[2], 10) : 0;
    if (isNaN(hour) || hour > 23) return null;
    return { hour: hour, minute: minute };
  }

  function pad(value) { return (value < 10 ? "0" : "") + value; }

  function ar(value) {
    return String(value).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[Number(d)]; });
  }

  function timeLabel(job) {
    if (job.every === "hour") return "كل ساعة";
    if (job.every === "week") return "كل أسبوع " + (job.time || "08:00");
    var hour = parseInt(String(job.time || "08:00").split(":")[0], 10);
    var suffix = hour < 12 ? "الصبح" : (hour < 17 ? "بعد الضهر" : "بالليل");
    var shown = hour % 12 === 0 ? 12 : hour % 12;
    return "كل يوم " + ar(shown) + " " + suffix;
  }

  // ---------------------------------------------------------- الفهم
  function parseTask(raw) {
    var text = normalize(raw);
    if (!text || text.length < 4) {
      return { error: "اكتب المهمة الأول — مثلاً: راقب سعر الذهب كل يوم وقولّي." };
    }

    var job = { id: "task-" + Date.now().toString(36), kind: "", params: {}, every: "day", time: "08:00", notify: true };

    // الميعاد
    if (has(text, ["كل ساعه", "كل ساعة", "كل ساعتين"])) job.every = "hour";
    if (has(text, ["كل اسبوع", "كل أسبوع", "اسبوعيا"])) job.every = "week";
    if (has(text, ["كل صباح", "كل الصبح", "الصبح بدري", "بدري"])) { job.every = "day"; job.time = "07:00"; }
    var found = digits(text);
    if (found && !has(text, ["عيار", "٢٤", "21", "18"])) {
      var hour = found.hour;
      if (has(text, ["بالليل", "مساء", "مساءا", "بعد الضهر", "العصر"]) && hour < 12) hour += 12;
      if (has(text, ["الصبح", "صباحا", "صبح"]) && hour === 12) hour = 0;
      job.time = pad(hour) + ":" + pad(found.minute);
    }
    if (has(text, ["قولي", "قوللى", "ابعتلي", "بلغني", "نبهني", "خبرني", "راسلني", "قول"])) job.notify = true;

    // النوع
    var urlMatch = raw.match(/https?:\/\/[^\s]+/);
    if (has(text, ["اخبار", "عناوين", "ملخص", "جديد عن"])) {
      job.kind = "news";
      var topic = "";
      var about = text.split(" عن ");
      if (about.length > 1) topic = about[1];
      if (!topic) {
        topic = text
          .replace(/كل (يوم|صباح|ساعه|اسبوع)/g, " ")
          .replace(/(قولي|قوللى|ابعتلي|بلغني|نبهني|خبرني|راسلني)/g, " ")
          .replace(/(ملخص|اخبار|عناوين|جديد)/g, " ")
          .replace(/\b(لي|لى|علي|في|من|و)\b/g, " ")
          .replace(/\s+/g, " ")
          .trim();
      }
      job.params.topic = topic || "مصر";
      job.params.limit = 5;
      job.title = "أخبار " + job.params.topic;
    } else if (has(text, ["ذهب", "دهب"])) {
      job.kind = "gold";
      job.title = "سعر الذهب";
    } else if (has(text, ["بيتكوين", "بتكوين", "ايثيريوم", "ايثريوم", "سولانا", "دوجكوين", "عملات رقميه", "كريبتو", "كربتو", "رقميه"])) {
      job.kind = "crypto";
      var ids = [];
      if (has(text, ["بيتكوين", "بتكوين"])) ids.push("bitcoin");
      if (has(text, ["ايثيريوم", "ايثريوم"])) ids.push("ethereum");
      if (has(text, ["سولانا"])) ids.push("solana");
      if (has(text, ["دوجكوين"])) ids.push("dogecoin");
      job.params.ids = ids.length ? ids : ["bitcoin", "ethereum"];
      job.title = "أسعار العملات الرقمية";
    } else if (has(text, ["دولار", "يورو", "ريال", "درهم", "استرليني", "عمله", "عملات", "جنيه مقابل"])) {
      job.kind = "rates";
      var show = [];
      if (has(text, ["دولار"])) show.push("USD");
      if (has(text, ["يورو"])) show.push("EUR");
      if (has(text, ["ريال"])) show.push("SAR");
      if (has(text, ["درهم"])) show.push("AED");
      if (has(text, ["استرليني"])) show.push("GBP");
      job.params.show = show.length ? show : ["USD", "EUR", "SAR", "AED"];
      job.title = "أسعار العملات";
    } else if (has(text, ["طقس", "الجو", "حراره", "حرارة"])) {
      job.kind = "weather";
      var city = "الجيزة";
      [["القاهره", "القاهرة"], ["الاسكندريه", "الإسكندرية"], ["الجيزه", "الجيزة"], ["المنصوره", "المنصورة"],
       ["اسوان", "أسوان"], ["الاقصر", "الأقصر"], ["طنطا", "طنطا"], ["بورسعيد", "بورسعيد"], ["الاسماعيليه", "الإسماعيلية"]]
        .forEach(function (pair) {
          var key = pair[0].replace(/^ال/, "");
          if (text.indexOf(pair[0]) !== -1 || text.indexOf(key) !== -1) city = pair[1];
        });
      job.params.city = city;
      job.title = "الطقس في " + city;
    } else if (urlMatch) {
      job.kind = "page_watch";
      job.params.url = urlMatch[0];
      job.title = "متابعة صفحة";
    } else if (has(text, ["موقعي", "التطبيق", "حاله الموقع", "شغال"])) {
      job.kind = "status";
      job.params.sites = ["https://yy01035336255-svg.github.io/core/"];
      job.title = "حالة الموقع";
    } else {
      return {
        error: "مش فاهم المهمة دي. جرّب: «راقب سعر الذهب كل يوم وقولّي» أو «كل صباح ابعتلي ملخص أخبار الذهب» أو «تابع البيتكوين كل ساعة»."
      };
    }

    job.enabled = true;
    job.source = "app";
    return { job: job };
  }

  function describe(job) {
    var what = job.title || KIND_LABEL[job.kind] || job.kind;
    if (job.kind === "news") what = "أخبار «" + job.params.topic + "»";
    if (job.kind === "crypto") what = "أسعار " + job.params.ids.map(function (id) {
      return { bitcoin: "بيتكوين", ethereum: "إيثيريوم", solana: "سولانا", dogecoin: "دوجكوين" }[id] || id;
    }).join(" و");
    var parts = [];
    parts.push(what);
    parts.push(timeLabel(job));
    parts.push(job.notify ? "والتقرير يوصلك هنا" : "من غير تنبيه");
    return parts.join(" — ");
  }

  // ---------------------------------------------------------- التخزين
  function loadTasks() {
    try {
      var list = JSON.parse(store.get(TASKS_KEY, "[]"));
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  function saveTasks(list) { store.set(TASKS_KEY, JSON.stringify(list.slice(0, 40))); }

  function loadReports() {
    try {
      var list = JSON.parse(store.get(REPORTS_KEY, "[]"));
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  function saveReports(list) { store.set(REPORTS_KEY, JSON.stringify(list.slice(0, MAX_REPORTS))); }

  function addReport(report) {
    var list = loadReports();
    list.unshift(report);
    saveReports(list);
    renderList();
  }

  // ---------------------------------------------------------- جيت هاب
  function token() { return store.get(TOKEN_KEY, ""); }

  function ghHeaders() {
    return {
      "Authorization": "Bearer " + token(),
      "Accept": "application/vnd.github+json",
      "Content-Type": "application/json"
    };
  }

  function b64encode(text) {
    var bytes = new TextEncoder().encode(text);
    var binary = "";
    for (var i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }

  function b64decode(text) {
    var binary = atob(String(text || "").replace(/\s/g, ""));
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  async function ghReadJobs() {
    var response = await fetch("https://api.github.com/repos/" + OWNER + "/" + REPO + "/contents/" + JOBS_PATH + "?ref=" + BRANCH, { headers: ghHeaders() });
    if (!response.ok) throw new Error("قراءة المهام من جيت هاب فشلت (" + response.status + ")");
    var data = await response.json();
    var text = b64decode(data.content);
    return { sha: data.sha, config: JSON.parse(text) };
  }

  async function ghWriteJobs(config, sha, message) {
    var response = await fetch("https://api.github.com/repos/" + OWNER + "/" + REPO + "/contents/" + JOBS_PATH, {
      method: "PUT",
      headers: ghHeaders(),
      body: JSON.stringify({
        message: message || "agent task from the app",
        content: b64encode(JSON.stringify(config, null, 2) + "\n"),
        sha: sha,
        branch: BRANCH
      })
    });
    if (!response.ok) {
      var detail = "";
      try { detail = (await response.json()).message || ""; } catch (e) {}
      throw new Error("الرفع لجيت هاب فشل (" + response.status + (detail ? " — " + detail : "") + ")");
    }
    return response.json();
  }

  async function pushTask(job) {
    if (!token()) throw new Error("مفيش توكن جيت هاب محفوظ.");
    var remote = await ghReadJobs();
    var config = remote.config || { version: 1, timezone: "Africa/Cairo", jobs: [] };
    var jobs = Array.isArray(config.jobs) ? config.jobs : [];
    var index = -1;
    for (var i = 0; i < jobs.length; i++) if (jobs[i].id === job.id) index = i;
    if (index >= 0) jobs[index] = job; else jobs.push(job);
    config.jobs = jobs;
    config.note = config.note || "مهام الأتمتة بتتنفذ من GitHub Actions، والسكربت بيشغّل اللي وقته جه بس.";
    await ghWriteJobs(config, remote.sha, "مهمة جديدة من التطبيق: " + job.title);
    return true;
  }

  async function removeTaskRemote(jobId) {
    if (!token()) return false;
    var remote = await ghReadJobs();
    var config = remote.config || {};
    config.jobs = (config.jobs || []).filter(function (job) { return job.id !== jobId; });
    await ghWriteJobs(config, remote.sha, "مسح مهمة: " + jobId);
    return true;
  }

  async function dispatchRun() {
    if (!token()) throw new Error("مفيش توكن جيت هاب محفوظ.");
    var response = await fetch("https://api.github.com/repos/" + OWNER + "/" + REPO + "/actions/workflows/" + WORKFLOW + "/dispatches", {
      method: "POST",
      headers: ghHeaders(),
      body: JSON.stringify({ ref: BRANCH })
    });
    if (!response.ok && response.status !== 204) throw new Error("التشغيل الفوري فشل (" + response.status + ")");
    return true;
  }

  // ---------------------------------------------------------- تشغيل في المتصفح (للمهام اللي مصادرها بتسمح)
  async function runInline(job) {
    if (job.kind === "gold") {
      var data = await fetchJson("https://api.coingecko.com/api/v3/simple/price?ids=pax-gold&vs_currencies=usd,egp");
      var row = (data && data["pax-gold"]) || {};
      if (!row.egp) throw new Error("مصدر سعر الذهب مش راجع دلوقتي.");
      var gram24 = row.egp / 31.1035;
      return "سعر الذهب دلوقتي:\n• الأونصة: " + Math.round(row.usd) + " دولار ≈ " + Math.round(row.egp) + " جنيه" +
        "\n• الجرام عيار ٢٤: " + Math.round(gram24) + " جنيه" +
        "\n• الجرام عيار ٢١: " + Math.round(gram24 * 0.875) + " جنيه" +
        "\n• الجرام عيار ١٨: " + Math.round(gram24 * 0.75) + " جنيه";
    }
    if (job.kind === "crypto") {
      var ids = (job.params.ids || ["bitcoin"]).join(",");
      var coins = await fetchJson("https://api.coingecko.com/api/v3/simple/price?ids=" + ids + "&vs_currencies=usd,egp");
      var lines = ["أسعار العملات الرقمية دلوقتي:"];
      (job.params.ids || ["bitcoin"]).forEach(function (id) {
        var row2 = coins[id] || {};
        if (!row2.usd) return;
        lines.push("• " + id + ": " + Math.round(row2.usd) + " دولار" + (row2.egp ? " ≈ " + Math.round(row2.egp) + " جنيه" : ""));
      });
      return lines.join("\n");
    }
    if (job.kind === "rates") {
      var fx = await fetchJson("https://open.er-api.com/v6/latest/EGP");
      if (!fx || fx.result !== "success") throw new Error("مصدر العملات مش راجع دلوقتي.");
      var out = ["الجنيه مقابل العملات (١ وحدة أجنبية = كام جنيه):"];
      (job.params.show || ["USD", "EUR"]).forEach(function (code) {
        if (fx.rates && fx.rates[code]) out.push("• " + code + " = " + (1 / fx.rates[code]).toFixed(2) + " جنيه");
      });
      return out.join("\n");
    }
    return "";
  }

  function fetchJson(url) {
    return fetch(url + (url.indexOf("?") === -1 ? "?" : "&") + "t=" + Date.now(), { cache: "no-store" })
      .then(function (response) { return response.ok ? response.json() : null; })
      .catch(function () { return null; });
  }

  // ---------------------------------------------------------- الرسم
  var statusEl, previewEl, listEl;

  function setStatus(text, kind) {
    if (!statusEl) return;
    statusEl.textContent = text || "";
    statusEl.className = "status" + (kind ? " " + kind : "");
  }

  function renderPreview(job) {
    if (!previewEl) return;
    previewEl.innerHTML = "";
    var box = el("div", "task-preview-box");
    box.appendChild(el("p", "task-preview-line", "هفهمها كده: " + describe(job)));
    var actions = el("div", "actions");
    var yes = el("button", "mini primary", "أيوه، ضيفها");
    yes.type = "button";
    yes.addEventListener("click", function () { commit(job); });
    var no = el("button", "mini", "لأ، مش كده");
    no.type = "button";
    no.addEventListener("click", function () { previewEl.innerHTML = ""; setStatus(""); });
    actions.appendChild(yes);
    actions.appendChild(no);
    box.appendChild(actions);
    previewEl.appendChild(box);
  }

  async function commit(job) {
    var tasks = loadTasks();
    tasks.unshift(job);
    saveTasks(tasks);
    previewEl.innerHTML = "";
    var input = $("task-input");
    if (input) input.value = "";
    renderList();

    if (!token()) {
      setStatus("اتحفظت على الجهاز. عشان تشتغل لوحدها من غير ما التطبيق مفتوح، حط توكن جيت هاب تحت (مرة واحدة).", "bad");
      return;
    }
    setStatus("برفعها على جيت هاب…");
    try {
      await pushTask(job);
      setStatus("اترفعت ✓ — هتشتغل لوحدها على ميعادها، والتقرير هيوصلك هنا.", "ok");
      // شغّلها مرة على طول عشان تشوف نتيجة
      try {
        await dispatchRun();
        setStatus("اترفعت ✓ وشغّلتها دلوقتي — التقرير بيوصل في خلال دقيقة.", "ok");
      } catch (error) {
        setStatus("اترفعت ✓ — بس التشغيل الفوري مش متاح (" + error.message + ").", "ok");
      }
    } catch (error) {
      setStatus(error.message, "bad");
    }
  }

  function renderList() {
    if (!listEl) return;
    listEl.innerHTML = "";
    var tasks = loadTasks();
    var reports = loadReports();

    if (reports.length) {
      var reportBox = el("div", "task-reports");
      reportBox.appendChild(el("h3", "", "آخر نتايج المهام"));
      reports.slice(0, 3).forEach(function (report) {
        var row = el("div", "task-report");
        row.appendChild(el("div", "task-report-head", report.title + " · " + report.at));
        String(report.text || "").split("\n").forEach(function (line) {
          if (line.trim()) row.appendChild(el("p", "task-report-line", line));
        });
        reportBox.appendChild(row);
      });
      listEl.appendChild(reportBox);
    }

    if (!tasks.length) {
      listEl.appendChild(el("p", "muted", "مفيش مهام من عندك لسه. اكتب واحدة فوق."));
      return;
    }
    tasks.forEach(function (job) {
      var row = el("div", "task-row");
      var head = el("div", "task-head");
      head.appendChild(el("span", "task-title", job.title));
      head.appendChild(el("span", "task-when", describe(job)));
      row.appendChild(head);
      var actions = el("div", "task-actions");

      var run = el("button", "mini", "شغّلها دلوقتي");
      run.type = "button";
      run.addEventListener("click", function () { runNow(job, run); });
      actions.appendChild(run);

      var toggle = el("button", "mini", job.enabled ? "وقّفها" : "شغّلها");
      toggle.type = "button";
      toggle.addEventListener("click", async function () {
        job.enabled = !job.enabled;
        var list = loadTasks().map(function (item) { return item.id === job.id ? job : item; });
        saveTasks(list);
        renderList();
        if (token()) {
          try { await pushTask(job); setStatus(job.enabled ? "اتشغلت ✓" : "اتوقفت ✓", "ok"); }
          catch (error) { setStatus(error.message, "bad"); }
        }
      });
      actions.appendChild(toggle);

      var del = el("button", "mini", "امسحها");
      del.type = "button";
      del.addEventListener("click", async function () {
        saveTasks(loadTasks().filter(function (item) { return item.id !== job.id; }));
        renderList();
        if (token()) {
          try { await removeTaskRemote(job.id); setStatus("اتمسحت من جيت هاب ✓", "ok"); }
          catch (error) { setStatus(error.message, "bad"); }
        }
      });
      actions.appendChild(del);

      row.appendChild(actions);
      listEl.appendChild(row);
    });
  }

  async function runNow(job, button) {
    if (button) { button.disabled = true; button.textContent = "بشغّل…"; }
    setStatus("بشغّل «" + job.title + "»…");
    try {
      var text = await runInline(job);
      if (text) {
        addReport({ title: job.title, text: text, at: new Date().toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "short" }), kind: job.kind });
        setStatus("خلصت ✓ — النتيجة تحت.", "ok");
      } else if (token()) {
        await dispatchRun();
        setStatus("شغّلتها على جيت هاب — التقرير بيوصلك في تاب التنبيهات في خلال دقيقة.", "ok");
      } else {
        setStatus("المهمة دي محتاجة جيت هاب. حط التوكن تحت وشغّلها تاني.", "bad");
      }
    } catch (error) {
      setStatus(error.message, "bad");
    }
    if (button) { button.disabled = false; button.textContent = "شغّلها دلوقتي"; }
  }

  // ---------------------------------------------------------- التركيب
  function init() {
    var input = $("task-input");
    var addBtn = $("task-add");
    statusEl = $("task-status");
    previewEl = $("task-preview");
    listEl = $("task-list");
    if (!input || !addBtn || !listEl) return;

    addBtn.addEventListener("click", function () {
      var result = parseTask(input.value);
      if (result.error) { setStatus(result.error, "bad"); previewEl.innerHTML = ""; return; }
      setStatus("");
      renderPreview(result.job);
    });

    input.addEventListener("keydown", function (event) {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        addBtn.click();
      }
    });

    var helpBtn = $("task-help");
    if (helpBtn) {
      helpBtn.addEventListener("click", function () {
        setStatus("أفهم: سعر الذهب، العملات الرقمية، أسعار العملات، أخبار عن موضوع، الطقس، حالة الموقع، ومتابعة أي رابط. وأفهم «كل ساعة / كل يوم / كل صباح / كل أسبوع / الساعة ٩».");
      });
    }

    var tokenInput = $("gh-token");
    var tokenSave = $("gh-token-save");
    var tokenStatus = $("gh-token-status");
    if (tokenInput && tokenSave) {
      tokenInput.value = token() ? "••••••••" : "";
      tokenSave.addEventListener("click", function () {
        var value = tokenInput.value.trim();
        if (!value || value.indexOf("•") === 0) {
          if (tokenStatus) { tokenStatus.textContent = token() ? "في توكن محفوظ بالفعل." : "الصق التوكن الأول."; tokenStatus.className = "status"; }
          return;
        }
        store.set(TOKEN_KEY, value);
        tokenInput.value = "••••••••";
        if (tokenStatus) { tokenStatus.textContent = "اتحفظ ✓ — المهام هتشتغل لوحدها."; tokenStatus.className = "status ok"; }
        setStatus("التوكن اتحفظ ✓ — أي مهمة تضيفها هتترفع وتشتغل لوحدها.", "ok");
      });
    }

    renderList();
  }

  try { init(); } catch (error) { console.error("agent tasks failed", error); }

  window.CoreTasks = { parse: parseTask, describe: describe, load: loadTasks, push: pushTask, dispatch: dispatchRun, remove: removeTaskRemote };
})();
