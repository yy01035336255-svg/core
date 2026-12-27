/* ============================================================
   لوحة الإيجنت — قراءة حقيقية من سوبابيز
   ------------------------------------------------------------
   • زرار الإيقاف: عمود paused_until في agent_switch — إيقاف ٢٤ ساعة
     بيتحفظ في السيرفر، فبيفضل موقوف لو قفل الصفحة وفتحها.
   • العدّاد التنازلي بيتحسب من الوقت المحفوظ، مش من الصفحة.
   • صاحب الحساب بس هو اللي يقدر يغيّر الزرار (RLS).
   ============================================================ */
(function () {
  "use strict";

  /* المشروع القديم (Supabase) اتشال — مفيش عنوان ولا مفتاح ثابت في الكود. */
  var SB_URL = "";
  var SB_KEY = "";
  var AGENT_UID = "33441aa2-de6c-4793-aa59-b44be93c96d3";
  var PAUSE_HOURS = 24;

  function store(key) {
    try { return localStorage.getItem(key) || ""; } catch (e) { return ""; }
  }

  function session() {
    var raw = null;
    try { raw = JSON.parse(store("core.auth.session") || "null"); } catch (e) { raw = null; }
    if (raw && raw.token) return { token: raw.token, email: (raw.user && raw.user.email) || "" };
    try { raw = JSON.parse(store("core.sb.session") || "null"); } catch (e) { raw = null; }
    if (raw && raw.access_token) return { token: raw.access_token, email: (raw.user && raw.user.email) || "" };
    return null;
  }

  function rest(path, options) {
    var s = session();
    if (!SB_URL) return Promise.reject(new Error("الصفحة دي كانت بتقرا من سوبابيز القديم — اتقفل. الحالة الحقيقية في اللوحة."));
    if (!s) return Promise.reject(new Error("no-session"));
    var opts = options || {};
    return fetch(SB_URL + "/rest/v1" + path, {
      method: opts.method || "GET",
      headers: {
        apikey: SB_KEY,
        Authorization: "Bearer " + s.token,
        "Content-Type": "application/json",
        Prefer: opts.prefer || "return=representation"
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (response) {
      if (!response.ok) {
        return response.text().then(function (text) {
          var err = new Error("HTTP " + response.status + " " + String(text || "").slice(0, 100));
          err.status = response.status;
          throw err;
        });
      }
      return response.text().then(function (text) {
        try { return text ? JSON.parse(text) : null; } catch (e) { return null; }
      });
    });
  }

  function $(id) { return document.getElementById(id); }
  function esc(value) {
    return String(value == null ? "" : value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function when(value) {
    if (!value) return "";
    var d = new Date(value);
    if (isNaN(d.getTime())) return String(value);
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    return pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }
  function hhmmss(ms) {
    if (ms < 0) ms = 0;
    var total = Math.floor(ms / 1000);
    var h = Math.floor(total / 3600);
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    return pad(h) + ":" + pad(m) + ":" + pad(s);
  }

  var state = { enabled: null, pausedUntil: null, at: "" };
  var ticker = null;

  function paint() {
    var pill = $("state-pill");
    var btn = $("switch-btn");
    var box = $("paused-box");
    var paused = !!(state.pausedUntil && new Date(state.pausedUntil).getTime() > Date.now());

    if (state.enabled === null) {
      pill.className = "pill";
      pill.textContent = "مش معروف";
      return;
    }

    if (paused) {
      pill.className = "pill off";
      pill.textContent = "موقوف";
      box.hidden = false;
      $("paused-until").textContent = "هيرجع لوحده: " + when(state.pausedUntil);
      btn.className = "go";
      btn.textContent = "▶️ شغّله تاني";
      startTicker();
    } else {
      pill.className = "pill on";
      pill.textContent = "شغال";
      box.hidden = true;
      btn.className = "danger";
      btn.textContent = "⏸️ إيقاف الإيجنت ٢٤ ساعة";
      stopTicker();
    }
    $("state-at").textContent = state.at ? "آخر تغيير: " + when(state.at) : "";
  }

  function tick() {
    if (!state.pausedUntil) return;
    var left = new Date(state.pausedUntil).getTime() - Date.now();
    $("countdown").textContent = hhmmss(left);
    if (left <= 0) { stopTicker(); loadSwitch().catch(function () {}); }
  }
  function startTicker() { tick(); if (!ticker) ticker = setInterval(tick, 1000); }
  function stopTicker() { if (ticker) { clearInterval(ticker); ticker = null; } }

  function loadSwitch() {
    return rest("/agent_switch?id=eq.main&select=enabled,updated_at,paused_until").then(function (rows) {
      var row = (rows || [])[0];
      if (!row) throw new Error("مفيش صف للزرار");
      state.enabled = row.enabled === true;
      state.pausedUntil = row.paused_until || null;
      state.at = row.updated_at;
      paint();
      $("bind-line").innerHTML = "<span class='dot'></span> مربوط ✓ — الصفحة بتقرا حالة الإيجنت من قاعدة بياناتك";
      return state;
    });
  }

  function loadLogs() {
    return rest("/agent_logs?select=tool,ok,note,ms,source,created_at&order=created_at.desc&limit=20").then(function (rows) {
      var wrap = $("log-wrap");
      if (!rows || !rows.length) { wrap.textContent = "مفيش أوامر لسه."; return; }
      var html = "<table><thead><tr><th>الوقت</th><th>الأمر</th><th>النتيجة</th><th>مدة</th></tr></thead><tbody>";
      rows.forEach(function (row) {
        var isReview = String(row.tool || "") === "review";
        var isBlocked = String(row.tool || "") === "blocked";
        var tag = isReview ? "<span class='tag rev'>مراجعة</span> " : (isBlocked ? "<span class='tag'>مرفوض</span> " : "");
        html += "<tr><td class='muted'>" + esc(when(row.created_at)) + "</td><td>" + tag + esc(row.tool) +
          "</td><td class='" + (row.ok ? "ok" : "bad") + "'>" + (row.ok ? "تم" : "فشل") + " — " + esc(row.note) +
          "</td><td class='muted'>" + (row.ms ? Math.round(row.ms / 100) / 10 + "ث" : "") + "</td></tr>";
      });
      wrap.innerHTML = html + "</tbody></table>";
    }, function (error) {
      $("log-wrap").innerHTML = "<span class='bad'>" + esc(error && error.status === 401 ? "الجلسة انتهت — سجّل دخولك تاني." : "مش قادر أقرأ السجل: " + (error && error.message)) + "</span>";
    });
  }

  function loadQueue() {
    return rest("/agent_queue?select=id,command,status,note,created_at&order=id.desc&limit=10").then(function (rows) {
      var wrap = $("queue-wrap");
      if (!rows || !rows.length) { wrap.textContent = "الطابور فاضي."; return; }
      var html = "<table><thead><tr><th>الوقت</th><th>الأمر</th><th>الحالة</th><th>ملاحظة</th></tr></thead><tbody>";
      rows.forEach(function (row) {
        html += "<tr><td class='muted'>" + esc(when(row.created_at)) + "</td><td>" + esc(row.command) + "</td><td>" + esc(row.status) + "</td><td class='muted'>" + esc(row.note || "") + "</td></tr>";
      });
      wrap.innerHTML = html + "</tbody></table>";
    }, function () { $("queue-wrap").textContent = ""; });
  }

  function logSwitch(note) {
    return rest("/agent_logs", {
      method: "POST",
      prefer: "return=minimal",
      body: [{ tool: "switch", ok: true, note: note, ms: 0, source: "main" }]
    }).catch(function () {});
  }

  function toggle() {
    if (state.enabled === null) return;
    var paused = !!(state.pausedUntil && new Date(state.pausedUntil).getTime() > Date.now());
    var btn = $("switch-btn");
    btn.disabled = true;
    $("switch-note").textContent = "بيتحفظ…";

    var body, note;
    if (paused) {
      body = { enabled: true, paused_until: null, updated_at: new Date().toISOString() };
      note = "المستخدم شغّل الإيجنت";
    } else {
      var until = new Date(Date.now() + PAUSE_HOURS * 3600 * 1000).toISOString();
      body = { enabled: false, paused_until: until, updated_at: new Date().toISOString() };
      note = "المستخدم وقف الإيجنت ٢٤ ساعة (لحد " + when(until) + ")";
    }

    rest("/agent_switch?id=eq.main", { method: "PATCH", prefer: "return=minimal", body: body })
      .then(function () { return loadSwitch(); })
      .then(function (now) {
        var nowPaused = !!(now.pausedUntil && new Date(now.pausedUntil).getTime() > Date.now());
        if (nowPaused !== paused && !paused) throw new Error("التغيير ماوصلش للسيرفر");
        $("switch-note").textContent = nowPaused
          ? "الإيجنت موقوف — أي أمر هيتسجل كمرفوض لحد ما الوقت يخلص أو تدوس «شغّله تاني»."
          : "الإيجنت شغال تاني.";
        return logSwitch(note);
      })
      .then(function () { return loadLogs(); })
      .catch(function (error) {
        $("switch-note").innerHTML = "<span class='bad'>" + esc(error && error.status === 401 ? "الجلسة انتهت — سجّل دخولك تاني." : "فشل التغيير: " + (error && error.message)) + "</span>";
      })
      .then(function () { btn.disabled = false; });
  }

  function send() {
    var box = $("cmd");
    var text = String(box.value || "").trim();
    if (text.length < 2) return;
    $("send").disabled = true;
    rest("/agent_queue", {
      method: "POST",
      prefer: "return=minimal",
      body: [{ command: text.slice(0, 300), status: "queued" }]
    }).then(function () {
      box.value = "";
      $("switch-note").textContent = "الأمر اتحفظ في الطابور — هيتنفّذ في الدورة الجاية.";
      return loadQueue();
    }).catch(function (error) {
      $("switch-note").innerHTML = "<span class='bad'>" + esc("مش قادر أبعت الأمر: " + (error && error.message)) + "</span>";
    }).then(function () { $("send").disabled = false; });
  }

  function uid() {
    var s = session();
    if (!s) return "";
    try {
      var part = s.token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      var payload = JSON.parse(atob(part));
      return payload.sub || "";
    } catch (e) { return ""; }
  }

  /* مفتاح الموديل بيتحفظ في حسابك على سوبابيز (settings + RLS) — مش في المتصفح ولا في agent_secret */
  function saveModelKey() {
    var box = $("model-key");
    var value = String(box.value || "").trim();
    if (value.length < 8) { $("model-note").textContent = "المفتاح قصير أوي."; return; }
    var id = uid();
    if (!id) { $("model-note").textContent = "سجّل دخولك الأول."; return; }
    $("model-save").disabled = true;
    rest("/settings?select=data&user_id=eq." + encodeURIComponent(id)).then(function (rows) {
      var data = (rows && rows[0] && rows[0].data) || {};
      var keys = Object.assign({}, data.keys || {});
      keys.model_key = value;
      return rest("/settings?on_conflict=user_id", {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=minimal",
        body: [{ user_id: id, data: Object.assign({}, data, { keys: keys }), updated_at: new Date().toISOString() }]
      });
    }).then(function () {
      box.value = "";
      $("model-note").textContent = "اتحفظ في حسابك ✓ (سوبابيز + RLS) — مش في المتصفح.";
    }).catch(function (error) {
      $("model-note").textContent = "مش قادر أحفظ: " + (error && error.message ? error.message : error);
    }).then(function () { $("model-save").disabled = false; });
  }

  function account() {
    var s = session();
    $("account-line").textContent = "حساب الإيجنت: agent@core-agent.local · " + AGENT_UID.slice(0, 8) + " · بيشتغل بجلسة خاصة بيه، مش بجلستك.";
    $("account-detail").innerHTML = [
      "الإيميل: <b>agent@core-agent.local</b>",
      "المعرّف: <code>" + AGENT_UID + "</code>",
      "صاحب الحساب: " + (s && s.email ? "<b>" + esc(s.email) + "</b>" : "الجلسة المحفوظة على الجهاز"),
      "المفتاح اللي بيشتغل بيه على جيت هاب: توكن محدود بمستودعين بس، متخزّن كسر — مش في الكود.",
      "المشغّل: المنصة نفسها كل دقيقتين (pg_cron → GitHub Actions)."
    ].map(function (line) { return "<div>" + line + "</div>"; }).join("");
  }

  function boot() {
    account();
    if (!session()) {
      $("state-pill").textContent = "مش مسجل دخول";
      $("bind-line").innerHTML = "<span class='bad'>مش مربوط — سجّل دخولك في التطبيق الأول.</span>";
      $("log-wrap").innerHTML = "<span class='bad'>سجّل دخولك في التطبيق الأول عشان اللوحة تقرأ من حسابك.</span>";
      return;
    }
    loadSwitch().catch(function (error) {
      $("state-pill").textContent = "الزرار مش مقروء";
      $("bind-line").innerHTML = "<span class='bad'>مش مربوط — " + esc(error && error.status === 401 ? "الجلسة انتهت" : (error && error.message)) + "</span>";
    });
    loadLogs();
    loadQueue();

    var timer = setInterval(function () {
      if (document.hidden) return;
      loadSwitch().catch(function () {});
      loadLogs();
      loadQueue();
    }, 15000);
    window.addEventListener("beforeunload", function () { clearInterval(timer); });

    if ($("model-save")) $("model-save").addEventListener("click", saveModelKey);
    $("switch-btn").addEventListener("click", toggle);
    $("send").addEventListener("click", send);
    $("cmd").addEventListener("keydown", function (event) { if (event.key === "Enter") send(); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
