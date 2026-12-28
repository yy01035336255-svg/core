/* ============================================================
   مستر يوسف — مهام بالعربي بتشتغل لوحدها
   ------------------------------------------------------------
   بيفهم جملة عادية زي «راقب سعر الذهب كل يوم وقولّي»، ويحطها مهمة
   في سوبابيز، وسوبابيز نفسها بتشغّلها كل ٥ دقايق (pg_cron + pg_net)
   وبترجّع التقرير هنا في تاب الأتمتة.

   مفيش أي توكن على المستخدم ولا مفتاح في المستودع: المهام مربوطة
   بحسابه بـ RLS، والجدولة جوه قاعدة البيانات نفسها.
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
  var CITY_POINTS = {
    "الجيزة": { lat: "30.01", lon: "31.21" },
    "القاهرة": { lat: "30.04", lon: "31.24" },
    "الإسكندرية": { lat: "31.20", lon: "29.92" },
    "المنصورة": { lat: "31.04", lon: "31.38" },
    "أسوان": { lat: "24.09", lon: "32.90" },
    "الأقصر": { lat: "25.69", lon: "32.64" },
    "طنطا": { lat: "30.79", lon: "31.00" },
    "بورسعيد": { lat: "31.26", lon: "32.30" },
    "الإسماعيلية": { lat: "30.60", lon: "32.27" }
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
    if (isNaN(hour) || hour > 23) return null;
    return { hour: hour, minute: match[2] ? parseInt(match[2], 10) : 0 };
  }

  function pad(value) { return (value < 10 ? "0" : "") + value; }

  function ar(value) {
    return String(value).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[Number(d)]; });
  }

  function timeLabel(job) {
    if (job.every === "hour") return "كل ساعة";
    if (job.every === "week") return "كل أسبوع " + (job.at_time || "08:00");
    var hour = parseInt(String(job.at_time || "08:00").split(":")[0], 10);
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

    var job = { kind: "", params: {}, every: "day", at_time: "08:00", notify: true };

    if (has(text, ["كل ساعه", "كل ساعة", "كل ساعتين"])) job.every = "hour";
    if (has(text, ["كل اسبوع", "كل أسبوع", "اسبوعيا"])) job.every = "week";
    if (has(text, ["كل صباح", "كل الصبح", "الصبح بدري", "بدري"])) { job.every = "day"; job.at_time = "07:00"; }
    var found = digits(text);
    if (found && !has(text, ["عيار", "٢٤", "21", "18"])) {
      var hour = found.hour;
      if (has(text, ["بالليل", "مساء", "مساءا", "بعد الضهر", "العصر"]) && hour < 12) hour += 12;
      if (has(text, ["الصبح", "صباحا", "صبح"]) && hour === 12) hour = 0;
      job.at_time = pad(hour) + ":" + pad(found.minute);
    }
    if (has(text, ["قولي", "قوللى", "ابعتلي", "بلغني", "نبهني", "خبرني", "راسلني", "قول"])) job.notify = true;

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
      job.params.topic_enc = encodeURIComponent(job.params.topic);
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
    } else if (has(text, ["دولار", "يورو", "ريال", "درهم", "استرليني", "عمله", "عملات"])) {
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
      Object.keys(CITY_POINTS).forEach(function (name) {
        var plain = normalize(name);
        if (text.indexOf(plain) !== -1) city = name;
      });
      job.params.city = city;
      job.params.lat = CITY_POINTS[city].lat;
      job.params.lon = CITY_POINTS[city].lon;
      job.title = "الطقس في " + city;
    } else if (urlMatch) {
      job.kind = "page_watch";
      job.params.url = urlMatch[0];
      job.title = "متابعة صفحة";
    } else if (has(text, ["موقعي", "التطبيق", "حاله الموقع", "شغال"])) {
      job.kind = "status";
      job.params.sites = [(window.CoreRepo && window.CoreRepo.pagesBase) || "https://yy01035336255-svg.github.io/core/"];
      job.title = "حالة الموقع";
    } else {
      return {
        error: "مش فاهم المهمة دي. جرّب: «راقب سعر الذهب كل يوم وقولّي» أو «كل صباح ابعتلي ملخص أخبار الذهب» أو «تابع البيتكوين كل ساعة»."
      };
    }

    return { job: job };
  }

  function describe(job) {
    var what = job.title || "مهمة";
    var parts = [what, timeLabel(job)];
    parts.push(job.notify ? "والتقرير يوصلك هنا" : "من غير تنبيه");
    return parts.join(" — ");
  }

  // ---------------------------------------------------------- سوبابيز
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
    if (!session) throw new Error("سجّل دخولك من ⚙️ الأول عشان المهام تشتغل لوحدها.");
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
      var message = (data && (data.message || data.msg || data.hint)) || ("HTTP " + response.status);
      throw new Error(message);
    }
    return data;
  }

  async function loadTasks() {
    var rows = await sbRest("/rest/v1/watch_tasks?select=*&order=created_at.desc");
    return Array.isArray(rows) ? rows : [];
  }

  async function addTask(job) {
    var user = sbUser();
    if (!user) throw new Error("سجّل دخولك من ⚙️ الأول.");
    var row = {
      user_id: user.id,
      title: job.title,
      kind: job.kind,
      params: job.params || {},
      every: job.every || "day",
      at_time: job.at_time || "08:00",
      enabled: true,
      notify: !!job.notify
    };
    var data = await sbRest("/rest/v1/watch_tasks", {
      method: "POST",
      headers: { "Prefer": "return=representation" },
      body: [row]
    });
    var created = Array.isArray(data) ? data[0] : data;
    if (window.YC && window.YC.fb) window.YC.fb.mirror("watch_tasks", created && created.id, row);
    return created;
  }

  async function updateTask(id, patch) {
    var out = await sbRest("/rest/v1/watch_tasks?id=eq." + id, {
      method: "PATCH",
      headers: { "Prefer": "return=minimal" },
      body: patch
    });
    if (window.YC && window.YC.fb) window.YC.fb.setDoc("watch_tasks", String(id), patch).catch(function () {});
    return out;
  }

  async function deleteTask(id) {
    var out = await sbRest("/rest/v1/watch_tasks?id=eq." + id, { method: "DELETE" });
    if (window.YC && window.YC.fb) window.YC.fb.setDoc("watch_tasks", String(id), { deleted: true }).catch(function () {});
    return out;
  }

  /* التقارير: قراءة مباشرة من Firestore — مجموعة watch_reports.
     بنرجّع حالة واضحة بدل ما القسم يفضل فاضي من غير سبب. */
  async function loadReports() {
    if (!window.YC || typeof window.YC.rest !== "function") {
      return { state: "error", rows: [], message: "طبقة Firestore مش محمّلة." };
    }
    try {
      var rows = await window.YC.rest("/rest/v1/watch_reports?select=title,kind,body,created_at&order=created_at.desc&limit=5");
      var list = Array.isArray(rows) ? rows : [];
      return list.length ? { state: "ok", rows: list } : { state: "empty", rows: [] };
    } catch (error) {
      return { state: "error", rows: [], message: String((error && error.message) || error) };
    }
  }

  function reportsMessage(state) {
    if (!state || state.state === "out") return "التقارير بتظهر لما تسجّل دخولك من ⚙️.";
    if (state.state === "error") return "مش قادر أجيب التقارير دلوقتي: " + (state.message || "خطأ غير معروف");
    return "مفيش تقارير لسه — أول تقرير يوصلك هيظهر هنا.";
  }

  // ---------------------------------------------------------- تشغيل فوري في المتصفح
  async function fetchJson(url) {
    return fetch(url + (url.indexOf("?") === -1 ? "?" : "&") + "t=" + Date.now(), { cache: "no-store" })
      .then(function (response) { return response.ok ? response.json() : null; })
      .catch(function () { return null; });
  }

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
        var coin = coins[id] || {};
        if (!coin.usd) return;
        lines.push("• " + id + ": " + Math.round(coin.usd) + " دولار" + (coin.egp ? " ≈ " + Math.round(coin.egp) + " جنيه" : ""));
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
    if (!sbUser()) {
      setStatus("سجّل دخولك من ⚙️ الأول (مرة واحدة) عشان المهام تشتغل لوحدها.", "bad");
      return;
    }
    setStatus("بحفظ المهمة…");
    try {
      await addTask(job);
      previewEl.innerHTML = "";
      var input = $("task-input");
      if (input) input.value = "";
      setStatus("اتحفظت ✓ — هتشتغل لوحدها في خلال ٥ دقايق، والتقرير يوصلك هنا.", "ok");
      await renderList();
    } catch (error) {
      setStatus(error.message, "bad");
    }
  }

  async function renderList() {
    if (!listEl) return;
    if (!sbUser()) {
      listEl.innerHTML = "";
      listEl.appendChild(el("p", "muted", "المهام بتشتغل لوحدها لما تسجّل دخولك من ⚙️ (الحساب اللي عملته). من غير دخول، تقدر تشغّل مهمة على طول من غير جدولة."));
      return;
    }
    var tasks = [];
    try {
      tasks = await loadTasks();
    } catch (error) {
      listEl.innerHTML = "";
      listEl.appendChild(el("p", "muted", "مش قادر أجيب المهام دلوقتي: " + error.message));
      return;
    }
    var reportsState = await loadReports();
    var reports = reportsState.rows || [];

    listEl.innerHTML = "";
    if (reports.length) {
      var reportBox = el("div", "task-reports");
      reportBox.appendChild(el("h3", "", "آخر نتايج المهام"));
      reports.slice(0, 3).forEach(function (report) {
        var row = el("div", "task-report");
        row.appendChild(el("div", "task-report-head", report.title + " · " + cairoDate(report.created_at)));
        var parts = splitReport(report.body);
        parts.main.forEach(function (line) {
          row.appendChild(el("p", "task-report-line", line));
        });
        if (parts.details.length) {
          var more = document.createElement("details");
          more.className = "task-report-more";
          var summary = document.createElement("summary");
          summary.textContent = "التفاصيل";
          more.appendChild(summary);
          parts.details.forEach(function (line) {
            more.appendChild(el("p", "task-report-line task-report-tech", line));
          });
          row.appendChild(more);
        }
        reportBox.appendChild(row);
      });
      listEl.appendChild(reportBox);
    } else {
      var emptyReports = el("p", "muted", reportsMessage(reportsState));
      emptyReports.setAttribute("data-reports-empty", "1");
      listEl.appendChild(emptyReports);
    }

    if (!tasks.length) {
      listEl.appendChild(el("p", "muted", "مفيش مهام لسه. اكتب واحدة فوق."));
      return;
    }

    tasks.forEach(function (task) {
      var job = {
        id: task.id,
        title: task.title,
        kind: task.kind,
        params: task.params || {},
        every: task.every,
        at_time: task.at_time,
        enabled: task.enabled,
        notify: task.notify
      };
      var row = el("div", "task-row" + (task.enabled ? "" : " off"));
      var head = el("div", "task-head");
      head.appendChild(el("span", "task-title", task.title));
      head.appendChild(el("span", "task-when", describe(job) + (task.last_run ? " · آخر مرة " + cairoDate(task.last_run) : "")));
      row.appendChild(head);

      var actions = el("div", "task-actions");
      var run = el("button", "mini", "شغّلها دلوقتي");
      run.type = "button";
      run.addEventListener("click", function () { runNow(job, run); });
      actions.appendChild(run);

      var toggle = el("button", "mini", task.enabled ? "وقّفها" : "شغّلها");
      toggle.type = "button";
      toggle.addEventListener("click", async function () {
        try { await updateTask(task.id, { enabled: !task.enabled }); await renderList(); }
        catch (error) { setStatus(error.message, "bad"); }
      });
      actions.appendChild(toggle);

      var del = el("button", "mini", "امسحها");
      del.type = "button";
      del.addEventListener("click", async function () {
        try { await deleteTask(task.id); await renderList(); setStatus("اتمسحت ✓", "ok"); }
        catch (error) { setStatus(error.message, "bad"); }
      });
      actions.appendChild(del);

      row.appendChild(actions);
      listEl.appendChild(row);
    });
  }

  /* التقرير بييجي فيه سطور مفهومة وسطور تقنية (أوامر وملفات وأكواد).
     بنعرض المفهومة بس، والتقنية تتنقل ورا «التفاصيل» عشان الكلام يبقى مقروء. */
  function splitReport(body) {
    var main = [], details = [];
    String(body || "").split("\n").forEach(function (line) {
      var value = String(line || "").trim();
      if (!value) return;
      if (isTechLine(value)) details.push(value);
      else main.push(value);
    });
    return { main: main, details: details };
  }

  function isTechLine(line) {
    if (line.indexOf("آخر الأوامر") === 0) return true;
    if (/[A-Za-z0-9+/]{16,}={0,2}/.test(line)) return true;
    if (/(^|\s)(patch|read|list|status|node|git)\s+[a-z0-9_.\/-]/i.test(line)) return true;
    if (/\.(js|mjs|json|ts|html|css)\b/.test(line)) return true;
    return false;
  }

  function cairoDate(iso) {
    var date = new Date(iso);
    if (isNaN(date.getTime())) return "";
    try {
      return date.toLocaleString("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
    } catch (e) { return iso; }
  }

  async function runNow(job, button) {
    if (button) { button.disabled = true; button.textContent = "بشغّل…"; }
    setStatus("بشغّل «" + job.title + "»…");
    try {
      var text = await runInline(job);
      if (text) {
        var box = el("div", "task-report");
        box.appendChild(el("div", "task-report-head", job.title + " · دلوقتي"));
        text.split("\n").forEach(function (line) { if (line.trim()) box.appendChild(el("p", "task-report-line", line)); });
        var holder = listEl.querySelector(".task-reports");
        if (!holder) {
          var staleEmpty = listEl.querySelector("[data-reports-empty]");
          if (staleEmpty && staleEmpty.remove) staleEmpty.remove();
          holder = el("div", "task-reports");
          holder.appendChild(el("h3", "", "آخر نتايج المهام"));
          listEl.insertBefore(holder, listEl.firstChild);
        }
        holder.insertBefore(box, holder.children[1] || null);
        setStatus("خلصت ✓ — النتيجة فوق.", "ok");
      } else if (job.id) {
        await updateTask(job.id, { last_run: null });
        setStatus("هتشتغل في خلال ٥ دقايق والتقرير يوصلك هنا.", "ok");
      } else {
        setStatus("المهمة دي بتشتغل من السيرفر — ضيفها الأول.", "bad");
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
        setStatus("أفهم: سعر الذهب، العملات الرقمية، أسعار العملات، أخبار عن موضوع، الطقس، ومتابعة أي رابط. وأفهم «كل ساعة / كل يوم / كل صباح / كل أسبوع / الساعة ٩».");
      });
    }

    document.addEventListener("core:auth-changed", function () { renderList(); });
    renderList();
  }

  try { init(); } catch (error) { console.error("agent tasks failed", error); }

  window.CoreTasks = { parse: parseTask, describe: describe, load: loadTasks, add: addTask, update: updateTask, remove: deleteTask, render: renderList };
})();

