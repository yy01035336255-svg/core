/* أدوات البوت — الواجهة. المنطق كله في bot-core.js (window.BOTCORE). */
(function () {
  "use strict";
  var B = window.BOTCORE;
  var $ = function (id) { return document.getElementById(id); };
  var TOOLS = ["widget", "tg", "dc", "gen"];
  var KEY = "bots.config.v1";

  var SAMPLE = {
    name: "بوت المساعدة",
    greeting: "أهلاً بيك! اسأل عن الأسعار أو التوصيل وأنا أجاوب.",
    fallback: "مش عندي إجابة للسؤال ده. كلّمنا على 01000000000.",
    entries: [
      { q: "إزاي أعمل أوردر؟", a: "من صفحة المنتجات: اختار اللي عايزه، ضيفه للسلة، وبعدين ابعت الأوردر.", keys: ["اوردر", "طلب", "اشتري"] },
      { q: "السعر كام؟", a: "الأسعار من ٥٠ جنيه، والتوصيل ٢٠ جنيه.", keys: ["سعر", "بكام", "اسعار"] },
      { q: "التوصيل بياخد قد إيه؟", a: "من ساعة لتلاتة حسب المنطقة.", keys: ["توصيل", "شحن"] }
    ]
  };

  /* ---------- تنقّل ---------- */
  function show(name) {
    TOOLS.forEach(function (t) { var s = $("tool-" + t); if (s) s.hidden = t !== name; });
    var home = !name;
    ["grid", "home", "note"].forEach(function (id) { var n = $(id); if (n) n.hidden = !home; });
    if (name) window.scrollTo(0, 0);
    document.title = (home ? "أدوات البوت" : $("tool-" + name).querySelector("h2").textContent) + " — مستر يوسف";
  }
  function fromHash() {
    var h = String(location.hash || "").replace(/^#/, "");
    show(TOOLS.indexOf(h) > -1 ? h : "");
  }
  window.addEventListener("hashchange", fromHash);
  document.querySelectorAll("[data-open]").forEach(function (b) {
    b.addEventListener("click", function () {
      var t = b.getAttribute("data-open");
      if (location.hash !== "#" + t) location.hash = "#" + t; else show(t);
    });
  });
  document.querySelectorAll("[data-close]").forEach(function (b) {
    b.addEventListener("click", function () {
      history.replaceState(null, "", location.pathname);
      show(""); window.scrollTo(0, 0);
    });
  });

  var toast = document.createElement("div");
  toast.className = "toast";
  document.body.appendChild(toast);
  function say(m) {
    toast.textContent = m; toast.classList.add("show");
    clearTimeout(say.t); say.t = setTimeout(function () { toast.classList.remove("show"); }, 1500);
  }
  function copyText(text) {
    if (!text) { say("مفيش حاجة تتنسخ"); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { say("اتنسخ ✓"); }, fallback);
    } else fallback();
    function fallback() {
      try {
        var ta = document.createElement("textarea");
        ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
        document.body.appendChild(ta); ta.select();
        var ok = document.execCommand("copy");
        document.body.removeChild(ta);
        say(ok ? "اتنسخ ✓" : "مش قادر أنسخ — حدّد بإيدك");
      } catch (e) { say("مش قادر أنسخ — حدّد بإيدك"); }
    }
  }

  /* ---------- الإعدادات ---------- */
  var cfg = load();
  function load() {
    try {
      var raw = JSON.parse(localStorage.getItem(KEY) || "null");
      if (raw && Array.isArray(raw.entries) && raw.entries.length) return B.cleanConfig(raw);
    } catch (e) {}
    return B.cleanConfig(SAMPLE);
  }
  function save() {
    cfg = B.cleanConfig(cfg);
    try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) {}
  }

  /* ---------- قايمة الأسئلة ---------- */
  function renderFaq() {
    var box = $("faqList");
    box.innerHTML = "";
    cfg.entries.forEach(function (e, i) {
      var item = document.createElement("div");
      item.className = "item";
      var q = document.createElement("input");
      q.value = e.q; q.placeholder = "السؤال زي ما العميل بيكتبه";
      q.setAttribute("aria-label", "السؤال " + (i + 1));
      var a = document.createElement("textarea");
      a.value = e.a; a.placeholder = "الرد";
      a.setAttribute("aria-label", "الرد " + (i + 1));
      var k = document.createElement("input");
      k.value = (e.keys || []).join(", "); k.placeholder = "كلمات مفتاحية (فاصلة بينهم)";
      k.setAttribute("aria-label", "كلمات مفتاحية " + (i + 1));
      var row = document.createElement("div");
      row.className = "row";
      var del = document.createElement("button");
      del.className = "del"; del.type = "button"; del.textContent = "امسح السؤال";
      del.addEventListener("click", function () {
        cfg.entries.splice(i, 1); save(); renderFaq();
      });
      row.appendChild(del);
      item.appendChild(q); item.appendChild(a); item.appendChild(k); item.appendChild(row);
      q.addEventListener("input", function () { cfg.entries[i].q = q.value; save(); });
      a.addEventListener("input", function () { cfg.entries[i].a = a.value; save(); });
      k.addEventListener("input", function () {
        cfg.entries[i].keys = k.value.split(",").map(function (x) { return x.trim(); }).filter(Boolean);
        save();
      });
      box.appendChild(item);
    });
    $("wMeta").textContent = cfg.entries.length + " سؤال محفوظ على جهازك";
  }
  $("wName").value = cfg.name;
  $("wGreet").value = cfg.greeting;
  $("wFallback").value = cfg.fallback;
  ["wName", "wGreet", "wFallback"].forEach(function (id) {
    $(id).addEventListener("input", function () {
      if (id === "wName") cfg.name = $(id).value;
      if (id === "wGreet") cfg.greeting = $(id).value;
      if (id === "wFallback") cfg.fallback = $(id).value;
      save();
    });
  });
  $("faqAdd").addEventListener("click", function () {
    cfg.entries.push({ q: "", a: "", keys: [] });
    save(); renderFaq();
  });
  $("faqReset").addEventListener("click", function () {
    cfg = B.cleanConfig(SAMPLE); save();
    $("wName").value = cfg.name; $("wGreet").value = cfg.greeting; $("wFallback").value = cfg.fallback;
    renderFaq(); say("رجّع المثال");
  });
  renderFaq();

  /* ---------- 1) بوت الويب ---------- */
  function baseOrigin() {
    var p = location.pathname;
    var i = p.indexOf("/bots/");
    var root = i > -1 ? p.slice(0, i + 1) : "/core/";
    return location.origin + root;
  }
  var lastCode = "";
  $("wBuild").addEventListener("click", function () {
    $("wErr").textContent = "";
    save();
    if (!cfg.entries.length) { $("wErr").textContent = "ضيف سؤال وجواب واحد على الأقل."; return; }
    var empty = cfg.entries.filter(function (e) { return !e.q || !e.a; });
    if (empty.length) { $("wErr").textContent = "فيه " + empty.length + " سؤال ناقص (سؤال أو رد فاضي)."; return; }
    lastCode = B.widgetSnippet(baseOrigin(), cfg);
    $("wCode").value = lastCode;
    $("wCopy").disabled = false;
    $("wDemo").disabled = false;
    $("wMeta").textContent = cfg.entries.length + " سؤال · " + lastCode.length + " حرف";
    say("البوت جاهز ✓");
  });
  $("wCopy").addEventListener("click", function () { copyText(lastCode); });
  $("wDemo").addEventListener("click", function () {
    window.open("demo.html#" + B.encodeConfig(cfg), "_blank", "noopener");
  });

  /* ---------- أدوات مساعدة للشبكة ---------- */
  function api(path, opts) {
    return fetch(path, opts).then(function (r) {
      return r.text().then(function (t) {
        var j = null;
        try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
        return { ok: r.ok, status: r.status, body: j, text: t };
      });
    });
  }
  function logTo(id, text) {
    var box = $(id);
    var line = document.createElement("div");
    var t = document.createElement("span");
    t.className = "t";
    t.textContent = new Date().toLocaleTimeString("en-GB");
    line.appendChild(t);
    line.appendChild(document.createTextNode(" " + text));
    box.appendChild(line);
    box.scrollTop = box.scrollHeight;
  }

  /* ---------- 2) تيليجرام ---------- */
  var tgToken = "";
  var tgRunning = false;
  var tgOffset = 0;
  var TG_API = "https://api.telegram.org";
  try {
    var saved = localStorage.getItem("bots.tg.token");
    if (saved) { tgToken = saved; $("tgToken").value = saved; $("tgSave").checked = true; }
  } catch (e) {}
  $("tgToken").addEventListener("input", function () {
    tgToken = $("tgToken").value.trim();
    if ($("tgSave").checked) { try { localStorage.setItem("bots.tg.token", tgToken); } catch (e) {} }
  });
  $("tgSave").addEventListener("change", function () {
    try {
      if ($("tgSave").checked) localStorage.setItem("bots.tg.token", tgToken);
      else localStorage.removeItem("bots.tg.token");
    } catch (e) {}
  });
  $("tgForget").addEventListener("click", function () {
    tgToken = ""; $("tgToken").value = "";
    try { localStorage.removeItem("bots.tg.token"); } catch (e) {}
    $("tgState").textContent = "التوكن اتنسى.";
    say("اتمسح");
  });
  function tgCall(method, body) {
    return api(TG_API + "/bot" + tgToken + "/" + method, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body || {})
    });
  }
  function tgValid() {
    if (!tgToken) { $("tgErr").textContent = "الصق توكن البوت الأول (من @BotFather)."; return false; }
    if (!/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(tgToken)) {
      $("tgErr").textContent = "شكل التوكن غلط — لازم يكون أرقام:حروف (زي 123456789:AAH…).";
      return false;
    }
    $("tgErr").textContent = "";
    return true;
  }
  async function tgTest() {
    if (!tgValid()) return;
    $("tgState").textContent = "بجرّب التوكن…";
    try {
      var r = await tgCall("getMe");
      if (r.body && r.body.ok) {
        var u = r.body.result || {};
        $("tgState").innerHTML = 'التوكن شغال — البوت <b>@' + esc(u.username || "") + "</b>" +
          '<span class="badge ok">متأكد من تيليجرام</span>';
        logTo("tgLog", "getMe → @" + (u.username || "") + " ✓");
        return true;
      }
      $("tgState").textContent = "تيليجرام رفض التوكن: " + ((r.body && r.body.description) || ("HTTP " + r.status));
      return false;
    } catch (e) {
      $("tgState").textContent = "مش قادر أوصل لتيليجرام من المتصفح: " + (e && e.message);
      return false;
    }
  }
  $("tgTest").addEventListener("click", tgTest);

  function tgReply(text) {
    if (/^\/(start|help)$/i.test(text.trim())) return cfg.greeting;
    var m = B.matchFaq(cfg.entries, text);
    return m.matched ? m.answer : cfg.fallback;
  }
  async function tgLoop() {
    while (tgRunning) {
      var r = null;
      try {
        r = await tgCall("getUpdates", { offset: tgOffset, timeout: 20 });
      } catch (e) {
        logTo("tgLog", "الشبكة قطعت — بحاول تاني بعد ٣ ثواني");
        await sleep(3000);
        continue;
      }
      if (!tgRunning) break;
      if (!r.body || !r.body.ok) {
        logTo("tgLog", "تيليجرام رفض: " + ((r.body && r.body.description) || ("HTTP " + r.status)));
        await sleep(3000);
        continue;
      }
      var list = r.body.result || [];
      for (var i = 0; i < list.length; i++) {
        var msg = B.telegramMessage(list[i]);
        tgOffset = Math.max(tgOffset, (list[i].update_id || 0) + 1);
        if (!msg) continue;
        var answer = tgReply(msg.text);
        await tgCall("sendMessage", { chat_id: msg.chatId, text: answer });
        logTo("tgLog", "من " + (msg.fromName || msg.chatId) + ": «" + msg.text.slice(0, 40) + "» → رد");
      }
    }
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  $("tgStart").addEventListener("click", async function () {
    if (tgRunning) return;
    if (!tgValid()) return;
    var ok = await tgTest();
    if (!ok) return;
    tgRunning = true;
    $("tgStart").disabled = true; $("tgStop").disabled = false;
    $("tgState").innerHTML = 'شغّال — بيرد دلوقتي<span class="badge ok">مستمع</span>';
    logTo("tgLog", "بدأت الردود. ابعت رسالة للبوت في تيليجرام.");
    tgLoop();
  });
  $("tgStop").addEventListener("click", function () {
    tgRunning = false;
    $("tgStart").disabled = false; $("tgStop").disabled = true;
    $("tgState").textContent = "اتوقّف.";
    logTo("tgLog", "وقّفت الردود.");
  });

  /* ---------- 3) ديسكورد ---------- */
  var DC_API = "https://discord.com/api/v10";
  var dcRunning = false;
  var dcLast = "";
  function dcHeaders() { return { "Authorization": "Bot " + $("dcToken").value.trim(), "Content-Type": "application/json" }; }
  $("dcForget").addEventListener("click", function () {
    $("dcToken").value = ""; $("dcChannel").value = "";
    $("dcState").textContent = "اتمسح."; say("اتمسح");
  });
  async function dcTest() {
    var tok = $("dcToken").value.trim();
    if (!tok) { $("dcErr").textContent = "الصق توكن البوت الأول."; return false; }
    $("dcErr").textContent = "";
    $("dcState").textContent = "بجرّب التوكن…";
    try {
      var r = await api(DC_API + "/users/@me", { headers: dcHeaders() });
      if (r.ok && r.body && r.body.username) {
        $("dcState").innerHTML = 'التوكن شغال — البوت <b>' + esc(r.body.username) + "</b>" +
          '<span class="badge ok">متأكد من ديسكورد</span>';
        logTo("dcLog", "users/@me → " + r.body.username + " ✓");
        return true;
      }
      $("dcState").textContent = "ديسكورد رفض التوكن: " + ((r.body && (r.body.message || r.body.error)) || ("HTTP " + r.status));
      return false;
    } catch (e) {
      $("dcState").textContent = "مش قادر أوصل لديسكورد: " + (e && e.message);
      return false;
    }
  }
  $("dcTest").addEventListener("click", dcTest);
  async function dcLoop() {
    var ch = $("dcChannel").value.trim();
    while (dcRunning) {
      var url = DC_API + "/channels/" + ch + "/messages?limit=10" + (dcLast ? "&after=" + dcLast : "");
      var r = null;
      try { r = await api(url, { headers: dcHeaders() }); } catch (e) { await sleep(5000); continue; }
      if (!dcRunning) break;
      if (r.status === 429) { await sleep(6000); continue; }
      if (!r.ok || !Array.isArray(r.body)) {
        logTo("dcLog", "ديسكورد رفض: " + ((r.body && r.body.message) || ("HTTP " + r.status)));
        await sleep(5000);
        continue;
      }
      var msgs = r.body.slice().sort(function (a, b) { return a.id > b.id ? 1 : -1; });
      for (var i = 0; i < msgs.length; i++) {
        var m = msgs[i];
        dcLast = m.id;
        if (!m.content || (m.author && m.author.bot)) continue;
        var mm = B.matchFaq(cfg.entries, m.content);
        var answer = mm.matched ? mm.answer : cfg.fallback;
        await api(DC_API + "/channels/" + ch + "/messages", {
          method: "POST", headers: dcHeaders(),
          body: JSON.stringify({ content: answer, message_reference: { message_id: m.id } })
        });
        logTo("dcLog", "رد على: «" + m.content.slice(0, 40) + "»");
      }
      await sleep(4000);
    }
  }
  $("dcStart").addEventListener("click", async function () {
    if (dcRunning) return;
    if (!$("dcChannel").value.trim()) { $("dcErr").textContent = "محتاج ايدي القناة كمان."; return; }
    var ok = await dcTest();
    if (!ok) return;
    dcRunning = true;
    $("dcStart").disabled = true; $("dcStop").disabled = false;
    $("dcState").innerHTML = 'شغّال — بيراقب القناة<span class="badge ok">مستمع</span>';
    logTo("dcLog", "بدأت المراقبة.");
    dcLoop();
  });
  $("dcStop").addEventListener("click", function () {
    dcRunning = false;
    $("dcStart").disabled = false; $("dcStop").disabled = true;
    $("dcState").textContent = "اتوقّف.";
    logTo("dcLog", "وقّفت.");
  });

  /* ---------- 4) مولّد الكود ---------- */
  var genCode = "";
  $("genRun").addEventListener("click", function () {
    save();
    var kind = $("genKind").value;
    genCode = kind === "dc" ? B.generateDiscordBot(cfg) : B.generateTelegramBot(cfg);
    $("genCode").value = genCode;
    $("genCopy").disabled = false;
    $("genDl").disabled = false;
    $("genMeta").textContent = genCode.split("\n").length + " سطر · " + cfg.entries.length + " قاعدة";
    var how = kind === "dc"
      ? [["التشغيل", "DC_TOKEN=التوكن DC_CHANNEL=ايدي_القناة node bot.js"], ["محتاج", "Node 18 أو أحدث — من غير أي مكتبة"]]
      : [["التشغيل", "TG_TOKEN=التوكن node bot.js"], ["محتاج", "Node 18 أو أحدث — من غير أي مكتبة"]];
    $("genHow").innerHTML = how.map(function (h) {
      return '<div class="res"><span class="k">' + esc(h[0]) + '</span><span class="v">' + esc(h[1]) + "</span></div>";
    }).join("");
    say("الكود جاهز ✓");
  });
  $("genCopy").addEventListener("click", function () { copyText(genCode); });
  $("genDl").addEventListener("click", function () {
    var name = $("genKind").value === "dc" ? "discord-bot.js" : "telegram-bot.js";
    var blob = new Blob([genCode], { type: "text/javascript;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  });

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  fromHash();
})();
