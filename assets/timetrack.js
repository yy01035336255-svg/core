/* ============================================================
   مستر يوسف — تتبّع الوقت (v3.59.0)
   ------------------------------------------------------------
   مؤقّت بيشتغل ويقف، وجلسات بتتسجل باسم الشغل، ومجاميع
   لليوم والأسبوع والكل، وإدخال يدوي، وتفصيل يوم بيوم.
   الحفظ على جهازك، والمؤقّت بيكمّل لو قفلت الصفحة.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;

  var KEY = "timetrack.v1";

  function uid() {
    return "s" + Date.now().toString(36) + Math.floor(Math.random() * 10000).toString(36);
  }

  function arNum(value) {
    return String(value).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[Number(d)]; });
  }

  function pad(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function fmtDuration(ms) {
    var total = Math.max(0, Math.round(Number(ms) || 0));
    var secs = Math.floor(total / 1000);
    var minutes = Math.floor(secs / 60);
    var hours = Math.floor(minutes / 60);
    if (hours > 0) return arNum(hours) + "س " + arNum(minutes % 60) + "د";
    if (minutes > 0) return arNum(minutes) + "د";
    return arNum(secs) + "ث";
  }

  function fmtClock(ms) {
    var total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    var hours = Math.floor(total / 3600);
    var minutes = Math.floor((total % 3600) / 60);
    var secs = total % 60;
    return arNum(pad(hours) + ":" + pad(minutes) + ":" + pad(secs));
  }

  function fmtTime(ts) {
    var d = new Date(Number(ts) || 0);
    return arNum(pad(d.getHours()) + ":" + pad(d.getMinutes()));
  }

  function fmtDay(ts) {
    var d = new Date(Number(ts) || 0);
    return arNum(d.getFullYear() + "/" + pad(d.getMonth() + 1) + "/" + pad(d.getDate()));
  }

  function dayKey(ts) {
    var d = new Date(Number(ts) || 0);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function startOfDay(ts) {
    var d = new Date(Number(ts) || 0);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function startOfWeek(ts) {
    var start = startOfDay(ts);
    var day = new Date(start).getDay();
    var back = day === 0 ? 6 : day - 1;
    return start - back * 86400000;
  }

  function durationOf(session) {
    var start = Number(session && session.start) || 0;
    var end = Number(session && session.end) || 0;
    return Math.max(0, end - start);
  }

  function totalsOf(sessions, now) {
    var at = Number(now) || Date.now();
    var dayStart = startOfDay(at);
    var weekStart = startOfWeek(at);
    var out = { today: 0, week: 0, all: 0, count: 0 };
    (Array.isArray(sessions) ? sessions : []).forEach(function (session) {
      var d = durationOf(session);
      if (!d) return;
      out.all += d;
      out.count += 1;
      if (Number(session.start) >= dayStart) out.today += d;
      if (Number(session.start) >= weekStart) out.week += d;
    });
    return out;
  }

  function byDay(sessions) {
    var map = {};
    (Array.isArray(sessions) ? sessions : []).forEach(function (session) {
      var d = durationOf(session);
      if (!d) return;
      var key = dayKey(session.start);
      if (!map[key]) map[key] = { key: key, total: 0, count: 0 };
      map[key].total += d;
      map[key].count += 1;
    });
    return Object.keys(map).sort().reverse().map(function (key) { return map[key]; });
  }

  function validateManual(label, startIso, endIso) {
    var name = String(label == null ? "" : label).trim();
    if (!name) return { ok: false, error: "اكتب اسم الشغل الأول." };
    var start = new Date(startIso).getTime();
    var end = new Date(endIso).getTime();
    if (!isFinite(start) || !isFinite(end)) return { ok: false, error: "املأ وقت البداية والنهاية." };
    if (end <= start) return { ok: false, error: "وقت النهاية لازم يكون بعد البداية." };
    if (end - start > 24 * 3600 * 1000) return { ok: false, error: "الجلسة أطول من يوم — قسّمها." };
    return { ok: true, session: { id: uid(), label: name.slice(0, 120), start: start, end: end } };
  }

  function sanitizeState(raw) {
    var out = { sessions: [], running: null };
    if (!raw || typeof raw !== "object") return out;
    (Array.isArray(raw.sessions) ? raw.sessions : []).forEach(function (s) {
      if (!s) return;
      var start = Number(s.start) || 0;
      var end = Number(s.end) || 0;
      if (!start || end <= start) return;
      out.sessions.push({
        id: String(s.id || uid()),
        label: String(s.label || "شغل").slice(0, 120),
        start: start,
        end: end
      });
    });
    if (raw.running && Number(raw.running.startedAt)) {
      out.running = { label: String(raw.running.label || "شغل").slice(0, 120), startedAt: Number(raw.running.startedAt) };
    }
    return out;
  }

  function initTimeTrackPanel() {
    var labelEl = $("tt-label"), toggleEl = $("tt-toggle"), elapsedEl = $("tt-elapsed");
    var statusEl = $("tt-status"), listEl = $("tt-list"), daysEl = $("tt-days");
    var todayEl = $("tt-today"), weekEl = $("tt-week"), allEl = $("tt-all");
    if (!toggleEl || !elapsedEl) return;

    var state = { sessions: [], running: null };
    var ticker = null;

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function save() {
      try { return store.set(KEY, JSON.stringify(state)); } catch (error) { return false; }
    }

    function load() {
      try {
        var raw = store.get(KEY, "");
        if (!raw) return false;
        state = sanitizeState(JSON.parse(raw));
        return true;
      } catch (error) { return false; }
    }

    function renderTotals() {
      var totals = totalsOf(state.sessions, Date.now());
      if (todayEl) todayEl.textContent = fmtDuration(totals.today);
      if (weekEl) weekEl.textContent = fmtDuration(totals.week);
      if (allEl) allEl.textContent = fmtDuration(totals.all);
    }

    function renderList() {
      if (!listEl) return;
      listEl.innerHTML = "";
      if (!state.sessions.length) {
        var empty = document.createElement("p");
        empty.className = "hint";
        empty.textContent = "مفيش جلسات لسه — دوس ابدأ.";
        listEl.appendChild(empty);
        return;
      }
      var sorted = state.sessions.slice().sort(function (a, b) { return b.start - a.start; });
      sorted.forEach(function (session) {
        var row = document.createElement("div");
        row.className = "tt-row";
        var main = document.createElement("div");
        main.className = "tt-main";
        var name = document.createElement("div");
        name.className = "tt-name";
        name.textContent = session.label;
        var meta = document.createElement("div");
        meta.className = "tt-meta";
        meta.textContent = fmtDay(session.start) + " · " + fmtTime(session.start) + " → " + fmtTime(session.end);
        main.appendChild(name);
        main.appendChild(meta);
        var dur = document.createElement("span");
        dur.className = "tt-dur";
        dur.textContent = fmtDuration(durationOf(session));
        var del = document.createElement("button");
        del.type = "button";
        del.className = "mini";
        del.textContent = "✕";
        del.setAttribute("data-del", session.id);
        del.setAttribute("aria-label", "امسح الجلسة");
        row.appendChild(main);
        row.appendChild(dur);
        row.appendChild(del);
        listEl.appendChild(row);
      });
    }

    function renderDays() {
      if (!daysEl) return;
      daysEl.innerHTML = "";
      var days = byDay(state.sessions).slice(0, 7);
      if (!days.length) {
        var empty = document.createElement("p");
        empty.className = "hint";
        empty.textContent = "مفيش أيام متسجلة.";
        daysEl.appendChild(empty);
        return;
      }
      var max = days.reduce(function (m, d) { return Math.max(m, d.total); }, 1);
      days.forEach(function (day) {
        var row = document.createElement("div");
        row.className = "tt-day";
        var label = document.createElement("span");
        label.className = "tt-day-label";
        label.textContent = day.key;
        var bar = document.createElement("span");
        bar.className = "tt-day-bar";
        var fill = document.createElement("span");
        fill.className = "tt-day-fill";
        fill.style.width = Math.max(4, Math.round((day.total / max) * 100)) + "%";
        bar.appendChild(fill);
        var value = document.createElement("span");
        value.className = "tt-day-value";
        value.textContent = fmtDuration(day.total);
        row.appendChild(label);
        row.appendChild(bar);
        row.appendChild(value);
        daysEl.appendChild(row);
      });
    }

    function renderAll() {
      renderTotals();
      renderList();
      renderDays();
      renderTimer();
    }

    function renderTimer() {
      if (state.running) {
        elapsedEl.textContent = fmtClock(Date.now() - state.running.startedAt);
        toggleEl.textContent = "⏹ وقّف";
        toggleEl.className = "primary tt-stop";
        elapsedEl.classList.add("tt-running");
      } else {
        elapsedEl.textContent = fmtClock(0);
        toggleEl.textContent = "▶ ابدأ";
        toggleEl.className = "primary";
        elapsedEl.classList.remove("tt-running");
      }
    }

    function startTicker() {
      if (ticker) return;
      ticker = setInterval(function () {
        if (!state.running) return;
        renderTimer();
        renderTotals();
      }, 1000);
    }

    function stopTicker() {
      if (!ticker) return;
      clearInterval(ticker);
      ticker = null;
    }

    function startTimer() {
      var label = String(labelEl ? labelEl.value : "").trim() || "شغل";
      state.running = { label: label.slice(0, 120), startedAt: Date.now() };
      save();
      renderTimer();
      startTicker();
      setStatus("المؤقّت شغال على: " + state.running.label, "ok");
    }

    function stopTimer() {
      if (!state.running) return;
      var started = state.running.startedAt;
      var ended = Date.now();
      var session = { id: uid(), label: state.running.label, start: started, end: ended };
      state.running = null;
      if (ended - started >= 1000) state.sessions.push(session);
      save();
      stopTicker();
      renderAll();
      setStatus(ended - started >= 1000 ? "الجلسة اتسجلت: " + fmtDuration(ended - started) : "الجلسة أقصر من ثانية — مش هتتسجل.", ended - started >= 1000 ? "ok" : "bad");
    }

    toggleEl.addEventListener("click", function () {
      if (state.running) stopTimer();
      else startTimer();
    });

    listEl.addEventListener("click", function (event) {
      var btn = event.target.closest ? event.target.closest("[data-del]") : null;
      if (!btn) return;
      var id = btn.getAttribute("data-del");
      state.sessions = state.sessions.filter(function (s) { return s.id !== id; });
      save();
      renderAll();
      setStatus("الجلسة اتمسحت ✓", "ok");
    });

    var manualAdd = $("tt-m-add");
    if (manualAdd) {
      manualAdd.addEventListener("click", function () {
        var result = validateManual($("tt-m-label").value, $("tt-m-start").value, $("tt-m-end").value);
        if (!result.ok) { setStatus(result.error, "bad"); return; }
        state.sessions.push(result.session);
        save();
        $("tt-m-label").value = "";
        renderAll();
        setStatus("اتسجلت جلسة " + fmtDuration(durationOf(result.session)) + " ✓", "ok");
      });
    }

    var clearBtn = $("tt-clear");
    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        if (!state.sessions.length) { setStatus("مفيش جلسات أصلاً.", "bad"); return; }
        if (!window.confirm("هتمسح كل الجلسات المسجلة. متأكد؟")) return;
        state.sessions = [];
        save();
        renderAll();
        setStatus("كل الجلسات اتمسحت ✓", "ok");
      });
    }

    load();
    renderAll();
    if (state.running) {
      startTicker();
      setStatus("المؤقّت كان شغال من " + fmtTime(state.running.startedAt) + " — بيكمّل لوحده.", "ok");
    } else {
      setStatus("اكتب اسم الشغل ودوس ابدأ.", "");
    }
  }

  window.CoreTimeTrack = {
    init: initTimeTrackPanel,
    fmtDuration: fmtDuration,
    fmtClock: fmtClock,
    totalsOf: totalsOf,
    byDay: byDay,
    validateManual: validateManual,
    sanitizeState: sanitizeState,
    durationOf: durationOf,
    dayKey: dayKey
  };

  try { initTimeTrackPanel(); } catch (error) { console.error("timetrack panel failed", error); }
})();
