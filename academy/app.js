/* ============================================================
   أكاديمية مستر يوسف — v2.0
   ------------------------------------------------------------
   • المحتوى: ١٠ مسارات في content-*.js (window.ACADEMY_PATHS)
   • التخزين المحلي: localStorage "academy.progress.v1"
   • المزامنة: صف المستخدم في جدول settings على سوبابيز (نفس
     اللي المنصة بتستخدمه) تحت المفتاح academy — قراءة ودمج وكتابة
   • الشهادة: بتفتح لما كل دروس المسار تخلص وكل اختباراته تتحل
   ============================================================ */
(function () {
  "use strict";

  var VERSION = "2.0";
  var STORE_KEY = "academy.progress.v1";
  var SB = {
    urlKey: "core.sb.url",
    keyKey: "core.sb.key",
    sessionKey: "core.sb.session",
    /* المشروع القديم (Supabase) اتشال — التقدّم على الجهاز، والمزامنة السحابية مقفولة. */
    defaultUrl: "",
    publicKey: ""
  };

  var DATA = { paths: (window.ACADEMY_PATHS || []) };
  var SYNC = { state: "off", message: "على الجهاز", timer: null, busy: false };

  /* ======================== التقدّم ======================== */
  function emptyState() { return { v: 1, lessons: {}, quiz: {}, at: "" }; }

  var state = load();

  function load() {
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      if (!raw) return emptyState();
      var p = JSON.parse(raw);
      if (!p || typeof p !== "object") return emptyState();
      p.v = 1;
      p.lessons = p.lessons && typeof p.lessons === "object" ? p.lessons : {};
      p.quiz = p.quiz && typeof p.quiz === "object" ? p.quiz : {};
      return p;
    } catch (e) {
      return emptyState();
    }
  }

  function save() {
    state.at = new Date().toISOString();
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      return false;
    }
  }

  function isDone(id) { return !!(state.lessons[id] && state.lessons[id].done); }
  function quizOf(id) { return state.quiz[id] || null; }

  function setDone(id, done) {
    if (done) state.lessons[id] = { done: true, at: new Date().toISOString() };
    else delete state.lessons[id];
    save();
    scheduleSync();
  }

  function setQuiz(id, score, total) {
    var prev = state.quiz[id];
    if (!prev || score >= prev.score) {
      state.quiz[id] = { score: score, total: total, at: new Date().toISOString() };
    }
    save();
    scheduleSync();
  }

  /* ======================== المزامنة ======================== */
  function sbConfig() {
    var url = "";
    var key = "";
    try {
      url = window.localStorage.getItem(SB.urlKey) || "";
      key = window.localStorage.getItem(SB.keyKey) || "";
    } catch (e) {}
    return {
      url: (url || SB.defaultUrl).replace(/\/+$/, ""),
      key: key || SB.publicKey
    };
  }

  function sbSession() {
    try {
      var raw = window.localStorage.getItem(SB.sessionKey);
      if (!raw) return null;
      var s = JSON.parse(raw);
      return s && s.access_token ? s : null;
    } catch (e) {
      return null;
    }
  }

  function saveSession(s) {
    try { window.localStorage.setItem(SB.sessionKey, JSON.stringify(s)); } catch (e) {}
  }

  function setSync(stateName, message) {
    SYNC.state = stateName;
    SYNC.message = message;
    var el = document.getElementById("sync-pill");
    if (el) {
      el.textContent = message;
      el.className = "sync-pill " + stateName;
      el.title = message;
    }
  }

  async function sbFetch(path, options) {
    var cfg = sbConfig();
    var session = sbSession();
    var headers = Object.assign({
      "apikey": cfg.key,
      "Authorization": "Bearer " + (session ? session.access_token : cfg.key),
      "Content-Type": "application/json"
    }, (options && options.headers) || {});
    var res = await fetch(cfg.url + path, {
      method: (options && options.method) || "GET",
      headers: headers,
      body: options && options.body ? JSON.stringify(options.body) : undefined
    });
    var text = "";
    try { text = await res.text(); } catch (e) {}
    var data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) {}
    if (!res.ok) {
      var err = new Error((data && (data.message || data.msg || data.error_description || data.error)) || ("HTTP " + res.status));
      err.status = res.status;
      throw err;
    }
    return data;
  }

  async function refreshSession() {
    var session = sbSession();
    if (!session || !session.refresh_token) return null;
    var cfg = sbConfig();
    var res = await fetch(cfg.url + "/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      headers: { "apikey": cfg.key, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: session.refresh_token })
    });
    if (!res.ok) return null;
    var data = await res.json();
    if (!data || !data.access_token) return null;
    var next = {
      access_token: data.access_token,
      refresh_token: data.refresh_token || session.refresh_token,
      expires_at: Date.now() + (Number(data.expires_in || 3600) - 60) * 1000,
      user: data.user || session.user
    };
    saveSession(next);
    return next;
  }

  async function ensureSession() {
    var session = sbSession();
    if (!session) return null;
    if (session.expires_at && Date.now() > Number(session.expires_at)) {
      var next = await refreshSession();
      session = next || session;
    }
    // جلسات قديمة ممكن يكون فيها التوكن بس من غير user.id
    if (!session.user || !session.user.id) {
      var cfg = sbConfig();
      var res = await fetch(cfg.url + "/auth/v1/user", {
        headers: { "apikey": cfg.key, "Authorization": "Bearer " + session.access_token }
      });
      if (!res.ok) {
        if (res.status === 401) {
          var refreshed = await refreshSession();
          if (!refreshed) {
            var err = new Error("الجلسة انتهت");
            err.status = 401;
            throw err;
          }
          session = refreshed;
        } else {
          throw new Error("مش قادر أجيب بيانات الحساب");
        }
      } else {
        var user = await res.json();
        if (user && user.id) {
          session.user = { id: user.id, email: user.email || (session.user && session.user.email) || "" };
          saveSession(session);
        }
      }
    }
    if (!session.user || !session.user.id) {
      var e2 = new Error("مفيش معرف حساب");
      e2.status = 401;
      throw e2;
    }
    return session;
  }

  function mergeStates(local, remote) {
    if (!remote || typeof remote !== "object") return local;
    var cleared = [local.clearedAt || "", remote.clearedAt || ""].sort().pop();
    var lessons = {};
    var quiz = {};

    function addLesson(src) {
      Object.keys(src || {}).forEach(function (id) {
        var item = src[id];
        if (!item || !item.done) return;
        var at = item.at || "";
        if (cleared && at && at <= cleared) return;
        var prev = lessons[id];
        if (!prev || (at || "") > (prev.at || "")) lessons[id] = { done: true, at: at };
      });
    }

    function addQuiz(src) {
      Object.keys(src || {}).forEach(function (id) {
        var item = src[id];
        if (!item || typeof item.score !== "number") return;
        var at = item.at || "";
        if (cleared && at && at <= cleared) return;
        var prev = quiz[id];
        if (!prev || item.score > prev.score || (item.score === prev.score && (at || "") > (prev.at || ""))) {
          quiz[id] = { score: item.score, total: item.total || 0, at: at };
        }
      });
    }

    addLesson(local.lessons); addLesson(remote.lessons);
    addQuiz(local.quiz); addQuiz(remote.quiz);

    var out = { v: 1, lessons: lessons, quiz: quiz, at: new Date().toISOString() };
    if (cleared) out.clearedAt = cleared;
    return out;
  }

  async function pullRemote() {
    var session = await ensureSession();
    if (!session) return null;
    var rows = await sbFetch("/rest/v1/settings?select=data&user_id=eq." + encodeURIComponent(session.user.id));
    var data = (Array.isArray(rows) && rows[0] && rows[0].data) || {};
    return data.academy || null;
  }

  async function pushRemote() {
    var session = await ensureSession();
    if (!session) return false;
    // بنقرا الأول عشان ما نمسحش إعدادات المنصة (provider/model/tab/keys)
    var rows = await sbFetch("/rest/v1/settings?select=data&user_id=eq." + encodeURIComponent(session.user.id));
    var existing = (Array.isArray(rows) && rows[0] && rows[0].data) || {};
    var merged = Object.assign({}, existing, {
      academy: { v: 1, lessons: state.lessons, quiz: state.quiz, clearedAt: state.clearedAt || null, at: state.at || new Date().toISOString() }
    });
    await sbFetch("/rest/v1/settings?on_conflict=user_id", {
      method: "POST",
      headers: { "Prefer": "resolution=merge-duplicates,return=minimal" },
      body: [{ user_id: session.user.id, data: merged, updated_at: new Date().toISOString() }]
    });
    return true;
  }

  function scheduleSync() {
    if (!sbSession()) { setSync("local", "على الجهاز"); return; }
    clearTimeout(SYNC.timer);
    SYNC.timer = setTimeout(function () { syncNow("push"); }, 1200);
  }

  async function syncNow(mode) {
    if (SYNC.busy) return;
    /* مفيش سيرفر متظبّط: نقفل المزامنة ونمسح أي جلسة قديمة من غير ما نبعت حاجة برة. */
    if (!sbConfig().url) {
      try { window.localStorage.removeItem(SB.sessionKey); } catch (e) {}
      setSync("local", "على الجهاز");
      return;
    }
    if (!sbSession()) { setSync("local", "على الجهاز"); return; }
    SYNC.busy = true;
    setSync("busy", "بزامن…");
    try {
      if (mode === "pull" || mode === "both") {
        var remote = await pullRemote();
        if (remote) {
          state = mergeStates(state, remote);
          try { window.localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
        }
      }
      await pushRemote();
      setSync("on", "متزامن");
    } catch (e) {
      if (e && e.status === 401) {
        var next = await refreshSession().catch(function () { return null; });
        if (next) {
          try { await pushRemote(); setSync("on", "متزامن"); } catch (e2) { setSync("local", "مش متزامن"); }
        } else {
          setSync("local", "الجلسة انتهت");
        }
      } else {
        setSync("local", "مش متزامن");
      }
    } finally {
      SYNC.busy = false;
    }
  }

  /* ======================== أدوات ======================== */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function pct(done, total) { return total ? Math.round((done / total) * 100) : 0; }

  function flat() {
    var out = [];
    DATA.paths.forEach(function (p) {
      p.lessons.forEach(function (l) { out.push({ path: p, lesson: l }); });
    });
    return out;
  }

  function findPath(id) {
    for (var i = 0; i < DATA.paths.length; i++) if (DATA.paths[i].id === id) return DATA.paths[i];
    return null;
  }

  function findLesson(id) {
    var all = flat();
    for (var i = 0; i < all.length; i++) if (all[i].lesson.id === id) return all[i];
    return null;
  }

  function stats(p) {
    var done = 0, solved = 0, score = 0, totalQ = 0;
    p.lessons.forEach(function (l) {
      if (isDone(l.id)) done++;
      var q = quizOf(l.id);
      if (q) { solved++; score += q.score; }
      totalQ += l.quiz.length;
    });
    return { done: done, total: p.lessons.length, solved: solved, score: score, totalQ: totalQ };
  }

  function overall() {
    var done = 0, total = 0, certs = 0;
    DATA.paths.forEach(function (p) {
      var s = stats(p);
      done += s.done; total += s.total;
      if (certUnlocked(p)) certs++;
    });
    return { done: done, total: total, certs: certs };
  }

  function certUnlocked(p) {
    var s = stats(p);
    return s.done === s.total && s.solved === s.total;
  }

  function certCode(p) {
    var s = stats(p);
    var seed = p.id + "|" + s.done + "|" + s.solved + "|" + (state.at || "");
    var h = 0;
    for (var i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % 999983;
    return "ACD-" + p.id.toUpperCase() + "-" + String(100000 + h).slice(0, 6);
  }

  function nextLesson() {
    var all = flat();
    for (var i = 0; i < all.length; i++) if (!isDone(all[i].lesson.id)) return all[i];
    return null;
  }

  function arDate(iso) {
    try {
      return new Date(iso).toLocaleDateString("ar-EG", { year: "numeric", month: "long", day: "numeric" });
    } catch (e) { return ""; }
  }

  var app = document.getElementById("app");

  /* ======================== الرئيسية ======================== */
  function viewHome() {
    var o = overall();
    var nx = nextLesson();
    var html = "";

    html += '<section class="hero">';
    html += "<h1>أكاديمية مستر يوسف</h1>";
    html += '<p>١٠ مسارات بالعربي في البرمجة والذكاء الاصطناعي: شرح مختصر، مثال كود، تمرين، واختبار قصير في كل درس. تقدّمك بيتحفظ وبيتزامن مع حسابك.</p>';
    html += '<div class="overall">';
    html += '<div class="overall-top"><span>تقدّمك الكلي</span><strong>' + o.done + " من " + o.total + " درس</strong></div>";
    html += '<div class="bar"><i style="width:' + pct(o.done, o.total) + '%"></i></div>';
    html += '<div class="overall-meta"><span>شهادات: ' + o.certs + " من " + DATA.paths.length + "</span><span>" + DATA.paths.length + " مسار</span></div>";
    if (nx) {
      html += '<a class="btn wide" href="#/l/' + esc(nx.lesson.id) + '">' + (o.done ? "كمّل من: " : "ابدأ من: ") + esc(nx.lesson.title) + "</a>";
    } else if (o.total) {
      html += '<p class="done-note">خلصت كل الدروس 👏 تقدر تطبع شهادة أي مسار خلصته.</p>';
    }
    html += "</div></section>";

    html += '<div class="cards">';
    DATA.paths.forEach(function (p) {
      var s = stats(p);
      html += '<a class="card" href="#/p/' + esc(p.id) + '">';
      html += '<div class="card-top"><span class="card-icon">' + p.icon + '</span><h2 class="card-title">' + esc(p.title) + "</h2></div>";
      html += '<p class="card-desc">' + esc(p.desc) + "</p>";
      html += '<div class="bar"><i style="width:' + pct(s.done, s.total) + '%"></i></div>';
      html += '<div class="card-meta"><span>' + s.total + " دروس</span><span>" + s.done + " مخلص" + (certUnlocked(p) ? " · 🏅" : "") + "</span></div>";
      html += "</a>";
    });
    html += "</div>";

    app.innerHTML = html;
  }

  /* ======================== المسار ======================== */
  function viewPath(p) {
    var s = stats(p);
    var unlocked = certUnlocked(p);
    var html = "";

    html += '<section class="page-head">';
    html += '<a class="crumb" href="#/">← كل المسارات</a>';
    html += "<h1>" + p.icon + " " + esc(p.title) + "</h1>";
    html += "<p>" + esc(p.desc) + "</p>";
    html += '<div class="bar"><i style="width:' + pct(s.done, s.total) + '%"></i></div>';
    html += '<p class="done-note">' + s.done + " من " + s.total + " درس مخلص · " + s.solved + " من " + s.total + " اختبار محلول</p>";
    html += "</section>";

    html += '<ul class="lessons">';
    p.lessons.forEach(function (l, i) {
      var done = isDone(l.id);
      var q = quizOf(l.id);
      html += '<li><a class="lesson-row" href="#/l/' + esc(l.id) + '">';
      html += '<span class="num' + (done ? " done" : "") + '">' + (done ? "✓" : (i + 1)) + "</span>";
      html += '<span class="lesson-name">' + esc(l.title) + '<span class="lesson-sub">' + l.mins + " دقايق · " + l.quiz.length + " أسئلة" + (q ? " · نتيجتك " + q.score + "/" + q.total : "") + "</span></span>";
      html += done ? '<span class="tick">تم</span>' : '<span class="tick muted-tick">›</span>';
      html += "</a></li>";
    });
    html += "</ul>";

    html += '<div class="cert-box' + (unlocked ? " open" : "") + '">';
    html += '<div class="cert-icon">🏅</div>';
    html += "<div><h2>شهادة إتمام المسار</h2>";
    if (unlocked) {
      html += '<p>مبروك — خلصت دروس المسار واختباراته. تقدر تشوف الشهادة وتطبعها.</p>';
      html += '<a class="btn" href="#/c/' + esc(p.id) + '">شوف الشهادة</a>';
    } else {
      var needL = s.total - s.done;
      var needQ = s.total - s.solved;
      html += '<p>بتفتح لما تخلص كل الدروس وتحل كل الاختبارات. ';
      html += needL > 0 ? "فاضل " + needL + " درس. " : "";
      html += needQ > 0 ? "فاضل " + needQ + " اختبار. " : "";
      html += "</p>";
    }
    html += "</div></div>";

    app.innerHTML = html;
  }

  /* ======================== الدرس ======================== */
  function viewLesson(p, l) {
    var all = flat();
    var idx = -1;
    for (var i = 0; i < all.length; i++) if (all[i].lesson.id === l.id) idx = i;
    var prev = idx > 0 ? all[idx - 1].lesson : null;
    var next = idx < all.length - 1 ? all[idx + 1].lesson : null;
    var done = isDone(l.id);
    var saved = quizOf(l.id);

    var html = '<article class="lesson">';
    html += '<a class="crumb" href="#/p/' + esc(p.id) + '">← ' + esc(p.title) + "</a>";
    html += "<h1>" + esc(l.title) + "</h1>";

    html += '<div class="block"><h2>📘 الشرح</h2>';
    l.body.forEach(function (t) { html += "<p>" + esc(t) + "</p>"; });
    html += "</div>";

    html += '<div class="block"><div class="code-head"><h2>💻 مثال كود</h2>';
    html += '<button class="copy" type="button">نسخ</button></div>';
    html += '<div class="code-lang">' + esc(l.code.lang) + "</div>";
    html += '<pre dir="ltr"><code id="code-' + esc(l.id) + '"></code></pre></div>';

    html += '<div class="block exercise"><h2>✍️ تمرين</h2><p>' + esc(l.exercise) + "</p></div>";

    html += '<section class="quiz"><h2>🧠 اختبار قصير</h2>';
    l.quiz.forEach(function (q, qi) {
      html += '<div class="q" data-q="' + qi + '">';
      html += '<p class="q-text">' + (qi + 1) + ". " + esc(q.q) + "</p>";
      html += '<div class="opts">';
      q.options.forEach(function (op, oi) {
        html += '<label class="opt"><input type="radio" name="q' + qi + '" value="' + oi + '"><span>' + esc(op) + "</span></label>";
      });
      html += "</div>";
      html += '<p class="why">' + esc(q.why) + "</p>";
      html += "</div>";
    });
    html += '<div class="quiz-actions"><button class="btn" id="check-btn" type="button">تحقق من الإجابة</button>';
    html += '<span class="score" id="score">' + (saved ? "أفضل نتيجة: " + saved.score + " من " + saved.total : "") + "</span></div>";
    html += "</section>";

    html += '<div class="lesson-nav">';
    html += prev ? '<a class="btn ghost" href="#/l/' + esc(prev.id) + '">السابق</a>' : "";
    html += '<button class="btn" id="done-btn" type="button">' + (done ? "✓ الدرس مخلص — إلغاء" : "خلصت الدرس") + "</button>";
    html += next ? '<a class="btn ghost" href="#/l/' + esc(next.id) + '">التالي</a>' : "";
    html += "</div>";
    html += '<p class="done-note" id="saved-note"></p>';
    html += "</article>";

    app.innerHTML = html;

    var codeEl = document.getElementById("code-" + l.id);
    if (codeEl) codeEl.textContent = l.code.text;

    var copyBtn = app.querySelector(".copy");
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        var txt = l.code.text;
        function ok() { copyBtn.textContent = "تم النسخ ✓"; setTimeout(function () { copyBtn.textContent = "نسخ"; }, 1600); }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(ok, function () { fallbackCopy(txt); ok(); });
        } else { fallbackCopy(txt); ok(); }
      });
    }

    var checkBtn = document.getElementById("check-btn");
    var scoreEl = document.getElementById("score");
    if (checkBtn) {
      checkBtn.addEventListener("click", function () {
        var score = 0, answered = 0;
        l.quiz.forEach(function (q, qi) {
          var box = app.querySelector('.q[data-q="' + qi + '"]');
          var opts = box.querySelectorAll(".opt");
          var picked = box.querySelector('input[name="q' + qi + '"]:checked');
          for (var k = 0; k < opts.length; k++) opts[k].classList.remove("correct", "wrong");
          box.querySelector(".why").classList.add("show");
          if (picked) {
            answered++;
            var val = Number(picked.value);
            if (val === q.answer) { score++; opts[val].classList.add("correct"); }
            else { opts[val].classList.add("wrong"); opts[q.answer].classList.add("correct"); }
          } else {
            opts[q.answer].classList.add("correct");
          }
        });
        var total = l.quiz.length;
        setQuiz(l.id, score, total);
        scoreEl.textContent = score + " من " + total + (score === total ? " — تمام! ✓" : (answered < total ? " — فيه سؤال لسه من غير إجابة" : " — راجع الإجابة الصح بالأخضر"));
        scoreEl.className = "score " + (score === total ? "ok" : "bad");
      });
    }

    var doneBtn = document.getElementById("done-btn");
    var note = document.getElementById("saved-note");
    if (doneBtn) {
      doneBtn.addEventListener("click", function () {
        var now = isDone(l.id);
        setDone(l.id, !now);
        doneBtn.textContent = !now ? "✓ الدرس مخلص — إلغاء" : "خلصت الدرس";
        note.textContent = !now ? "تم حفظ التقدّم." : "اتشال من المخلص.";
      });
    }
  }

  function fallbackCopy(txt) {
    var ta = document.createElement("textarea");
    ta.value = txt;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (e) {}
    document.body.removeChild(ta);
  }

  /* ======================== الشهادة ======================== */
  function viewCert(p) {
    var s = stats(p);
    var unlocked = certUnlocked(p);

    if (!unlocked) {
      var needL = s.total - s.done;
      var needQ = s.total - s.solved;
      var html = '<section class="page-head">';
      html += '<a class="crumb" href="#/p/' + esc(p.id) + '">← ' + esc(p.title) + "</a>";
      html += "<h1>الشهادة لسه مقفولة</h1>";
      html += "<p>لازم تخلص كل دروس المسار وتحل كل اختباراته.</p>";
      html += '<div class="block"><p>الدروس: ' + s.done + " من " + s.total + "</p><p>الاختبارات: " + s.solved + " من " + s.total + "</p>";
      if (needL > 0) html += "<p>فاضل " + needL + " درس.</p>";
      if (needQ > 0) html += "<p>فاضل " + needQ + " اختبار.</p>";
      html += '<a class="btn" href="#/p/' + esc(p.id) + '">رجوع للمسار</a></div></section>';
      app.innerHTML = html;
      return;
    }

    var html2 = '<section class="cert">';
    html2 += '<div class="cert-inner">';
    html2 += '<div class="cert-badge">🏅</div>';
    html2 += '<p class="cert-kicker">أكاديمية مستر يوسف</p>';
    html2 += '<h1 class="cert-title">شهادة إتمام</h1>';
    html2 += '<p class="cert-for">تشهد بأن</p>';
    html2 += '<p class="cert-name">مستر يوسف</p>';
    html2 += '<p class="cert-for">أتمّ مسار</p>';
    html2 += '<p class="cert-path">' + p.icon + " " + esc(p.title) + "</p>";
    html2 += '<p class="cert-detail">' + s.total + " دروس · " + s.totalQ + " سؤال · نتيجة " + s.score + " من " + s.totalQ + "</p>";
    html2 += '<div class="cert-foot"><span>' + esc(arDate(state.at || new Date().toISOString())) + "</span><span>" + esc(certCode(p)) + "</span></div>";
    html2 += "</div>";
    html2 += '<div class="cert-actions">';
    html2 += '<button class="btn" id="print-btn" type="button">اطبع أو احفظ PDF</button>';
    html2 += '<a class="btn ghost" href="#/p/' + esc(p.id) + '">رجوع للمسار</a>';
    html2 += "</div>";
    html2 += "</section>";

    app.innerHTML = html2;

    var printBtn = document.getElementById("print-btn");
    if (printBtn) printBtn.addEventListener("click", function () { window.print(); });
  }

  /* ======================== الراوتر ======================== */
  function render() {
    var hash = (location.hash || "").replace(/^#\/?/, "");
    var parts = hash.split("/").filter(Boolean);

    if (parts[0] === "p" && parts[1]) {
      var p = findPath(parts[1]);
      if (p) { viewPath(p); return; }
    }
    if (parts[0] === "l" && parts[1]) {
      var hit = findLesson(parts[1]);
      if (hit) { viewLesson(hit.path, hit.lesson); return; }
    }
    if (parts[0] === "c" && parts[1]) {
      var cp = findPath(parts[1]);
      if (cp) { viewCert(cp); return; }
    }
    viewHome();
  }

  window.addEventListener("hashchange", function () {
    render();
    window.scrollTo(0, 0);
  });

  var resetBtn = document.getElementById("reset-btn");
  if (resetBtn) {
    resetBtn.addEventListener("click", function () {
      if (!window.confirm("هتمسح كل التقدّم والشهادات. متأكد؟")) return;
      state = emptyState();
      state.clearedAt = new Date().toISOString();
      save();
      scheduleSync();
      render();
    });
  }

  var syncBtn = document.getElementById("sync-pill");
  if (syncBtn) {
    syncBtn.addEventListener("click", function () { syncNow("both").then(render); });
  }

  var badge = document.getElementById("ver-badge");
  if (badge) badge.textContent = "الأكاديمية · v" + VERSION;

  /* ======================== البدء ======================== */
  render();

  if (sbSession()) {
    setSync("busy", "بزامن…");
    syncNow("pull").then(function () { render(); });
  } else {
    setSync("local", "على الجهاز");
  }
})();
