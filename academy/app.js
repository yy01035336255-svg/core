/* ============================================================
   أكاديمية مستر يوسف — v2.0
   ------------------------------------------------------------
   • المحتوى: content/index.json (فهرس خفيف) + content/paths/<id>.json
     بيتحمّل لما تفتح المسار — والمحتوى المدمج content-*.js فallback أوفلاين
   • التخزين المحلي: localStorage "academy.progress.v1"
   • الشهادة: بتفتح لما كل دروس المسار تخلص، كل اختباراته تتحل،
     والنتيجة الكلية ٧٠٪ على الأقل
   • الأوفلاين: عامل خدمة (sw.js) بيحفظ كل الملفات من أول زيارة
   • التقدّم: تصدير واستيراد ملف JSON (الاستيراد بيدمج، مش بيمسح)
   ============================================================ */
(function () {
  "use strict";

  var VERSION = "4.0.0";
  var CONTENT_V = "5.24";
  var STORE_KEY = "academy.progress.v1";
  /* المحتوى على مرحلتين: فهرس خفيف أول (index.json)، وبعدها ملف المسار
     اللي المستخدم فتحه (content/paths/<id>.json). لو أي ملف مش موجود
     (أوفلاين أول مرة أو نشر ناقص) بنرجع للمحتوى المدمج content-*.js. */
  var DATA = { paths: [] };
  var INDEX_READY = false;
  var PATH_STATE = {};   /* id → loading / ready / failed */
  var PATH_WAIT = {};
  var BUNDLE = ["content-a.js", "content-b.js", "content-c.js", "content-d.js", "content-e.js"];

  /* بنك الأسئلة والمواعيد بيتقرا من exams.json — يتحدّث من لوحة التحكم من غير كود.
     لو الملف مش موجود (أول زيارة أوفلاين) بنكمّل بالبنك المدمج في المحتوى. */
  var EXAMS = { loaded: false };

  function applyExams(cfg) {
    if (!cfg || !cfg.paths) return;
    EXAMS.loaded = true;
    Object.keys(cfg.paths).forEach(function (id) {
      var p = findPath(id);
      if (!p) return;
      var e = cfg.paths[id] || {};
      if (e.questions && e.questions.length) p.exam = e.questions;
      p.examDate = e.date || null;
      p.examPass = e.pass || 70;
      p.examSize = e.size || 10;
      if (p.exam && p.exam.length) p.examCount = p.exam.length;
    });
    EXAM_PASS = 70;
  }

  function getJSON(url) {
    if (!window.fetch) return Promise.resolve(null);
    return fetch(url + "?v=" + CONTENT_V, { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  /* الفهرس الخفيف: عناوين المسارات والدروس + أرقام الاختبارات والامتحان.
     بيكفي لرسم الرئيسية وصفحة المسار والتقدّم والشهادة — من غير أي درس كامل. */
  function applyIndex(cfg) {
    if (!cfg || !cfg.paths || !cfg.paths.length) return false;
    var built = cfg.paths.map(function (m) {
      var ex = m.exam || {};
      return {
        id: m.id,
        icon: m.icon || "",
        title: m.title || m.id,
        desc: m.desc || "",
        mins: Number(m.mins) || 0,
        examDate: ex.date || null,
        examPass: ex.pass || 70,
        examSize: ex.size || 10,
        examCount: ex.bank || 0,
        lessons: (m.lessons || []).map(function (l) {
          return { id: l.id, title: l.title, mins: Number(l.mins) || 0, qc: l.qc || 0 };
        })
      };
    });
    if (!built.length) return false;
    DATA.paths = built;
    SEARCH_INDEX = null;
    INDEX_READY = true;
    return true;
  }

  /* ملف مسار واحد — بيتحمّل أول مرة المستخدم يفتح المسار أو درس منه */
  function loadPath(id, done) {
    var st = PATH_STATE[id];
    if (st === "ready") { if (done) done(true); return; }
    if (st === "loading") { if (done) PATH_WAIT[id].push(done); return; }
    if (st === "failed") { if (done) done(false); return; }
    PATH_STATE[id] = "loading";
    PATH_WAIT[id] = done ? [done] : [];
    getJSON("content/paths/" + id + ".json").then(function (cfg) {
      var good = !!(cfg && cfg.lessons && cfg.lessons.length);
      if (good) {
        for (var i = 0; i < DATA.paths.length; i++) {
          if (DATA.paths[i].id !== id) continue;
          var old = DATA.paths[i];
          /* بيانات الامتحان والتقدّم بتيجي من الفهرس — منضيعهاش */
          if (!cfg.exam || !cfg.exam.length) cfg.exam = old.exam || null;
          cfg.examDate = old.examDate || cfg.examDate || null;
          cfg.examPass = old.examPass || 70;
          cfg.examSize = old.examSize || 10;
          cfg.examCount = (cfg.exam && cfg.exam.length) || old.examCount || 0;
          DATA.paths[i] = cfg;
          applyV2ToPath(cfg);
          break;
        }
        SEARCH_INDEX = null;
      }
      PATH_STATE[id] = good ? "ready" : "failed";
      var waits = PATH_WAIT[id] || [];
      PATH_WAIT[id] = [];
      waits.forEach(function (fn) { try { fn(good); } catch (e) {} });
    });
  }

  function lessonReady(l) { return !!(l && l.body && l.body.length); }
  function pathReady(p) { return !!(p && p.lessons && p.lessons.length && lessonReady(p.lessons[0])); }
  function allPathsReady() {
    for (var i = 0; i < DATA.paths.length; i++) if (!pathReady(DATA.paths[i])) return false;
    return DATA.paths.length > 0;
  }

  /* البحث محتاج نص كل الدروس — بنحمّل المسارات الناقصة وقت البحث */
  function ensureAllPaths(cb) {
    var missing = DATA.paths.filter(function (p) { return !pathReady(p); });
    if (!missing.length) { cb(); return; }
    var left = missing.length;
    missing.forEach(function (p) {
      loadPath(p.id, function () { left--; if (left === 0) cb(); });
    });
  }

  /* المحتوى المدمج (content-*.js) — بس لو ملفات JSON مش موجودة */
  function loadBundle(cb) {
    if (window.ACADEMY_PATHS && window.ACADEMY_PATHS.length) {
      DATA.paths = window.ACADEMY_PATHS;
      SEARCH_INDEX = null;
      if (cb) cb();
      return;
    }
    var i = 0;
    (function next() {
      if (i >= BUNDLE.length) {
        DATA.paths = window.ACADEMY_PATHS || [];
        SEARCH_INDEX = null;
        if (cb) cb();
        return;
      }
      var s = document.createElement("script");
      s.src = BUNDLE[i++] + "?v=" + CONTENT_V;
      s.onload = next;
      s.onerror = next;
      document.head.appendChild(s);
    })();
  }

  /* إضافات V2: مستويات الصعوبة + مشروع صغير لكل مسار (ملف خفيف منفصل) */
  var V2CFG = null;
  function applyV2ToPath(p) {
    if (!p || !V2CFG) return false;
    var changed = false;
    if (V2CFG.levels) {
      (p.lessons || []).forEach(function (l) {
        if (V2CFG.levels[l.id]) { l.level = V2CFG.levels[l.id]; changed = true; }
      });
    }
    if (V2CFG.projects && V2CFG.projects[p.id]) { p.project = V2CFG.projects[p.id]; changed = true; }
    if (V2CFG.tracks && V2CFG.tracks[p.id]) { p.tracks = V2CFG.tracks[p.id]; changed = true; }
    return changed;
  }

  function applyV2(cfg) {
    if (!cfg) return false;
    V2CFG = cfg;
    var changed = false;
    DATA.paths.forEach(function (p) { if (applyV2ToPath(p)) changed = true; });
    return changed;
  }

  var CHALLENGES = [];
  var CH_DONE = {};   /* حلول الجلسة الحالية (قبل ما الحقل يتوافق عليه) */

  /* نسخة مدمجة من التحديات — بتشتغل لما content/challenges.json ميوصلش
     (أول زيارة من غير نت، أو الشبكة قطعت). من غيرها صفحة التحديات بتفضل فاضية. */
  var CH_EMBED = "{\"v\":1,\"updated\":\"2026-12-29\",\"note\":\"تحديات برمجية قصيرة بتتشغّل في sandbox المتصفح (بدون سيرفر).\",\"items\":[{\"id\":\"c1\",\"title\":\"اجمع رقمين\",\"level\":\"beginner\",\"prompt\":\"اكتب دالة add(a, b) بترجع مجموع الرقمين.\",\"starter\":\"function add(a, b) {\\n  // كودك هنا\\n}\",\"assert\":\"add(2,3) === 5 && add(-1,1) === 0\",\"hint\":\"استخدم return جوه الدالة.\"},{\"id\":\"c2\",\"title\":\"أكبر رقم\",\"level\":\"beginner\",\"prompt\":\"اكتب دالة max2(a, b) بترجع الأكبر.\",\"starter\":\"function max2(a, b) {\\n}\",\"assert\":\"max2(4,9) === 9 && max2(7,7) === 7\",\"hint\":\"استخدم if أو Math.max.\"},{\"id\":\"c3\",\"title\":\"زوجي ولا فردي\",\"level\":\"beginner\",\"prompt\":\"اكتب دالة isEven(n) بترجع true لو الرقم زوجي.\",\"starter\":\"function isEven(n) {\\n}\",\"assert\":\"isEven(4) === true && isEven(7) === false\",\"hint\":\"استخدم باقي القسمة %.\"},{\"id\":\"c4\",\"title\":\"مجموع قائمة\",\"level\":\"beginner\",\"prompt\":\"اكتب دالة sum(arr) بترجع مجموع عناصر المصفوفة.\",\"starter\":\"function sum(arr) {\\n}\",\"assert\":\"sum([1,2,3]) === 6 && sum([]) === 0\",\"hint\":\"لف على العناصر أو استخدم reduce.\"},{\"id\":\"c5\",\"title\":\"اعكس النص\",\"level\":\"intermediate\",\"prompt\":\"اكتب دالة reverse(text) بترجع النص معكوس.\",\"starter\":\"function reverse(text) {\\n}\",\"assert\":\"reverse('abc') === 'cba' && reverse('') === ''\",\"hint\":\"split ثم reverse ثم join.\"},{\"id\":\"c6\",\"title\":\"عدّ الحروف\",\"level\":\"intermediate\",\"prompt\":\"اكتب دالة countChar(text, ch) بترجع عدد مرات الحرف.\",\"starter\":\"function countChar(text, ch) {\\n}\",\"assert\":\"countChar('banana','a') === 3 && countChar('xyz','a') === 0\",\"hint\":\"لف على الحروف وعدّ.\"},{\"id\":\"c7\",\"title\":\"الأرقام الفردية\",\"level\":\"intermediate\",\"prompt\":\"اكتب دالة odds(arr) بترجع مصفوفة الأرقام الفردية بس.\",\"starter\":\"function odds(arr) {\\n}\",\"assert\":\"JSON.stringify(odds([1,2,3,4,5])) === '[1,3,5]'\",\"hint\":\"استخدم filter.\"},{\"id\":\"c8\",\"title\":\"أطول كلمة\",\"level\":\"intermediate\",\"prompt\":\"اكتب دالة longest(words) بترجع أطول كلمة في مصفوفة.\",\"starter\":\"function longest(words) {\\n}\",\"assert\":\"longest(['a','bbb','cc']) === 'bbb'\",\"hint\":\"قارن الأطوال في حلقة.\"},{\"id\":\"c9\",\"title\":\"تكرار بدون تكرار\",\"level\":\"advanced\",\"prompt\":\"اكتب دالة unique(arr) بترجع العناصر من غير تكرار.\",\"starter\":\"function unique(arr) {\\n}\",\"assert\":\"JSON.stringify(unique([1,1,2,3,3])) === '[1,2,3]'\",\"hint\":\"استخدم Set أو includes.\"},{\"id\":\"c10\",\"title\":\"فاكتوريال\",\"level\":\"advanced\",\"prompt\":\"اكتب دالة fact(n) بترجع مضروب الرقم (بشكل تكراري أو حلقي).\",\"starter\":\"function fact(n) {\\n}\",\"assert\":\"fact(5) === 120 && fact(0) === 1\",\"hint\":\"fact(n) = n * fact(n-1).\"},{\"id\":\"c11\",\"title\":\"مجموع الأرقام الزوجية\",\"level\":\"advanced\",\"prompt\":\"اكتب دالة evenSum(arr) بترجع مجموع الأرقام الزوجية بس.\",\"starter\":\"function evenSum(arr) {\\n}\",\"assert\":\"evenSum([1,2,3,4]) === 6 && evenSum([1,3]) === 0\",\"hint\":\"filter ثم reduce.\"},{\"id\":\"c12\",\"title\":\"تحقق من كلمة سر\",\"level\":\"advanced\",\"prompt\":\"اكتب دالة strong(pw) بترجع true لو الطول ٨+ وفيه رقم وحرف.\",\"starter\":\"function strong(pw) {\\n}\",\"assert\":\"strong('abcd1234') === true && strong('abcdefgh') === false && strong('12345678') === false\",\"hint\":\"استخدم regex أو لف على الحروف.\"}]}";

  function applyChallenges(cfg) {
    if (cfg && cfg.items && cfg.items.length) { CHALLENGES = cfg.items; return true; }
    if (!CHALLENGES.length && CH_EMBED) {
      try {
        var e = JSON.parse(CH_EMBED);
        if (e && e.items && e.items.length) { CHALLENGES = e.items; return true; }
      } catch (err) {}
    }
    return false;
  }

  function bootContent() {
    Promise.all([getJSON("content/index.json"), getJSON("content/v2.json"), getJSON("content/challenges.json")]).then(function (res) {
      var idx = res[0], v2 = res[1], chs = res[2];
      applyChallenges(chs);
      if (applyIndex(idx)) {
        applyV2(v2);
        touchProgress();   /* نقاط/شارات/ستريك من التقدّم الموجود */
        render();
        if (SYNC_FAILED) syncNote(SYNC_FAIL_MSG);
        return;
      }
      loadBundle(function () { applyV2(v2); touchProgress(); render(); });
    });
  }

  var LEVEL_LABEL = { beginner: "مبتدئ", intermediate: "متوسط", advanced: "متقدم" };
  function levelOf(l) { return (l && l.level) || ""; }
  function levelChip(l) {
    var lv = levelOf(l);
    if (!lv || !LEVEL_LABEL[lv]) return "";
    return '<span class="lvl lvl-' + lv + '">' + LEVEL_LABEL[lv] + "</span>";
  }

  /* لون ورسمة كل مسار (جدول معتمد من مستر يوسف) — لون هادي + خلفيته الفاتحة */
  var PATH_COLORS = {
    js:   { c: "#B0741F", s: "#FBF1DC" },
    py:   { c: "#2C6A9E", s: "#E7F0F8" },
    web:  { c: "#6B4FA0", s: "#F0EBF9" },
    ai:   { c: "#3A4A8C", s: "#EAEDF9" },
    data: { c: "#7A5C3E", s: "#F6EEE4" },
    mob:  { c: "#A8425F", s: "#FAE9EE" },
    db:   { c: "#4E5766", s: "#EDEFF3" },
    sec:  { c: "#A33327", s: "#FBEAE7" },
    agt:  { c: "#B0602A", s: "#FBEDE2" },
    prj:  { c: "#7A2F45", s: "#F6E9ED" }
  };

  function shade(hex, f) {
    var h = String(hex).replace("#", "");
    var r = Math.round(parseInt(h.substr(0, 2), 16) * f);
    var g = Math.round(parseInt(h.substr(2, 2), 16) * f);
    var b = Math.round(parseInt(h.substr(4, 2), 16) * f);
    return "rgb(" + r + "," + g + "," + b + ")";
  }

  /* شعار SVG محلي لكل مسار (مفيش إيموجي ولا CDN) */
  function logoFor(p) { return "assets/logos/" + p.id + ".svg"; }

  function logoImg(p, cls, size) {
    return '<img class="' + cls + '" src="' + logoFor(p) + '" alt="" width="' + size + '" height="' + size + '" loading="lazy">';
  }

  function pathStyle(p) {
    var col = PATH_COLORS[p.id] || { c: "#111111", s: "#FBF3D6" };
    return ' style="--pc:' + col.c + ";--pcs:" + col.s +
      ";--pcd1:" + shade(col.c, 0.9) + ";--pcd2:" + shade(col.c, 0.74) + '"';
  }

  /* ======================== التقدّم ======================== */
  function emptyState() { return { v: 1, lessons: {}, quiz: {}, exam: {}, name: "", at: "", lastOpened: { id: "", at: "" }, xp: 0, badges: {}, streak: { days: 0, last: "" }, challenges: {}, qlog: {} }; }

  function examOf(id) { return (state.exam && state.exam[id]) || null; }

  /* بيحفظ أفضل نتيجة بس — عمرها ما تنقص */
  function saveExamResult(id, score, total) {
    if (!state.exam) state.exam = {};
    var prev = state.exam[id];
    var pct = total ? Math.round((score / total) * 100) : 0;
    if (!prev || pct > Math.round(((prev.best || 0) / (prev.total || 1)) * 100) || (prev.total === total && score > prev.best)) {
      state.exam[id] = { best: score, total: total, at: new Date().toISOString(), passed: pct >= EXAM_PASS };
      save();
      touchProgress();
      return true;
    }
    return false;
  }

  var STORE_ISSUE = "";   /* رسالة تظهر للمستخدم لو التخزين فيه مشكلة */

  var state = load();

  function load() {
    var raw = null;
    try {
      raw = window.localStorage.getItem(STORE_KEY);
    } catch (e) {
      STORE_ISSUE = "المتصفح مانع التخزين (وضع خاص؟) — تقدّمك مش هيتحفظ في الجلسة دي.";
      return emptyState();
    }
    if (!raw) return emptyState();
    var p = null;
    try { p = JSON.parse(raw); } catch (e) { p = null; }
    if (!p || typeof p !== "object") {
      /* الملف تالف: بنحتفظ بنسخة منه بدل ما نمسحه، ونبدأ من جديد */
      try { window.localStorage.setItem(STORE_KEY + ".broken." + Date.now(), String(raw).slice(0, 200000)); } catch (e2) {}
      STORE_ISSUE = "التقدّم المحفوظ كان تالف، فبدأنا من جديد. النسخة القديمة اتحفظت في المفتاح " + STORE_KEY + ".broken.*";
      return emptyState();
    }
    p.v = 1;
    p.lessons = p.lessons && typeof p.lessons === "object" ? p.lessons : {};
    p.quiz = p.quiz && typeof p.quiz === "object" ? p.quiz : {};
    p.exam = p.exam && typeof p.exam === "object" ? p.exam : {};
    if (typeof p.name !== "string") p.name = "";
    if (typeof p.lastExport !== "string") p.lastExport = "";
    /* نسخة قديمة من غير lastOpened: بنكمّل بحقل فاضي بدل ما نكسر حاجة */
    if (!p.lastOpened || typeof p.lastOpened !== "object") p.lastOpened = { id: "", at: "" };
    if (typeof p.lastOpened.id !== "string") p.lastOpened.id = "";
    if (typeof p.lastOpened.at !== "string") p.lastOpened.at = "";
    if (typeof p.xp !== "number" || !isFinite(p.xp) || p.xp < 0) p.xp = 0;
    if (!p.badges || typeof p.badges !== "object") p.badges = {};
    if (!p.streak || typeof p.streak !== "object") p.streak = { days: 0, last: "" };
    if (typeof p.streak.days !== "number") p.streak.days = 0;
    if (typeof p.streak.last !== "string") p.streak.last = "";
    if (!p.challenges || typeof p.challenges !== "object") p.challenges = {};
    if (!p.qlog || typeof p.qlog !== "object") p.qlog = {};
    return p;
  }

  function save() {
    state.at = new Date().toISOString();
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(state));
      markSaved();
      queueServerSave();
      return true;
    } catch (e) {
      var full = e && (e.name === "QuotaExceededError" || e.code === 22 || e.code === 1014);
      STORE_ISSUE = full
        ? "مساحة التخزين امتلت — صدّر تقدّمك (زرار التصدير تحت) وبعدين صفّر القديم."
        : "مش قادرين نحفظ التقدّم على الجهاز دلوقتي. جرّب تصدّر نسخة احتياطية.";
      showStoreIssue();
      return false;
    }
  }

  function showStoreIssue() {
    var el = document.getElementById("store-issue");
    if (!el || !STORE_ISSUE) return;
    el.textContent = STORE_ISSUE;
    el.hidden = false;
  }

  /* ======================== المزامنة مع السيرفر ========================
     التقدّم بيتكتب على الجهاز الأول (عشان الأوفلاين)، وبعدها بيتزامن
     مع الـAPI من خلال YC.data اللي بيتحمّل في الصفحة. لو السيرفر مش
     راضي، بنقول للمستخدم بصراحة بدل ما يفتكر إنه اتحفظ. */
  function syncApi() {
    var api = window.YC && window.YC.data;
    return api && typeof api.kvSet === "function" ? api : null;
  }

  function syncNote(text) {
    var note = document.getElementById("data-note");
    if (note) note.textContent = text;
  }

  /* الاسترجاع مابيقراش السيرفر بنفسه. طبقة الـAPI بتحمّل مفتاح التقدّم
     أصلًا (academy.progress.v1 جوّه قايمة KV بتاعتها) وبتقول لنا لما
     تخلص بحدث core:sync، فبنقرا من localStorage بعديها.
     قبل كده كان بيستعلم بنفسه بالـid الثابت g__<key>، وبعد ما الصفوف
     اتقسمت على المستأجرين (g__<tenant>__<key>) الاستعلام ده مبقاش بيلاقي
     حاجة — يعني التقدّم كان بيتكتب على السيرفر وعمره ما بيرجع. */
  var HYDRATED = false;   /* الاسترجاع خلص (نجح أو فشل) */
  var EARLY_SAVE = false; /* اتكتب تقدّم قبل ما الاسترجاع يخلص */
  var PENDING = false;    /* فيه تغيير لسه ما اتأكدش على السيرفر */
  var FLUSHED = false;

  function localState() {
    try { return JSON.parse(window.localStorage.getItem(STORE_KEY) || "null"); } catch (e) { return null; }
  }

  /* بنستنى إشارة الطبقة المركزية بدل ما نعمل قراءة زيادة على الحصة */
  function pullKey() {
    var d = window.YC && window.YC.data;
    if (!d || typeof d.kvSet !== "function" || !document.addEventListener) return Promise.resolve(null);
    return new Promise(function (resolve) {
      var done = false;
      var timer = null;
      function finish() {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        document.removeEventListener("core:sync", finish);
        resolve(localState());
      }
      document.addEventListener("core:sync", finish);
      timer = setTimeout(finish, 6000);   /* لو الطبقة ما قالتش حاجة */
    });
  }

  /* رسائل المزامنة من الطبقة المركزية — بس اللي يهم الطالب يعرفه.
     الرفع نفسه بتعمله الطبقة (بتراقب كتابة localStorage)، فمفيش كتابة
     مكرّرة من هنا. */
  var SYNC_FAILED = false;
  var SYNC_FAIL_MSG = "التقدّم محفوظ على جهازك — مش قادرين نوصل للسيرفر دلوقتي، وهيتم التزامن لوحده لما النت يرجع.";
  function noteFromSync(st) {
    if (st === "synced") { PENDING = false; SYNC_FAILED = false; syncNote("التقدّم محفوظ على السيرفر ✓"); }
    else if (st === "pending") { SYNC_FAILED = false; syncNote("بيتم الحفظ على السيرفر…"); }
    else if (st === "auth") syncNote("التقدّم على الجهاز — السيرفر محتاج تسجيل دخول.");
    else if (st === "failed") { SYNC_FAILED = true; syncNote(SYNC_FAIL_MSG); }
  }

  /* بعد كل حفظ على الجهاز: بنقول للمستخدم إن الحفظ على السيرفر لسه شغال */
  function markSaved() {
    var api = syncApi();
    if (!api) {
      /* التطبيق (APK / سطح المكتب) مابيحمّلش طبقة الـAPI من الأساس،
         فمانقولش «السيرفر مش متاح» كأنه عطل مؤقت. */
      syncNote(IS_APP ? "التقدّم محفوظ على جهازك." : "التقدّم محفوظ على الجهاز — السيرفر مش متاح دلوقتي.");
      return;
    }
    if (!HYDRATED) EARLY_SAVE = true;
    if (SYNC_FAILED) { syncNote(SYNC_FAIL_MSG); return; }
    PENDING = true;
    FLUSHED = false;   /* تغيير جديد = يحق ليه رفعة عند قفل الصفحة */
    syncNote("بيتم الحفظ على السيرفر…");
  }

  /* لو الصفحة اتقفلت قبل ما الطبقة ترفع التغيير، بنرفعه إحنا مرة واحدة */
  function flushPush() {
    if (!PENDING || FLUSHED) return;
    var api = syncApi();
    if (!api) return;
    FLUSHED = true;
    try { api.kvSet(STORE_KEY, state, "g"); } catch (e) {}
  }

  function isDone(id) { return !!(state.lessons[id] && state.lessons[id].done); }
  function quizOf(id) { return state.quiz[id] || null; }

  function setDone(id, done) {
    if (done) state.lessons[id] = { done: true, at: new Date().toISOString() };
    else delete state.lessons[id];
    save();
    if (done) touchProgress();
  }

  function setQuiz(id, score, total) {
    var prev = state.quiz[id];
    if (!prev || score >= prev.score) {
      state.quiz[id] = { score: score, total: total, at: new Date().toISOString() };
    }
    save();
    touchProgress();
  }

  /* ======================== سجل الأسئلة (تحليل الأداء) ======================== */
  /* مفتاح: "<lessonId>|<رقم السؤال>" — n = مرات الإجابة، w = مرات الغلط.
     بيتحفظ مع التقدّم ويدخل في التصدير/الاستيراد بدمج: n الأكبر وw الأكبر. */
  function logAnswer(lessonId, qi, ok) {
    if (!state.qlog) state.qlog = {};
    var k = lessonId + "|" + qi;
    var it = state.qlog[k];
    if (!it || typeof it !== "object") it = { n: 0, w: 0, at: "" };
    it.n = (it.n || 0) + 1;
    if (!ok) it.w = (it.w || 0) + 1;
    it.at = new Date().toISOString();
    state.qlog[k] = it;
  }

  /* آخر درس فتحه المستخدم — بيستخدمه زرار «كمّل من» في الرئيسية */
  function setLastOpened(id) {
    if (!state.lastOpened) state.lastOpened = { id: "", at: "" };
    if (!id || state.lastOpened.id === id) return;
    state.lastOpened = { id: id, at: new Date().toISOString() };
    save();
  }

  function lastOpenedLesson() {
    var lo = state.lastOpened;
    if (!lo || !lo.id) return null;
    var hit = findLesson(lo.id);
    if (!hit) return null;
    return isDone(lo.id) ? null : hit;
  }

  /* ======================== أدوات ======================== */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function pct(done, total) { return total ? Math.round((done / total) * 100) : 0; }

  /* ترتيب عشوائي للاختيارات وقت العرض — الإجابة الصح بتفضل مربوطة بنصها */
  function shuffledIndexes(n) {
    var a = [];
    for (var i = 0; i < n; i++) a.push(i);
    for (var j = a.length - 1; j > 0; j--) {
      var r = Math.floor(Math.random() * (j + 1));
      var t = a[j]; a[j] = a[r]; a[r] = t;
    }
    return a;
  }

  function optLabel(box, idx) {
    var input = box.querySelector('input[value="' + idx + '"]');
    return input ? input.parentNode : null;
  }

  /* اسم الطالب: بيتحفظ مع التقدّم في نفس المفتاح */
  function nameFieldHtml() {
    return '<div class="name-field no-print"><label for="student-name">اسم الطالب في الشهادة</label>' +
      '<input id="student-name" type="text" maxlength="40" autocomplete="name" placeholder="اكتب اسمك زي ما تحب يظهر" value="' + esc(state.name || "") + '"></div>';
  }

  function bindNameField() {
    var input = document.getElementById("student-name");
    if (!input) return;
    var nameEl = document.querySelector(".cert-name");
    input.addEventListener("input", function () {
      state.name = input.value.slice(0, 40);
      save();
      if (nameEl) nameEl.textContent = state.name.trim() || "اسم الطالب";
    });
  }

  /* التطبيق (APK) بيتعرّف عليه من Capacitor أو من بروتوكول الملفات */
  var IS_APP = !!(window.Capacitor) || location.protocol === "file:" || location.protocol === "capacitor:";

  /* زر الرجوع في أندرويد: بيرجع خطوة جوه التطبيق بدل ما يقفله.
     محتاج @capacitor/app — لو الإضافة مش موجودة، السطر بيتجاهل بهدوء. */
  function bindAndroidBack() {
    var cap = window.Capacitor;
    var AppPlugin = cap && cap.Plugins && cap.Plugins.App;
    if (!AppPlugin || !AppPlugin.addListener) return;
    AppPlugin.addListener("backButton", function (info) {
      if (info && info.canGoBack) { history.back(); return; }
      var h = (location.hash || "").replace(/^#\/?/, "");
      if (h) { location.hash = "#/"; return; }
      if (AppPlugin.exitApp) AppPlugin.exitApp();
    });
  }

  /* أرقام لاتينية في كل الواجهة (0-9) بدل ٠-٩ */
  function latinize(root) {
    if (!root) return;
    var skip = { PRE: 1, CODE: 1, SCRIPT: 1, STYLE: 1, TEXTAREA: 1 };
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(function (node) {
      var el = node.parentNode;
      while (el && el !== root) { if (skip[el.tagName]) return; el = el.parentNode; }
      if (/[٠-٩]/.test(node.nodeValue)) {
        node.nodeValue = node.nodeValue.replace(/[٠-٩]/g, function (d) {
          return String(d.charCodeAt(0) - 1632);
        });
      }
    });
  }

  /* أيقونة مرسومة بدل الإيموجي: بنبعت المفتاح ("trophy") أو الإيموجي القديم */
  function iconOf(v) {
    if (window.ACADEMY_ICON) {
      var s = window.ACADEMY_ICON(String(v || ""));
      if (s) return s;
    }
    return "";
  }

  function renderInto(html) {
    if (window.ACADEMY_ICONIFY) html = window.ACADEMY_ICONIFY(html);
    app.innerHTML = html;
    latinize(app);
  }

  /* حفظ الـPDF: جوه التطبيق بنكتب الملف ونفتح قائمة المشاركة/الحفظ،
     وعلى المتصفح بننزّله عادي. */
  /* مكتبات الـPDF (٥٦٢ كيلوبايت) مش بتتحمّل مع الصفحة — بتتجاب بس وقت
     الضغط على «اطبع أو احفظ PDF». الملفين لسه في كاش الأوفلاين، فبتشتغل من غير نت. */
  var PDF_LIBS = ["vendor/html2canvas.min.js?v=2.9", "vendor/jspdf.umd.min.js?v=2.9"];
  var PDF_LOADING = null;
  function loadPdfLibs() {
    if (typeof window.html2canvas === "function" && window.jspdf) return Promise.resolve(true);
    if (PDF_LOADING) return PDF_LOADING;
    PDF_LOADING = PDF_LIBS.reduce(function (chain, src) {
      return chain.then(function () {
        return new Promise(function (res) {
          var s = document.createElement("script");
          s.src = src;
          s.onload = function () { res(true); };
          s.onerror = function () { res(false); };
          document.head.appendChild(s);
        });
      });
    }, Promise.resolve()).then(function () {
      PDF_LOADING = null;
      return typeof window.html2canvas === "function" && !!window.jspdf;
    });
    return PDF_LOADING;
  }

  function savePdf(doc, filename, btn) {
    function done(msg) {
      if (!btn) return;
      btn.textContent = msg;
      setTimeout(function () { btn.textContent = "اطبع أو احفظ PDF"; }, 2600);
    }
    var cap = window.Capacitor && window.Capacitor.Plugins;
    var FS = cap && cap.Filesystem;
    var SH = cap && cap.Share;
    if (!FS) { doc.save(filename); return; }
    var b64 = String(doc.output("datauristring")).split(",")[1] || "";
    var dir = SH ? "CACHE" : "DOCUMENTS";
    FS.writeFile({ path: filename, data: b64, directory: dir, encoding: "base64" }).then(function (res) {
      if (!SH) { done("اتحفظت في المستندات ✓"); return res; }
      return SH.share({ title: "شهادة الأكاديمية", url: res.uri, dialogTitle: "احفظ الشهادة أو ابعتها" })
        .then(function () { done("جاهزة للحفظ ✓"); });
    }).catch(function () {
      try { doc.save(filename); } catch (e) {}
      done("اطبع أو احفظ PDF");
    });
  }

  function studentName() {
    return (state.name || "").trim() || "اسم الطالب";
  }

  /* ======================== تصدير واستيراد التقدّم ======================== */
  function exportProgress() {
    state.lastExport = new Date().toISOString();
    save();
    var payload = {
      app: "academy",
      v: 1,
      exportedAt: new Date().toISOString(),
      data: { v: 1, lessons: state.lessons, quiz: state.quiz, exam: state.exam || {}, name: state.name || "", at: state.at || "", lastOpened: state.lastOpened || {}, xp: state.xp || 0, badges: state.badges || {}, streak: state.streak || {}, challenges: state.challenges || {}, qlog: state.qlog || {} }
    };
    var name = "academy-progress-" + new Date().toISOString().slice(0, 10) + ".json";
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    return name;
  }

  /* دمج: اتحاد الدروس + أعلى نتيجة لكل اختبار + الاسم لو الحالي فاضي.
     مفيش تقدّم بيضيع، ومفيش حاجة موجودة بتتمسح. */
  function mergeProgress(incoming) {
    if (!incoming || typeof incoming !== "object") return null;
    var src = incoming.data && typeof incoming.data === "object" ? incoming.data : incoming;
    if (!src.lessons && !src.quiz) return null;
    var added = 0, improved = 0;

    Object.keys(src.lessons || {}).forEach(function (id) {
      var item = src.lessons[id];
      if (!item || !item.done) return;
      if (!isDone(id)) { added++; state.lessons[id] = { done: true, at: item.at || new Date().toISOString() }; }
    });

    Object.keys(src.quiz || {}).forEach(function (id) {
      var item = src.quiz[id];
      if (!item || typeof item.score !== "number") return;
      var prev = state.quiz[id];
      if (!prev || item.score > prev.score) {
        if (prev) improved++;
        state.quiz[id] = { score: item.score, total: item.total || 0, at: item.at || new Date().toISOString() };
      }
    });

    if (!state.exam) state.exam = {};
    Object.keys(src.exam || {}).forEach(function (id) {
      var item = src.exam[id];
      if (!item || typeof item.best !== "number" || typeof item.total !== "number" || !item.total) return;
      var prev = state.exam[id];
      var a = item.total ? item.best / item.total : 0;
      var b = prev && prev.total ? prev.best / prev.total : -1;
      if (!prev || a > b) {
        if (prev) improved++;
        state.exam[id] = { best: item.best, total: item.total, at: item.at || new Date().toISOString(), passed: a * 100 >= EXAM_PASS };
      }
    });

    /* آخر درس مفتوح: بناخد الأحدث بس (لو الحالي فاضي أو القديم أقدم) */
    if (src.lastOpened && typeof src.lastOpened === "object" && src.lastOpened.id) {
      var cur = state.lastOpened || { id: "", at: "" };
      var curT = Date.parse(cur.at || "") || 0;
      var newT = Date.parse(src.lastOpened.at || "") || 0;
      if (!cur.id || newT > curT) state.lastOpened = { id: String(src.lastOpened.id), at: src.lastOpened.at || new Date().toISOString() };
    }

    /* النقاط: الأعلى بس · الشارات: اتحاد · الستريك: الأطول */
    if (typeof src.xp === "number" && src.xp > (state.xp || 0)) state.xp = src.xp;
    if (src.badges && typeof src.badges === "object") {
      if (!state.badges) state.badges = {};
      Object.keys(src.badges).forEach(function (k) { if (!state.badges[k]) state.badges[k] = src.badges[k]; });
    }
    if (src.challenges && typeof src.challenges === "object") {
      if (!state.challenges) state.challenges = {};
      Object.keys(src.challenges).forEach(function (k) {
        var it = src.challenges[k];
        if (!it || !it.done) return;
        if (!state.challenges[k]) state.challenges[k] = { done: true, at: it.at || new Date().toISOString() };
      });
    }
    if (src.qlog && typeof src.qlog === "object") {
      if (!state.qlog) state.qlog = {};
      Object.keys(src.qlog).forEach(function (k) {
        var it = src.qlog[k];
        if (!it || typeof it.n !== "number" || it.n <= 0) return;
        var prev = state.qlog[k];
        if (!prev) { state.qlog[k] = { n: it.n, w: it.w || 0, at: it.at || new Date().toISOString() }; return; }
        prev.n = Math.max(prev.n || 0, it.n);
        prev.w = Math.max(prev.w || 0, it.w || 0);
        var pt = Date.parse(prev.at || "") || 0, nt = Date.parse(it.at || "") || 0;
        if (nt > pt) prev.at = it.at;
      });
    }
    if (src.streak && typeof src.streak === "object" && (src.streak.days || 0) > ((state.streak && state.streak.days) || 0)) {
      state.streak = { days: src.streak.days, last: src.streak.last || "" };
    }

    if (!(state.name || "").trim() && typeof src.name === "string" && src.name.trim()) state.name = src.name.trim();
    save();
    return { added: added, improved: improved };
  }

  function importProgressFile(file, onDone) {
    var reader = new FileReader();
    reader.onload = function () {
      var parsed = null;
      try { parsed = JSON.parse(String(reader.result)); } catch (e) { parsed = null; }
      var res = mergeProgress(parsed);
      onDone(res);
    };
    reader.onerror = function () { onDone(null); };
    reader.readAsText(file);
  }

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

  function quizCount(l) {
    if (l && l.quiz && typeof l.quiz.length === "number") return l.quiz.length;
    return (l && l.qc) || 0;
  }

  function stats(p) {
    var done = 0, solved = 0, score = 0, totalQ = 0;
    p.lessons.forEach(function (l) {
      if (isDone(l.id)) done++;
      var q = quizOf(l.id);
      if (q) { solved++; score += q.score; }
      totalQ += quizCount(l);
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

  var CERT_MIN = 70;

  /* خلفية الشهادة — مكان واحد بس:
     • src: مسار الصورة جوّه مجلد الأكاديمية (سيبها "" عشان تفضل الخلفية الحالية).
     • tone: "light" لو الصورة فاتحة (النص أسود) أو "dark" لو غامقة (النص أبيض).
     المقاس المطلوب: A4 رأسي ٢٤٨٠×٣٥٠٨ (نسبة 210:297)، وسيب ٦٪ هامش من كل ناحية
     فاضي من أي تفاصيل مهمة — النص بيقعد في النص. */
  var CERT_BG = { src: "assets/certs/cert-a4-1.jpg", tone: "light" };

  function certScore(p) {
    var s = stats(p);
    return { s: s, pctScore: s.totalQ ? Math.round((s.score / s.totalQ) * 100) : 0 };
  }

  function certUnlocked(p) {
    var c = certScore(p);
    return c.s.done === c.s.total && c.s.solved === c.s.total && c.pctScore >= CERT_MIN;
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


  /* ======================== لوحة الإنجازات ======================== */
  /* كل الأرقام بتتحسب من التقدّم الموجود — مفيش أي حقل تخزين جديد. */
  function dashStats() {
    var done = 0, total = 0, solved = 0, score = 0, totalQ = 0, examsPassed = 0, certs = 0;
    DATA.paths.forEach(function (p) {
      var s = stats(p);
      done += s.done; total += s.total; solved += s.solved; score += s.score; totalQ += s.totalQ;
      var ex = examOf(p.id);
      if (ex && ex.passed) examsPassed++;
      if (certUnlocked(p)) certs++;
    });
    return {
      done: done, total: total, solved: solved, totalQ: totalQ,
      avg: totalQ ? Math.round((score / totalQ) * 100) : 0,
      examsPassed: examsPassed, certs: certs,
      pctDone: pct(done, total), pctQuiz: pct(solved, total)
    };
  }

  /* شريط الأرقام المختصر — كل الأرقام موجودة، بس مضغوطة في سطرين */
  function statsStripHtml() {
    var d = dashStats();
    var o = overall();
    var html = '<section class="kpi" aria-labelledby="kpi-h">';
    html += '<div class="kpi-top"><span id="kpi-h">تقدّمك الكلي</span><strong>' + o.done + " من " + o.total + " درس</strong></div>";
    html += '<div class="bar"><i style="width:' + pct(o.done, o.total) + '%"></i></div>';
    html += '<div class="kpi-grid">';
    html += '<div class="k"><b>' + d.pctDone + '%</b><span>نسبة</span></div>';
    html += '<div class="k"><b>' + d.done + "/" + d.total + '</b><span>دروس</span></div>';
    html += '<div class="k"><b>' + d.solved + "/" + d.total + '</b><span>اختبارات</span></div>';
    html += '<div class="k"><b>' + d.certs + "/" + DATA.paths.length + '</b><span>شهادات</span></div>';
    html += '<div class="k k2"><b>' + d.avg + '%</b><span>متوسط درجات الاختبارات</span></div>';
    html += '<div class="k k2"><b>' + d.examsPassed + "/" + DATA.paths.length + '</b><span>امتحانات ناجحة</span></div>';
    html += "</div></section>";
    return html;
  }

  /* لوحة الإنجازات الكاملة — تحت المسارات، زي ما كانت */
  function dashHtml() {
    var html = '<section class="dash" aria-labelledby="dash-h">';
    html += '<h2 id="dash-h" class="dash-h">لوحة التقدّم</h2>';
    html += '<div class="ach-wrap"><table class="ach"><caption class="sr-only">إنجازاتك في كل مسار</caption>';
    html += '<thead><tr><th scope="col">المسار</th><th scope="col">الدروس</th><th scope="col">الاختبارات</th><th scope="col">الامتحان</th><th scope="col">الشهادة</th></tr></thead><tbody>';
    DATA.paths.forEach(function (p) {
      var s = stats(p);
      var ex = examOf(p.id);
      var examCell = ex ? (ex.best + "/" + ex.total + (ex.passed ? " ✓" : "")) : "—";
      var certCell = certUnlocked(p) ? "✓" : "—";
      html += '<tr><th scope="row">' + esc(p.title) + "</th>";
      html += "<td>" + s.done + "/" + s.total + "</td>";
      html += "<td>" + s.solved + "/" + s.total + "</td>";
      html += "<td>" + examCell + "</td>";
      html += "<td>" + certCell + "</td></tr>";
    });
    html += "</tbody></table></div>";
    html += '<a class="btn ghost wide st-link" href="#/st">📊 تحليل الأداء — إيه اللي محتاج مراجعة</a>';
    html += "</section>";
    return html;
  }

  /* ======================== تحليل الأداء ======================== */
  /* بيقرا من سجل الأسئلة (qlog) — مفيش حقل جديد غير اللي اتوافق عليه */
  function qlogRows() {
    var rows = [];
    Object.keys(state.qlog || {}).forEach(function (k) {
      var it = state.qlog[k];
      if (!it || !(it.n > 0)) return;
      var bar = k.indexOf("|");
      if (bar < 0) return;
      var lid = k.slice(0, bar), qi = Number(k.slice(bar + 1));
      var hit = findLesson(lid);
      if (!hit) return;
      var q = (hit.lesson.quiz && hit.lesson.quiz[qi]) || null;
      rows.push({ lid: lid, qi: qi, n: it.n, w: it.w || 0, at: it.at || "", path: hit.path, lesson: hit.lesson, q: q });
    });
    return rows;
  }

  function viewStats() {
    var rows = qlogRows();
    /* نص السؤال في ملف المسار — بنحمّل المسارات الناقصة زي البحث */
    if (rows.length && !allPathsReady()) {
      renderInto('<p class="empty">بيتم تحميل تحليلك…</p>');
      ensureAllPaths(function () { render(); });
      return;
    }

    var attempts = 0, wrong = 0;
    rows.forEach(function (r) { attempts += r.n; wrong += r.w; });
    var right = attempts - wrong;
    var acc = attempts ? Math.round((right / attempts) * 100) : 0;

    var html = '<section class="st">';
    html += '<a class="crumb" href="#/">← الرئيسية</a>';
    html += "<h1>تحليل الأداء</h1>";
    html += '<p class="st-sub">الأرقام دي من إجاباتك في اختبارات الدروس. كل مرة بتضغط «تحقق من الإجابة» بنسجّل إجابتك، فالتقرير بيتحدّث لوحده.</p>';

    if (!attempts) {
      html += '<div class="st-empty">';
      html += "<p>لسه ما جاوبتش على أي سؤال.</p>";
      html += "<p>افتح أي درس، جاوب على سؤال الاختبار، واضغط «تحقق من الإجابة» — وهتلاقي تحليلك هنا.</p>";
      var nx0 = nextLesson();
      if (nx0) html += '<a class="btn" href="#/l/' + esc(nx0.lesson.id) + '">ابدأ من: ' + esc(nx0.lesson.title) + "</a>";
      html += "</div></section>";
      renderInto(html);
      return;
    }

    /* دروس محتاجة مراجعة: مجموع الغلط لكل درس */
    var byLesson = {};
    rows.forEach(function (r) {
      var e = byLesson[r.lid];
      if (!e) e = byLesson[r.lid] = { lid: r.lid, n: 0, w: 0, path: r.path, lesson: r.lesson };
      e.n += r.n; e.w += r.w;
    });
    var weak = Object.keys(byLesson).map(function (k) { return byLesson[k]; })
      .filter(function (e) { return e.w > 0; })
      .sort(function (a, b) { return (b.w - a.w) || ((b.w / b.n) - (a.w / a.n)); });

    var badQ = rows.filter(function (r) { return r.w > 0 && r.q; })
      .sort(function (a, b) { return (b.w - a.w) || (b.n - a.n); });

    html += '<div class="dash-stats st-stats">';
    html += '<div class="stat"><b>' + acc + "%</b><span>دقة الإجابات</span></div>";
    html += '<div class="stat"><b>' + right + "/" + attempts + '</b><span>إجابات صح</span></div>';
    html += '<div class="stat"><b>' + wrong + '</b><span>إجابات غلط</span></div>';
    html += '<div class="stat"><b>' + weak.length + '</b><span>دروس محتاجة مراجعة</span></div>';
    html += "</div>";

    if (weak.length) {
      html += '<h2 class="st-h">📌 دروس محتاجة مراجعة</h2>';
      html += '<div class="st-rows">';
      weak.slice(0, 6).forEach(function (e) {
        var rate = e.n ? Math.round(((e.n - e.w) / e.n) * 100) : 0;
        html += '<a class="st-row" href="#/l/' + esc(e.lid) + '">';
        html += '<span class="st-name">' + esc(e.lesson.title) + '<small>' + esc(e.path.title) + " · دقة " + rate + "%</small></span>";
        html += '<span class="st-badge">غلط ' + e.w + " من " + e.n + "</span>";
        html += "</a>";
      });
      html += "</div>";
    } else {
      html += '<p class="st-ok">مفيش درس محتاج مراجعة — كل إجاباتك صح 👏</p>';
    }

    if (badQ.length) {
      html += '<h2 class="st-h">❌ أسئلة غلطت فيها أكتر</h2>';
      html += '<div class="st-rows">';
      badQ.slice(0, 6).forEach(function (r) {
        html += '<a class="st-row st-row-q" href="#/l/' + esc(r.lid) + '">';
        html += '<span class="st-name">' + esc(r.q.q) + '<small>' + esc(r.lesson.title) + " · " + esc(r.path.title) + "</small></span>";
        html += '<span class="st-badge">×' + r.w + "</span>";
        html += "</a>";
      });
      html += "</div>";
    }

    /* دقة كل مسار */
    var byPath = {};
    rows.forEach(function (r) {
      var e = byPath[r.path.id];
      if (!e) e = byPath[r.path.id] = { path: r.path, n: 0, w: 0 };
      e.n += r.n; e.w += r.w;
    });
    var pathList = DATA.paths.filter(function (p) { return byPath[p.id]; });
    if (pathList.length) {
      html += '<h2 class="st-h">📚 دقتك في كل مسار</h2>';
      html += '<div class="st-paths">';
      pathList.forEach(function (p) {
        var e = byPath[p.id];
        var rate = e.n ? Math.round(((e.n - e.w) / e.n) * 100) : 0;
        html += '<div class="st-path">';
        html += '<span class="st-pname">' + esc(p.title) + "</span>";
        html += '<span class="bar st-pbar"><i style="width:' + rate + '%"></i></span>';
        html += '<span class="st-pnum">' + rate + "% · " + e.n + " سؤال</span>";
        html += "</div>";
      });
      html += "</div>";
    }

    html += '<p class="st-foot">سجل الأسئلة محفوظ مع تقدّمك، وبيتصدّر ويتستورد معاه — ومش بيتشال لو غيّرت الجهاز.</p>';
    html += "</section>";
    renderInto(html);
  }

  /* ======================== الرئيسية ======================== */
  /* ======================== نصوص وصور الشاشات ========================
     كل نص وصورة في الرئيسية والأقسام والمفضلة وحسابي بيتقرا من
     content/ui.json — نفس مجلد المحتوى اللي لوحة التحكم بتعدّله.
     الافتراضي هنا خطة ب لو الملف مش موجود (أول زيارة أوفلاين). */
  var UI = {
    brand: { name: "أكاديمية البرمجة", tagline: "تعلم .. طبق .. احترف", logo: "logo.png" },
    tabs: [
      { id: "home", label: "الرئيسية", icon: "🏠", href: "#/" },
      { id: "sections", label: "الأقسام", icon: "📚", href: "#/sections" },
      { id: "fav", label: "المفضلة", icon: "⭐", href: "#/fav" },
      { id: "me", label: "حسابي", icon: "👤", href: "#/me" }
    ],
    home: {
      hero: { title: "رحلتك في عالم البرمجة تبدأ من هنا", cta: "ابدأ الآن", image: "assets/cover.jpg" },
      tiles: [
        { id: "ach", icon: "🏆", title: "إنجازاتي", sub: "شاهد تقدّمك", href: "#/st" },
        { id: "lessons", icon: "▶️", title: "دروسـي", sub: "ابدأ التعلم", href: "#/sections/lessons" },
        { id: "library", icon: "📚", title: "المكتبة", sub: "مصادر مفيدة", href: "#/q/" },
        { id: "tools", icon: "🔑", title: "الأدوات", sub: "أدوات المطوّر", href: "#/ch" }
      ],
      row: { icon: "⭐", title: "الاختبارات والتقييمات", sub: "اختر مستواك وتابع نتيجتك", href: "#/st" }
    },
    sections: {
      title: "الأقسام", sub: "اختار قسم وابدأ من أول درس",
      lessonsCard: { title: "دروسـي", sub: "كل الدروس والمسارات في مكان واحد", icon: "▶️", href: "#/sections/lessons" },
      groups: [
        { id: "ai", title: "الذكاء الاصطناعي", sub: "AI · وكلاء · تحليل بيانات", icon: "🤖", paths: ["ai", "agt", "data"] },
        { id: "prog", title: "البرمجة", sub: "أساسيات · ويب · مشاريع", icon: "🧩", paths: ["js", "web", "prj"] },
        { id: "langs", title: "لغات البرمجة", sub: "Python · موبايل · قواعد بيانات · أمن", icon: "💻", paths: ["py", "mob", "db", "sec"] }
      ]
    },
    fav: { title: "المفضلة", emptyTitle: "لسه مفيش حاجة في المفضلة", emptySub: "أي درس أو مسار تحبه هيظهر هنا — الشاشة دي بتفضل فاضية لحد ما تضيف حاجة." },
    account: {
      title: "حسابي",
      menu: [
        { id: "profile", icon: "👤", title: "ملفي الشخصي", href: "#/profile" },
        { id: "settings", icon: "⚙️", title: "إعدادات الحساب", href: "#/settings" },
        { id: "notifications", icon: "🔔", title: "إشعاراتي", href: "#/notifications" },
        { id: "help", icon: "🎧", title: "المساعدة والدعم", href: "#/help" },
        { id: "about", icon: "ℹ️", title: "عن الأكاديمية", href: "#/about" },
        { id: "logout", icon: "🚪", title: "تسجيل الخروج", action: "logout" }
      ],
      banner: { title: "معاً نحو\nمستقبل أفضل", icon: "🏆" }
    },
    info: {
      notifications: { title: "إشعاراتي", empty: "مفيش إشعارات لسه. أول ما يحصل جديد هتلاقيه هنا." },
      help: {
        title: "المساعدة والدعم",
        body: [
          "تقدّمك بيتحفظ على جهازك، وبيتزامن مع حسابك على السيرفر أول ما تكون متصل.",
          "لو غيّرت الجهاز: سجّل دخول بنفس الحساب، وبعدين من «إعدادات الحساب» اضغط «استرجع تقدّمي من السيرفر».",
          "الشهادة بتفتح لما تخلّص كل دروس المسار وتحل اختباراته وتجيب ٧٠٪ أو أكتر.",
          "الأكاديمية بتشتغل أوفلاين بعد أول زيارة — الدروس والامتحانات والشهادة."
        ]
      },
      about: {
        title: "عن الأكاديمية",
        body: [
          "أكاديمية عربية لتعليم البرمجة والذكاء الاصطناعي: ١٠ مسارات × ١٠ دروس = ١٠٠ درس.",
          "كل درس فيه شرح + مثال كود + تمرين + تصحيح + اختبار قصير، وفي آخر كل مسار امتحان نهائي وشهادة إتمام.",
          "من إعداد مستر يوسف."
        ]
      }
    }
  };

  function applyUi(cfg) {
    if (!cfg || typeof cfg !== "object") return false;
    ["brand", "tabs", "home", "sections", "fav", "account", "info"].forEach(function (k) {
      if (cfg[k]) UI[k] = cfg[k];
    });
    return true;
  }

  function loadUi(done) {
    getJSON("content/ui.json").then(function (cfg) {
      var changed = applyUi(cfg);
      if (changed) { paintTabs(); }
      if (done) done(changed);
    }, function () { if (done) done(false); });
  }

  /* ---------- الرئيسية (تصميم مستر يوسف) ---------- */
  function viewHome() {
    var o = overall();
    var nx = nextLesson();
    var lo = lastOpenedLesson();
    var goLesson = lo ? lo.lesson : (nx ? nx.lesson : null);
    var H = UI.home || {};
    var hero = H.hero || {};
    var html = '<section class="home">';

    html += '<div class="home-hero">';
    html += '<img src="' + esc(hero.image || "assets/cover.jpg") + '" alt="">';
    html += '<div class="hh-in">';
    html += "<h2>" + esc(hero.title || "") + "</h2>";
    html += '<a class="hh-go" href="' + (goLesson ? "#/l/" + esc(goLesson.id) : (H.tiles && H.tiles[1] ? H.tiles[1].href : "#/sections/lessons")) + '">' + esc(hero.cta || "ابدأ الآن") + " ‹</a>";
    html += "</div></div>";
    html += '<div class="home-dots"><i class="on"></i><i></i><i></i></div>';

    html += '<div class="home-grid">';
    (H.tiles || []).forEach(function (t) {
      html += '<a class="home-tile" href="' + esc(t.href) + '"><span class="ht-ico">' + iconOf(t.icon) + "</span><b>" + esc(t.title) + "</b><span>" + esc(t.sub) + "</span></a>";
    });
    html += "</div>";

    if (H.row) {
      html += '<a class="home-row" href="' + esc(H.row.href) + '">';
      html += '<span class="hr-l"><span class="hr-ico">' + iconOf(H.row.icon) + "</span><span><b>" + esc(H.row.title) + "</b><small>" + esc(H.row.sub) + "</small></span></span>";
      html += '<span class="hr-ar">‹</span></a>';
    }

    html += '<div class="overall home-overall">';
    html += '<div class="overall-top"><span>تقدّمك الكلي</span><strong>' + o.done + " من " + o.total + " درس</strong></div>";
    html += '<div class="bar"><i style="width:' + pct(o.done, o.total) + '%"></i></div>';
    html += "</div>";

    html += pointsHtml();
    html += '<details class="more"><summary>لوحة التقدّم — إنجازاتك في كل مسار</summary>' + dashHtml() + "</details>";
    html += '<details class="more"><summary>معرض مشاريع المسارات</summary>' + galleryHtml() + "</details>";

    var daysSince = 999;
    if (state.lastExport) {
      var t = Date.parse(state.lastExport);
      if (!isNaN(t)) daysSince = Math.floor((Date.now() - t) / 86400000);
    }
    var hasData = Object.keys(state.lessons).length > 0 || Object.keys(state.quiz).length > 0;
    if (hasData && daysSince >= 14) {
      html += '<div class="backup-note"><strong>نسخة احتياطية:</strong> ' +
        (state.lastExport ? "آخر تصدير كان من " + daysSince + " يوم." : "لسه ما صدّرتش تقدّمك ولا مرة.") +
        ' اضغط «تصدير التقدّم» تحت عشان ما تضيعش لو غيّرت الجهاز.</div>';
    }

    renderInto(html);
  }

  /* ---------- الأقسام ---------- */
  function viewSections() {
    var S = UI.sections || {};
    var html = '<section class="lessons">';
    html += '<div class="lessons-head"><a class="icon-btn" href="#/" aria-label="رجوع">‹</a><h1>' + esc(S.title || "الأقسام") + "</h1></div>";
    if (S.sub) html += '<p class="people-sub">' + esc(S.sub) + "</p>";
    if (S.lessonsCard) {
      html += '<a class="home-row" href="' + esc(S.lessonsCard.href) + '">';
      html += '<span class="hr-l"><span class="hr-ico">' + iconOf(S.lessonsCard.icon) + "</span><span><b>" + esc(S.lessonsCard.title) + "</b><small>" + esc(S.lessonsCard.sub) + "</small></span></span>";
      html += '<span class="hr-ar">‹</span></a>';
    }
    (S.groups || []).forEach(function (g) {
      var n = (g.paths || []).length;
      html += '<a class="home-row" href="#/sections/' + esc(g.id) + '">';
      html += '<span class="hr-l"><span class="hr-ico">' + iconOf(g.icon) + "</span><span><b>" + esc(g.title) + "</b><small>" + esc(g.sub || "") + "</small></span></span>";
      html += '<span class="hr-ar">' + (n ? n + " ‹" : "‹") + "</span></a>";
    });
    html += "</section>";
    renderInto(html);
  }

  function viewSectionGroup(id) {
    var S = UI.sections || {};
    var g = (S.groups || []).filter(function (x) { return x.id === id; })[0];
    if (!g) { viewSections(); return; }
    var html = '<section class="lessons">';
    html += '<div class="lessons-head"><a class="icon-btn" href="#/sections" aria-label="رجوع">‹</a><h1>' + esc(g.title) + "</h1></div>";
    var any = 0;
    (g.paths || []).forEach(function (pid) {
      var p = findPath(pid);
      if (!p) return;
      any++;
      var s = stats(p);
      html += '<a class="course-card" href="#/p/' + esc(p.id) + '">';
      html += '<span class="cc-ico">' + logoImg(p, "cc-logo", 22) + "</span>";
      html += '<span class="cc-t"><b>' + esc(p.title) + "</b><small>" + esc(p.desc || "") + "</small></span>";
      html += '<span class="cc-bar"><i style="width:' + pct(s.done, s.total) + '%"></i></span>';
      html += '<span class="cc-pct">' + pct(s.done, s.total) + "% · " + s.done + "/" + s.total + " درس</span>";
      html += "</a>";
    });
    if (!any) html += '<p class="empty">القسم ده لسه مفيش فيه مسارات.</p>';
    html += "</section>";
    renderInto(html);
  }

  /* ---------- المفضلة (فاضية لحد ما تتحط حاجة) ---------- */
  function viewFav() {
    var F = UI.fav || {};
    var html = '<section class="lessons">';
    html += '<div class="lessons-head"><a class="icon-btn" href="#/" aria-label="رجوع">‹</a><h1>' + esc(F.title || "المفضلة") + "</h1></div>";
    html += '<div class="fav-wrap"><div class="fav-empty"><div class="fe-ico">'+iconOf("star")+'</div>';
    html += "<b>" + esc(F.emptyTitle || "لسه مفيش حاجة في المفضلة") + "</b>";
    html += "<p>" + esc(F.emptySub || "") + "</p>";
    html += "</div></div></section>";
    renderInto(html);
  }

  /* ---------- شاشات معلومات (إشعاراتي · المساعدة · عن الأكاديمية) ---------- */
  function viewInfo(key) {
    var I = (UI.info && UI.info[key]) || { title: "", body: [] };
    var html = '<section class="lessons">';
    html += '<div class="lessons-head"><a class="icon-btn" href="#/me" aria-label="رجوع">‹</a><h1>' + esc(I.title || "") + "</h1></div>";
    if (I.empty) {
      html += '<div class="fav-empty"><div class="fe-ico">'+iconOf("bell")+'</div><b>' + esc(I.empty) + "</b></div>";
    } else {
      html += '<div class="me-box">';
      (I.body || []).forEach(function (line) { html += '<p class="me-line">' + esc(line) + "</p>"; });
      html += "</div>";
    }
    html += "</section>";
    renderInto(html);
  }

  /* ---------- دروسي: بحث + فلاتر + كروت المسارات ---------- */
  var LESSON_FILTER = "all";
  var LESSON_Q = "";
  var LESSON_FILTERS = [
    { id: "all", t: "الكل" }, { id: "js", t: "برمجة" }, { id: "web", t: "Web" },
    { id: "py", t: "Python" }, { id: "mob", t: "موبايل" }, { id: "ai", t: "ذكاء اصطناعي" },
    { id: "data", t: "بيانات" }, { id: "db", t: "قواعد بيانات" }, { id: "sec", t: "أمن" },
    { id: "agt", t: "وكلاء" }, { id: "prj", t: "مشاريع" }
  ];

  function viewLessons() {
    var q = LESSON_Q.trim();
    var html = '<section class="lessons">';
    html += '<div class="lessons-head"><a class="icon-btn" href="#/sections" aria-label="رجوع">‹</a><h1>دروسـي</h1></div>';
    html += '<label class="lessons-search"><span aria-hidden="true">🔍</span><input id="lessons-q" type="search" placeholder="ابحث عن دورة أو موضوع…" value="' + esc(LESSON_Q) + '" autocomplete="off"></label>';
    html += '<div class="chips-row">';
    LESSON_FILTERS.forEach(function (f) {
      html += '<button type="button" class="chip-f' + (LESSON_FILTER === f.id ? " on" : "") + '" data-f="' + esc(f.id) + '">' + esc(f.t) + "</button>";
    });
    html += "</div>";

    var shown = 0;
    DATA.paths.forEach(function (p) {
      if (LESSON_FILTER !== "all" && p.id !== LESSON_FILTER) return;
      if (q) {
        var hay = (p.title + " " + (p.desc || "")).toLowerCase();
        var hit = hay.indexOf(q.toLowerCase()) > -1;
        if (!hit) {
          hit = p.lessons.some(function (l) { return String(l.title).toLowerCase().indexOf(q.toLowerCase()) > -1; });
        }
        if (!hit) return;
      }
      shown++;
      var s = stats(p);
      html += '<a class="course-card" href="#/p/' + esc(p.id) + '">';
      html += '<span class="cc-ico">' + logoImg(p, "cc-logo", 22) + "</span>";
      html += '<span class="cc-t"><b>' + esc(p.title) + "</b><small>" + esc(p.desc || "") + "</small></span>";
      html += '<span class="cc-bar"><i style="width:' + pct(s.done, s.total) + '%"></i></span>';
      html += '<span class="cc-pct">' + pct(s.done, s.total) + "% · " + s.done + "/" + s.total + " درس</span>";
      html += "</a>";
    });
    if (!shown) html += '<p class="empty">مفيش مسار بالاسم ده — جرّب كلمة تانية.</p>';
    html += "</section>";
    renderInto(html);

    var box = document.getElementById("lessons-q");
    if (box) {
      box.addEventListener("input", function () {
        LESSON_Q = box.value;
        var at = box.selectionStart;
        viewLessons();
        var again = document.getElementById("lessons-q");
        if (again) { again.focus(); try { again.setSelectionRange(at, at); } catch (e) {} }
      });
    }
    var chips = document.querySelectorAll(".chip-f");
    for (var i = 0; i < chips.length; i++) {
      chips[i].addEventListener("click", function () {
        LESSON_FILTER = this.getAttribute("data-f") || "all";
        viewLessons();
      });
    }
  }

  function galleryHtml() {
    var html = '<div class="gal-grid">';
    DATA.paths.forEach(function (p) {
      if (!p.project) return;
      var s2 = stats(p);
      var full = s2.done === s2.total;
      html += '<a class="gal' + (full ? " gal-on" : "") + '" href="#/p/' + esc(p.id) + '">';
      html += '<span class="gal-p">' + logoImg(p, "gal-logo", 18) + esc(p.title) + "</span>";
      html += '<strong class="gal-t">' + esc(p.project.title) + "</strong>";
      html += '<span class="gal-s">' + (full ? "جاهز ✓" : s2.done + " من " + s2.total + " درس") + "</span>";
      html += "</a>";
    });
    html += "</div>";
    return html;
  }

  /* ======================== المسار ======================== */
  function viewPath(p) {
    var c = certScore(p);
    var s = c.s;
    var unlocked = certUnlocked(p);
    var html = "";

    html += '<section class="page-head"' + pathStyle(p) + ">";
    html += '<a class="crumb" href="#/">← كل المسارات</a>';
    html += '<h1 class="with-logo">' + logoImg(p, "h1-logo", 30) + "<span>" + esc(p.title) + "</span></h1>";
    html += "<p>" + esc(p.desc) + "</p>";
    html += '<div class="bar"><i style="width:' + pct(s.done, s.total) + '%"></i></div>';
    html += '<p class="done-note">' + s.done + " من " + s.total + " درس مخلص · " + s.solved + " من " + s.total + " اختبار محلول</p>";
    html += "</section>";

    html += '<ul class="lessons"' + pathStyle(p) + ">";
    p.lessons.forEach(function (l, i) {
      var done = isDone(l.id);
      var q = quizOf(l.id);
      html += '<li><a class="lesson-row" href="#/l/' + esc(l.id) + '">';
      html += '<span class="num' + (done ? " done" : "") + '">' + (done ? "✓" : (i + 1)) + "</span>";
      html += '<span class="lesson-name">' + levelChip(l) + esc(l.title) + '<span class="lesson-sub">' + l.mins + " دقايق · " + quizCount(l) + " أسئلة" + (q ? " · نتيجتك " + q.score + "/" + q.total : "") + "</span></span>";
      html += done ? '<span class="tick">تم</span>' : '<span class="tick muted-tick">›</span>';
      html += "</a></li>";
      (p.tracks || []).forEach(function (tr) {
        if (tr.after !== l.id) return;
        html += '<li class="track-row"><div class="track">';
        html += '<div class="track-head"><span class="track-tag">مسار تطبيقي</span><strong>' + esc(tr.title) + "</strong></div>";
        html += '<p class="track-goal">' + esc(tr.goal) + "</p>";
        html += '<ol class="track-steps">';
        (tr.steps || []).forEach(function (st) { html += "<li>" + esc(st) + "</li>"; });
        html += "</ol>";
        if (tr.deliver) html += '<p class="track-deliver"><strong>الناتج:</strong> ' + esc(tr.deliver) + "</p>";
        html += "</div></li>";
      });
    });
    html += "</ul>";

    if (examBankSize(p)) {
      html += '<div class="exam-box"' + pathStyle(p) + ">";
      html += '<div class="exam-icon">🎓</div>';
      html += "<div><h2>الامتحان النهائي</h2>";
      var ex = examOf(p.id);
      html += "<p>بنك " + examBankSize(p) + " سؤال، كل محاولة بتسحب " + Math.min(examSizeOf(p), examBankSize(p)) + " أسئلة عشوائية باختيارات مخلوطة. النجاح من " + (p.examPass || EXAM_PASS) + "٪.";
      if (ex) html += ' <strong class="exam-best">أفضل نتيجة: ' + ex.best + " من " + ex.total + (ex.passed ? " ✓" : "") + "</strong>";
      html += "</p>";
      if (examOpen(p)) html += '<a class="btn" href="#/e/' + esc(p.id) + '">ابدأ الامتحان</a></div></div>';
      else html += '<p class="exam-closed">الامتحان بيفتح يوم ' + examDateLabel(p) + "</p></div></div>";
    }

    if (p.project) {
      html += '<div class="proj"' + pathStyle(p) + ">";
      html += '<div class="proj-head"><span class="proj-tag">مشروع المسار</span><h2>' + esc(p.project.title) + "</h2></div>";
      html += "<p>" + esc(p.project.goal) + "</p>";
      html += '<ol class="proj-steps">';
      (p.project.steps || []).forEach(function (st) { html += "<li>" + esc(st) + "</li>"; });
      html += "</ol>";
      if (p.project.check) html += '<p class="proj-check"><strong>معيار القبول:</strong> ' + esc(p.project.check) + "</p>";
      html += "</div>";
    }

    html += '<div class="cert-box' + (unlocked ? " open" : "") + '"' + pathStyle(p) + ">";
    html += '<div class="cert-icon">🏅</div>';
    html += "<div><h2>شهادة إتمام المسار</h2>";
    if (unlocked) {
      html += '<p>مبروك — خلصت دروس المسار واختباراته. تقدر تشوف الشهادة وتطبعها.</p>';
      html += '<a class="btn" href="#/c/' + esc(p.id) + '">شوف الشهادة</a>';
    } else {
      var needL = s.total - s.done;
      var needQ = s.total - s.solved;
      html += '<p>بتفتح لما تخلص كل الدروس وتحل كل الاختبارات وتجيب ' + CERT_MIN + "٪ على الأقل في مجموع الاختبارات. ";
      html += needL > 0 ? "فاضل " + needL + " درس. " : "";
      html += needQ > 0 ? "فاضل " + needQ + " اختبار. " : "";
      if (needL <= 0 && needQ <= 0) html += "نتيجتك دلوقتي " + c.pctScore + "٪ — لازم " + CERT_MIN + "٪. ";
      html += "</p>";
    }
    html += "</div></div>";

    renderInto(html);
  }

  /* ======================== sandbox تصحيح التمارين ======================== */
  /* الكود بيشتغل على جهاز المستخدم جوه Web Worker، بمهلة ٢.٥ ثانية،
     من غير سيرفر ومن غير أي CDN — شغال أوفلاين. */
  var SB_TIMEOUT = 2500;
  /* مسودة كود الطالب وآخر رسالة — بنحفظهم في الذاكرة عشان أي إعادة رسم
     للصفحة (مزامنة أو تحديث تقدّم) ما تمسحش اللي هو كاتبه ولا نتيجة آخر تشغيل. */
  var SB_DRAFT = {}, SB_MSG = {}, CH_DRAFT = {}, CH_MSG = {};
  var SB_SRC = [
    /* قفل الشبكة جوّه الـsandbox: أي محاولة fetch/XHR/WebSocket/importScripts
       بترمي خطأ بدل ما تروح للشبكة. التواصل الوحيد المسموح هو postMessage. */
    'var __net="الشبكة مقفولة جوّه الـsandbox.";',
    'function __block(){throw new Error(__net)}',
    'try{delete self.fetch}catch(_){self.fetch=__block}',
    'try{delete self.XMLHttpRequest}catch(_){self.XMLHttpRequest=__block}',
    'try{delete self.WebSocket}catch(_){self.WebSocket=__block}',
    'try{delete self.EventSource}catch(_){self.EventSource=__block}',
    'try{delete self.importScripts}catch(_){self.importScripts=__block}',
    'try{delete self.Worker}catch(_){self.Worker=__block}',
    'try{delete self.SharedWorker}catch(_){self.SharedWorker=__block}',
    'try{self.navigator.sendBeacon=__block}catch(_){}',
    'try{self.caches&&(self.caches.open=__block)}catch(_){}',
    'try{delete self.indexedDB}catch(_){}',
    'self.onmessage=function(e){',
    'var d=e.data,logs=[],fmt=function(v){',
    ' if(typeof v==="string")return v;',
    ' if(typeof v==="undefined")return "undefined";',
    ' try{return JSON.stringify(v)}catch(_){return String(v)}',
    '};',
    'var con={log:function(){logs.push([].slice.call(arguments).map(fmt).join(" "))},',
    ' error:function(){logs.push([].slice.call(arguments).map(fmt).join(" "))},',
    ' warn:function(){},info:function(){}};',
    'try{',
    ' var fn=new Function("console", d.code + (d.assert? "\\n;return ("+d.assert+");" : "\\n;return true;"));',
    ' var res=fn(con);',
    ' self.postMessage({ok:true,logs:logs,assert:res===undefined?true:res});',
    '}catch(err){self.postMessage({ok:false,logs:logs,error:String((err&&err.message)||err)})}',
    '};'
  ].join("\n");

  function runSandbox(code, assertExpr) {
    return new Promise(function (resolve) {
      var w = null, done = false, timer = null;
      function finish(r) { if (done) return; done = true; if (timer) clearTimeout(timer); try { if (w) w.terminate(); } catch (_) {} resolve(r); }
      try {
        var url = URL.createObjectURL(new Blob([SB_SRC], { type: "text/javascript" }));
        w = new Worker(url);
      } catch (e) { finish({ ok: false, blocked: true }); return; }
      timer = setTimeout(function () { finish({ ok: false, timeout: true }); }, SB_TIMEOUT);
      w.onmessage = function (ev) { finish(ev.data || { ok: false, error: "مفيش نتيجة" }); };
      w.onerror = function (err) { finish({ ok: false, error: String((err && err.message) || "خطأ في التشغيل") }); };
      w.postMessage({ code: code, assert: assertExpr || "" });
    });
  }

  function judge(check, r) {
    if (r.timeout) return { pass: false, msg: "الكود واخد أكتر من " + (SB_TIMEOUT / 1000) + " ثانية — غالبًا فيه حلقة for/while مش بتقف. قلّل التكرار أو اتأكد من شرط الخروج." };
    if (r.blocked) return { pass: false, msg: "المتصفح مش سامح بالـsandbox هنا. جرّب على كروم أو من التطبيق." };
    if (!r.ok) return { pass: false, msg: "الكود وقف بخطأ: " + (r.error || "غير معروف") };
    var logs = (r.logs || []).map(function (x) { return String(x).trim(); }).filter(function (x) { return x !== ""; });
    var joined = logs.join("\n");
    if (check.assert && r.assert !== true) return { pass: false, msg: "الكود اشتغل، بس النتيجة مش المطلوبة. راجع الشرط في التمرين." };
    if (check.minLogs && logs.length < check.minLogs) return { pass: false, msg: "محتاج تطبع " + check.minLogs + " سطر على الأقل في الـconsole (طبع " + logs.length + ")." };
    if (check.expect) {
      for (var i = 0; i < check.expect.length; i++) {
        if (logs.indexOf(String(check.expect[i]).trim()) === -1) {
          return { pass: false, msg: "ناقص في الطباعة: " + check.expect[i] + ". اللي طبعته: " + (logs.length ? logs.join(" · ") : "مفيش حاجة") };
        }
      }
    }
    if (check.contains) {
      for (var j = 0; j < check.contains.length; j++) {
        if (joined.indexOf(String(check.contains[j])) === -1) {
          return { pass: false, msg: "المخرجات مش فيها: " + check.contains[j] + ". اللي طبعته: " + (logs.length ? logs.join(" · ") : "مفيش حاجة") };
        }
      }
    }
    return { pass: true, msg: "تمام ✓ الكود بيطلع المطلوب." + (logs.length ? " المخرجات: " + logs.join(" · ") : "") };
  }

  /* ======================== لغات التمارين ======================== */
  /* الدرس اللي مالوش check.lang بيتعامل جافاسكريبت (زي ما كان). */
  function sbLangOf(check) {
    return (check && check.lang) || "javascript";
  }
  function sbLabel(lang) {
    if (lang === "python") return "جرّب حلك: بايثون بيتشغّل على جهازك في المتصفح — أول مرة بينزّل المحرّك (حوالي ١٠ ميجا) وبعدها بيشتغل أوفلاين.";
    if (lang === "sql") return "جرّب حلك: الاستعلام بيتشغّل على قاعدة بيانات مؤقتة على جهازك — نفس محرّك SQLite، من غير سيرفر.";
    if (lang === "html") return "جرّب حلك: الصفحة بتتعرض في إطار معزول على جهازك، والتصحيح بيقرا العناصر اللي كتبتها.";
    if (lang === "json") return "جرّب حلك: الملف بيتقرا ويتحقق منه على جهازك، من غير سيرفر.";
    return "جرّب حلك: بيتشغّل على جهازك جوه sandbox بمهلة " + (SB_TIMEOUT / 1000) + " ثانية — من غير سيرفر.";
  }
  function sbPlaceholder(lang) {
    if (lang === "python") return "# اكتب كود بايثون هنا";
    if (lang === "sql") return "-- اكتب استعلام SQL هنا";
    if (lang === "html") return "<!-- اكتب HTML هنا -->";
    if (lang === "json") return "{ }  // اكتب JSON هنا";
    return "// اكتب الكود هنا";
  }

  /* ======================== الدرس ======================== */
  function viewLesson(p, l) {
    setLastOpened(l.id);
    var all = flat();
    var idx = -1;
    for (var i = 0; i < all.length; i++) if (all[i].lesson.id === l.id) idx = i;
    var prev = idx > 0 ? all[idx - 1].lesson : null;
    var next = idx < all.length - 1 ? all[idx + 1].lesson : null;
    var done = isDone(l.id);
    var saved = quizOf(l.id);

    var html = '<article class="lesson"' + pathStyle(p) + ">";
    html += '<a class="crumb" href="#/p/' + esc(p.id) + '">← ' + esc(p.title) + "</a>";
    html += "<h1>" + levelChip(l) + esc(l.title) + "</h1>";

    html += '<div class="block"><h2>📘 الشرح</h2>';
    l.body.forEach(function (t) { html += "<p>" + esc(t) + "</p>"; });
    html += "</div>";

    html += '<div class="block"><div class="code-head"><h2>💻 مثال كود</h2>';
    html += '<button class="copy" type="button">نسخ</button></div>';
    html += '<div class="code-lang">' + esc(l.code.lang) + "</div>";
    html += '<pre dir="ltr"><code id="code-' + esc(l.id) + '"></code></pre></div>';

    html += '<div class="block exercise"><h2>✍️ تمرين</h2><p>' + esc(l.exercise) + "</p>";
    if (l.solution) {
      html += '<button class="sol-btn" id="sol-btn" type="button">الإجابة النموذجية</button>';
      html += '<div class="sol" id="sol" hidden><p class="sol-text">' + esc(l.solution) + "</p>";
      if (l.solCode) html += '<div class="code-lang">' + esc(l.code.lang) + '</div><pre dir="ltr" class="sol-code"><code id="sol-code"></code></pre>';
      html += "</div>";
    }
    if (l.check) {
      var sbLang = sbLangOf(l.check);
      html += '<div class="sandbox">';
      html += '<p class="sb-label">' + esc(sbLabel(sbLang)) + "</p>";
      html += '<textarea id="sb-code" class="sb-code" dir="ltr" spellcheck="false" rows="7" placeholder="' + esc(sbPlaceholder(sbLang)) + '"></textarea>';
      html += '<div class="sb-actions"><button class="btn" id="sb-run" type="button">صحّح حلي</button>';
      html += '<button class="btn ghost" id="sb-reset" type="button">امسح</button></div>';
      html += '<div class="sb-out" id="sb-out" aria-live="polite"></div>';
      html += "</div>";
    }
    html += "</div>";

    html += '<section class="quiz"><h2>🧠 اختبار قصير</h2>';
    l.quiz.forEach(function (q, qi) {
      var order = shuffledIndexes(q.options.length);
      html += '<div class="q" data-q="' + qi + '">';
      html += '<p class="q-text">' + (qi + 1) + ". " + esc(q.q) + "</p>";
      html += '<div class="opts">';
      order.forEach(function (oi) {
        html += '<label class="opt"><input type="radio" name="q' + qi + '" value="' + oi + '"><span>' + esc(q.options[oi]) + "</span></label>";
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

    renderInto(html);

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

    var solBtn = document.getElementById("sol-btn");
    if (solBtn) {
      solBtn.addEventListener("click", function () {
        var box = document.getElementById("sol");
        var codeEl2 = document.getElementById("sol-code");
        if (codeEl2 && l.solCode) codeEl2.textContent = l.solCode;
        if (box.hasAttribute("hidden")) { box.removeAttribute("hidden"); solBtn.textContent = "إخفاء الإجابة"; }
        else { box.setAttribute("hidden", ""); solBtn.textContent = "الإجابة النموذجية"; }
      });
    }

    var sbRun = document.getElementById("sb-run");
    var sbOut = document.getElementById("sb-out");
    var sbCode = document.getElementById("sb-code");
    var sbReset = document.getElementById("sb-reset");
    if (sbCode && SB_DRAFT[l.id]) sbCode.value = SB_DRAFT[l.id];
    else if (sbCode && l.check && l.check.starter) sbCode.value = l.check.starter;
    if (sbOut && SB_MSG[l.id]) { sbOut.className = SB_MSG[l.id].cls; sbOut.textContent = SB_MSG[l.id].msg; }
    function sbSet(cls, msg) {
      SB_MSG[l.id] = { cls: cls, msg: msg };
      var o = document.getElementById("sb-out");
      if (o) { o.className = cls; o.textContent = msg; }
    }
    if (sbRun && sbCode && sbOut) {
      sbCode.addEventListener("input", function () { SB_DRAFT[l.id] = sbCode.value; });
      sbRun.addEventListener("click", function () {
        var code = sbCode.value || "";
        SB_DRAFT[l.id] = code;
        if (!code.trim()) { sbSet("sb-out bad", "اكتب كود الأول."); return; }
        sbSet("sb-out", "بشتغل…");
        sbRun.disabled = true;
        var sbLang = sbLangOf(l.check);
        /* جافاسكريبت: الـsandbox بتاع الأكاديمية زي ما هو.
           اللغات التانية: checks.js بيستخدم مشغّل المحرر الموجود للمنصة. */
        var run = sbLang === "javascript"
          ? runSandbox(code, (l.check && l.check.assert) || "").then(function (r) { return judge(l.check || {}, r); })
          : (window.ACADEMY_CHECKS ? window.ACADEMY_CHECKS.run(l.check, code, sbSet) : Promise.reject(new Error("مشغّل التصحيح مش محمّل")));
        run.then(function (v) {
          v = v || { pass: false, msg: "مفيش نتيجة من التصحيح." };
          sbSet("sb-out " + (v.pass ? "ok" : "bad"), v.msg);
          var b = document.getElementById("sb-run");
          if (b) b.disabled = false;
        }, function () {
          sbSet("sb-out bad", "حصلت مشكلة في التشغيل. جرّب تاني.");
          var b = document.getElementById("sb-run");
          if (b) b.disabled = false;
        });
      });
      if (sbReset) sbReset.addEventListener("click", function () { SB_DRAFT[l.id] = ""; sbCode.value = ""; sbSet("sb-out", ""); });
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
          var right = optLabel(box, q.answer);
          if (picked) {
            answered++;
            var val = Number(picked.value);
            logAnswer(l.id, qi, val === q.answer);
            if (val === q.answer) {
              score++;
              if (right) right.classList.add("correct");
            } else {
              var chosen = optLabel(box, val);
              if (chosen) chosen.classList.add("wrong");
              if (right) right.classList.add("correct");
            }
          } else if (right) {
            right.classList.add("correct");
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
    var c = certScore(p);
    var s = c.s;
    var unlocked = certUnlocked(p);

    if (!unlocked) {
      var needL = s.total - s.done;
      var needQ = s.total - s.solved;
      var html = '<section class="page-head">';
      html += '<a class="crumb" href="#/p/' + esc(p.id) + '">← ' + esc(p.title) + "</a>";
      html += "<h1>الشهادة لسه مقفولة</h1>";
      html += "<p>لازم تخلص كل دروس المسار، تحل كل اختباراته، وتجيب " + CERT_MIN + "٪ على الأقل في مجموع الاختبارات.</p>";
      html += nameFieldHtml();
      html += '<div class="block"><p>الدروس: ' + s.done + " من " + s.total + "</p><p>الاختبارات: " + s.solved + " من " + s.total + "</p>";
      html += "<p>النتيجة: " + s.score + " من " + s.totalQ + " (" + c.pctScore + "٪) — المطلوب " + CERT_MIN + "٪</p>";
      if (needL > 0) html += "<p>فاضل " + needL + " درس.</p>";
      if (needQ > 0) html += "<p>فاضل " + needQ + " اختبار.</p>";
      html += '<a class="btn" href="#/p/' + esc(p.id) + '">رجوع للمسار</a></div></section>';
      renderInto(html);
      bindNameField();
      return;
    }

    var html2 = nameFieldHtml();
    var hasBg = !!CERT_BG.src;
    html2 += '<section class="cert">';
    var col = PATH_COLORS[p.id] || { c: "#111111", s: "#FBF3D6" };
    html2 += '<div class="cert-inner' + (hasBg ? " has-bg" : "") + '" data-tone="' + esc(CERT_BG.tone || "light") + '"' +
      ' style="--pc:' + col.c + ";--pcs:" + col.s + (hasBg ? ";--cert-bg:url(&quot;" + esc(CERT_BG.src) + "&quot;)" : "") + '"' + ">";
    html2 += '<div class="cert-body">';
    html2 += '<p class="cert-foot"><span>' + esc(arDate(state.at || new Date().toISOString())) + "</span><span>" + esc(certCode(p)) + "</span></p>";
    html2 += '<div class="cert-badge">🏅</div>';
    html2 += '<p class="cert-kicker">أكاديمية مستر يوسف</p>';
    html2 += '<h1 class="cert-title">شهادة إتمام</h1>';
    html2 += '<p class="cert-for">تشهد بأن</p>';
    html2 += '<p class="cert-name">' + esc(studentName()) + '</p>';
    html2 += '<p class="cert-for">أتمّ مسار</p>';
    html2 += '<p class="cert-path">' + logoImg(p, "cert-logo", 22) + "<span>" + esc(p.title) + "</span></p>";
    html2 += '<p class="cert-detail">' + s.total + " دروس · " + s.totalQ + " سؤال · نتيجة " + s.score + " من " + s.totalQ + "</p>";
    var cex = examOf(p.id);
    if (cex && cex.passed) html2 += '<p class="cert-detail cert-exam">الامتحان النهائي: ' + cex.best + " من " + cex.total + "</p>";
    html2 += "</div>";
    html2 += "</div>";
    html2 += '<div class="cert-actions">';
    html2 += '<button class="btn" id="print-btn" type="button">اطبع أو احفظ PDF</button>';
    html2 += '<a class="btn ghost" href="#/p/' + esc(p.id) + '">رجوع للمسار</a>';
    html2 += "</div>";
    html2 += "</section>";

    renderInto(html2);

    bindNameField();

    var printBtn = document.getElementById("print-btn");
    if (printBtn) {
      printBtn.addEventListener("click", function () {
        var node = document.querySelector(".cert-inner");
        if (!node) { window.print(); return; }
        printBtn.textContent = "بجهّز الـPDF…";
        loadPdfLibs().then(function (hasLibs) {
          if (!hasLibs) { printBtn.textContent = "اطبع أو احفظ PDF"; window.print(); return; }
          return window.html2canvas(node, { scale: 3, backgroundColor: "#ffffff", useCORS: true }).then(function (canvas) {
            var img = canvas.toDataURL("image/jpeg", 0.95);
            var doc = new window.jspdf.jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
            doc.addImage(img, "JPEG", 0, 0, 210, 297);
            savePdf(doc, "academy-certificate-" + p.id + ".pdf", printBtn);
            if (!(window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Filesystem)) {
              printBtn.textContent = "اطبع أو احفظ PDF";
            }
          }).catch(function () {
            printBtn.textContent = "اطبع أو احفظ PDF";
            window.print();
          });
        });
      });
    }
  }

  /* ======================== الامتحان النهائي ======================== */
  var EXAM_SIZE = 10;
  var EXAM_PASS = 70;
  var examRun = null;      /* محاولة جارية في الذاكرة — مفيش حفظ لحد ما الحقل يتوافق عليه */

  function examBank(p) { return (p && p.exam && p.exam.length) ? p.exam : []; }
  function examBankSize(p) { var b = examBank(p); return b.length || (p && p.examCount) || 0; }
  function examSizeOf(p) { return (p && p.examSize) || EXAM_SIZE; }

  function examOpen(p) {
    if (!p.examDate) return true;
    var today = new Date().toISOString().slice(0, 10);
    return today >= String(p.examDate).slice(0, 10);
  }

  function examDateLabel(p) {
    if (!p.examDate) return "";
    var d = String(p.examDate).slice(0, 10).split("-");
    return d[2] + "/" + d[1] + "/" + d[0];
  }

  function shuffled(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function startExam(p) {
    var bank = shuffled(examBank(p));
    var picked = bank.slice(0, Math.min(examSizeOf(p), bank.length));
    examRun = {
      pathId: p.id,
      items: picked.map(function (q) {
        var idx = q.options.map(function (_, i) { return i; });
        return { q: q, order: shuffled(idx) };
      })
    };
  }

  function viewExam(p) {
    var bank = examBank(p);
    if (!bank.length) { renderInto('<p class="empty">الامتحان النهائي للمسار ده لسه بيتجهز.</p>'); return; }
    if (!examOpen(p)) {
      renderInto('<p class="empty">الامتحان بيفتح يوم ' + examDateLabel(p) + " — تعالَ بعد كده.</p>");
      return;
    }
    if (!examRun || examRun.pathId !== p.id) startExam(p);
    var items = examRun.items;

    var html = '<section class="exam-head"' + pathStyle(p) + ">";
    html += '<a class="crumb" href="#/p/' + esc(p.id) + '">← ' + esc(p.title) + "</a>";
    html += "<h1>الامتحان النهائي</h1>";
    html += '<p class="exam-note">' + items.length + " أسئلة من بنك " + bank.length + " سؤال، الاختيارات مخلوطة. النجاح من " + EXAM_PASS + "٪.</p>";
    html += "</section>";

    html += '<form id="exam-form" class="exam-form">';
    items.forEach(function (it, qi) {
      html += '<div class="q exam-q" data-q="' + qi + '">';
      html += '<p class="q-text">' + (qi + 1) + ". " + esc(it.q.q) + "</p>";
      html += '<div class="opts">';
      it.order.forEach(function (oi) {
        html += '<label class="opt"><input type="radio" name="e' + qi + '" value="' + oi + '"><span>' + esc(it.q.options[oi]) + "</span></label>";
      });
      html += "</div></div>";
    });
    html += '<div class="exam-actions"><button class="btn" id="exam-submit" type="button">سلّم الامتحان</button>';
    html += '<a class="btn ghost" href="#/p/' + esc(p.id) + '">رجوع للمسار</a></div>';
    html += "</form>";
    html += '<div id="exam-result" class="exam-result" aria-live="polite"></div>';
    renderInto(html);

    var btn = document.getElementById("exam-submit");
    if (btn) {
      btn.addEventListener("click", function () {
        var score = 0;
        var wrong = [];
        items.forEach(function (it, qi) {
          var picked = app.querySelector('input[name="e' + qi + '"]:checked');
          var box = app.querySelector('.q[data-q="' + qi + '"]');
          var opts = box.querySelectorAll(".opt");
          opts.forEach(function (o) { o.classList.remove("correct", "wrong"); });
          var right = it.q.correct;
          if (picked && Number(picked.value) === right) score++;
          else wrong.push(qi + 1);
          it.order.forEach(function (oi, pos) {
            if (oi === right) opts[pos].classList.add("correct");
          });
          if (picked && Number(picked.value) !== right) {
            it.order.forEach(function (oi, pos) {
              if (oi === Number(picked.value)) opts[pos].classList.add("wrong");
            });
          }
        });
        var total = items.length;
        var pct = Math.round((score / total) * 100);
        var passed = pct >= EXAM_PASS;
        saveExamResult(p.id, score, total);
        var box2 = document.getElementById("exam-result");
        box2.className = "exam-result " + (passed ? "pass" : "fail");
        box2.innerHTML = "<strong>نتيجتك: " + score + " من " + total + " (" + pct + "٪) — " +
          (passed ? "ناجح ✓" : "محتاج " + EXAM_PASS + "٪ على الأقل") + "</strong>" +
          (wrong.length ? '<p class="exam-wrong">راجع أسئلة: ' + wrong.join(" · ") + "</p>" : "") +
          '<p class="exam-hint">أفضل نتيجة بتتحفظ في تقدّمك (وعمرها ما تنقص) وبتدخل في التصدير والاستيراد.</p>' +
          '<button class="btn" id="exam-again" type="button">محاولة تانية</button>';
        var again = document.getElementById("exam-again");
        if (again) again.addEventListener("click", function () { startExam(p); viewExam(p); window.scrollTo(0, 0); });
        if (box2.scrollIntoView) { try { box2.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) {} }
      });
    }
  }

  /* ======================== البحث في الـ١٠٠ درس ======================== */
  var SEARCH_INDEX = null;

  function arNormChar(ch) {
    if (ch >= "\u0610" && ch <= "\u061A") return "";
    if (ch >= "\u064B" && ch <= "\u065F") return "";
    if (ch === "\u0640" || ch === "\u0670") return "";
    var map = { "\u0623": "\u0627", "\u0625": "\u0627", "\u0622": "\u0627", "\u0671": "\u0627",
                "\u0629": "\u0647", "\u0649": "\u064A", "\u0624": "\u0648", "\u0626": "\u064A",
                "\u06A9": "\u0643", "\u06CC": "\u064A" };
    if (map[ch]) return map[ch];
    return ch.toLowerCase();
  }

  function arNorm(text) {
    var out = "", map = [];
    for (var i = 0; i < text.length; i++) {
      var c = arNormChar(text[i]);
      for (var k = 0; k < c.length; k++) { out += c[k]; map.push(i); }
    }
    return { t: out, map: map };
  }

  function buildSearchIndex() {
    if (SEARCH_INDEX) return SEARCH_INDEX;
    var rows = [];
    DATA.paths.forEach(function (p) {
      p.lessons.forEach(function (l) {
        var parts = [l.title, l.exercise || "", l.solution || "", l.code ? l.code.text : ""];
        (l.body || []).forEach(function (b) { parts.push(b); });
        (l.quiz || []).forEach(function (q) { parts.push(q.q, (q.options || []).join(" ")); });
        var raw = parts.join("\n");
        rows.push({ path: p, lesson: l, raw: raw, norm: arNorm(raw), title: arNorm(l.title) });
      });
    });
    SEARCH_INDEX = rows;
    return rows;
  }

  function searchLessons(q) {
    var rows = buildSearchIndex();
    var nq = arNorm(String(q)).t.trim();
    if (!nq) return [];
    var words = nq.split(/\s+/).filter(Boolean);
    var out = [];
    rows.forEach(function (r) {
      var pos = -1;
      for (var i = 0; i < words.length; i++) {
        var at = r.norm.t.indexOf(words[i]);
        if (at === -1) return;
        if (pos === -1) pos = at;
      }
      var origAt = r.norm.map[pos] || 0;
      var start = Math.max(0, origAt - 45);
      var snip = r.raw.slice(start, start + 140).replace(/\s+/g, " ").trim();
      out.push({ path: r.path, lesson: r.lesson, snip: snip, titleHit: r.title.t.indexOf(words[0]) !== -1 });
    });
    out.sort(function (a, b) { return (b.titleHit ? 1 : 0) - (a.titleHit ? 1 : 0); });
    return out;
  }

  function hl(text, query) {
    var safe = esc(String(text));
    var words = arNorm(String(query)).t.split(/\s+/).filter(function (w) { return w.length > 1; });
    words.forEach(function (w) {
      var src = arNorm(safe).t;
      var at = src.indexOf(w);
      if (at === -1) return;
      var map = arNorm(safe).map;
      var from = map[at];
      var to = map[at + w.length - 1] + 1;
      safe = safe.slice(0, from) + "<mark>" + safe.slice(from, to) + "</mark>" + safe.slice(to);
    });
    return safe;
  }

  function viewSearch(q) {
    var query = String(q || "").trim();
    var hits = query ? searchLessons(query) : [];
    var html = '<section class="sr-head">';
    html += "<h1>بحث في الـ" + countLessons() + " درس</h1>";
    html += '<p class="sr-count">' + (query ? hits.length + " نتيجة لـ «" + esc(query) + "»" : "اكتب حرفين على الأقل — البحث بيتجاهل الهمزات والتاء المربوطة") + "</p>";
    html += "</section>";
    if (query && !hits.length) {
      html += '<p class="empty">مفيش درس فيه الكلمة دي. جرّب كلمة أقصر أو مرادف تاني.</p>';
      renderInto(html);
      return;
    }
    if (hits.length) {
      html += '<ul class="sr-list">';
      hits.forEach(function (h) {
        html += '<li><a class="sr-item" href="#/l/' + esc(h.lesson.id) + '"' + pathStyle(h.path) + ">";
        html += '<span class="sr-path">' + logoImg(h.path, "sr-logo", 16) + esc(h.path.title) + "</span>";
        html += '<span class="sr-title">' + hl(h.lesson.title, query) + "</span>";
        html += '<span class="sr-snip">' + hl(h.snip, query) + "</span>";
        html += "</a></li>";
      });
      html += "</ul>";
    }
    renderInto(html);
  }

  function countLessons() {
    var n = 0;
    DATA.paths.forEach(function (p) { n += p.lessons.length; });
    return n;
  }

  function viewSearchLoading(q) {
    var html = '<section class="sr-head">';
    html += "<h1>بحث في الـ" + countLessons() + " درس</h1>";
    html += '<p class="sr-count">بيدوّر في «' + esc(q) + '»…</p>';
    html += "</section>";
    renderInto(html);
  }

  /* الامتحان محتاج بنك الأسئلة (exams.json) — بيتحمّل أول ما حد يفتح الامتحان */
  var EXAMS_TRYING = false;
  function loadExams(p, cb) {
    if (EXAMS.loaded || EXAMS_TRYING) { if (cb) cb(); return; }
    EXAMS_TRYING = true;
    getJSON("exams.json").then(function (cfg) {
      if (cfg) applyExams(cfg);
      EXAMS_TRYING = false;
      if (EXAMS.loaded) { if (cb) cb(); return; }
      loadPath(p.id, function () { if (cb) cb(); });
    });
  }

  /* ======================== النقاط والشارات (V2 محور ٦) ======================== */
  var BADGES = [
    { id: "first-lesson", name: "أول خطوة", desc: "خلّصت أول درس", test: function (d) { return d.done >= 1; } },
    { id: "ten-lessons", name: "عشرة دروس", desc: "١٠ دروس مخلصة", test: function (d) { return d.done >= 10; } },
    { id: "quarter", name: "ربع الطريق", desc: "٢٥ درس مخلص", test: function (d) { return d.done >= 25; } },
    { id: "half", name: "نص الطريق", desc: "٥٠ درس مخلص", test: function (d) { return d.done >= 50; } },
    { id: "all-lessons", name: "المية كاملة", desc: "١٠٠ درس مخلص", test: function (d) { return d.done >= 100; } },
    { id: "first-quiz", name: "أول اختبار", desc: "حلّيت أول اختبار", test: function (d) { return d.solved >= 1; } },
    { id: "perfect-quiz", name: "علامة كاملة", desc: "درجة كاملة في اختبار", test: function (d) { return d.perfect >= 1; } },
    { id: "first-exam", name: "عدّيت الامتحان", desc: "نجحت في امتحان مسار", test: function (d) { return d.examsPassed >= 1; } },
    { id: "all-exams", name: "كل الامتحانات", desc: "نجحت في امتحانات المسارات العشرة", test: function (d) { return d.examsPassed >= 10; } },
    { id: "first-cert", name: "أول شهادة", desc: "شهادة إتمام مسار", test: function (d) { return d.certs >= 1; } },
    { id: "three-certs", name: "تلات شهادات", desc: "٣ شهادات إتمام", test: function (d) { return d.certs >= 3; } },
    { id: "ten-certs", name: "عشر شهادات", desc: "١٠ شهادات إتمام", test: function (d) { return d.certs >= 10; } },
    { id: "first-challenge", name: "أول تحدي", desc: "حلّيت تحدي برمجي", test: function (d) { return d.challenges >= 1; } },
    { id: "five-challenges", name: "خمسة تحديات", desc: "٥ تحديات محلولة", test: function (d) { return d.challenges >= 5; } },
    { id: "all-challenges", name: "كل التحديات", desc: "١٢ تحدي محلول", test: function (d) { return d.challenges >= 12; } },
    { id: "streak-3", name: "٣ أيام ورا بعض", desc: "٣ أيام متابعة", test: function (d) { return d.streakDays >= 3; } },
    { id: "streak-7", name: "أسبوع كامل", desc: "٧ أيام متابعة", test: function (d) { return d.streakDays >= 7; } },
    { id: "streak-30", name: "شهر متابعة", desc: "٣٠ يوم متابعة", test: function (d) { return d.streakDays >= 30; } }
  ];

  var LEVELS = ["مبتدئ", "متعلّم", "متدرّب", "متقدّم", "محترف", "خبير", "أسطورة"];
  function levelInfo(xp) {
    var idx = Math.floor(xp / 200);          /* كل ٢٠٠ نقطة مستوى */
    if (idx > LEVELS.length - 1) idx = LEVELS.length - 1;
    var next = (idx + 1) * 200;
    return { n: idx + 1, name: LEVELS[idx], next: next, toNext: Math.max(0, next - xp), pct: Math.min(100, Math.round(((xp - idx * 200) / 200) * 100)) };
  }

  function isChallengeDone(id) { return !!(state.challenges && state.challenges[id] && state.challenges[id].done); }
  function challengeCount() { return Object.keys(state.challenges || {}).length; }
  function setChallengeDone(id) {
    if (!state.challenges) state.challenges = {};
    if (state.challenges[id] && state.challenges[id].done) return;
    state.challenges[id] = { done: true, at: new Date().toISOString() };
    save();
    touchProgress();
  }

  function pointsData() {
    var d = dashStats();
    var perfect = 0, score = 0, totalQ = 0;
    DATA.paths.forEach(function (p) {
      p.lessons.forEach(function (l) {
        var q = quizOf(l.id);
        if (q && q.total && q.score === q.total) perfect++;
        if (q) { score += q.score; totalQ += q.total; }
      });
    });
    var ch = challengeCount();
    var xp = d.done * 10 + d.solved * 5 + score * 2 + d.examsPassed * 50 + ch * 15 + d.certs * 100;
    return {
      done: d.done, solved: d.solved, perfect: perfect, examsPassed: d.examsPassed, certs: d.certs,
      challenges: ch, streakDays: (state.streak && state.streak.days) || 0, xp: xp
    };
  }

  /* بينادي عليها أي نشاط: تحديث النقاط + الشارات + الستريك */
  function touchProgress() {
    var d = pointsData();
    var changed = false;
    if (d.xp > (state.xp || 0)) { state.xp = d.xp; changed = true; }
    if (!state.badges) { state.badges = {}; changed = true; }
    BADGES.forEach(function (b) {
      if (!state.badges[b.id] && b.test(d)) { state.badges[b.id] = { at: new Date().toISOString() }; changed = true; }
    });
    var today = new Date().toISOString().slice(0, 10);
    if (!state.streak) { state.streak = { days: 0, last: "" }; changed = true; }
    if (state.streak.last !== today) {
      var y = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      state.streak.days = state.streak.last === y ? (state.streak.days || 0) + 1 : 1;
      state.streak.last = today;
      changed = true;
    }
    if (changed) save();
  }

  function badgesEarned() {
    var out = [];
    BADGES.forEach(function (b) { if (state.badges && state.badges[b.id]) out.push(b); });
    return out;
  }

  function pointsHtml() {
    var d = pointsData();
    var li = levelInfo(state.xp || d.xp);
    var earned = badgesEarned();
    var html = '<section class="pts" aria-labelledby="pts-h">';
    html += '<div class="pts-strip">';
    html += '<span class="pts-xp"><b>' + (state.xp || d.xp) + "</b><span>نقطة</span></span>";
    html += '<span class="pts-lvl"><b id="pts-h">المستوى ' + li.n + " · " + li.name + "</b><span>" + (li.toNext ? "فاضل " + li.toNext + " نقطة للمستوى اللي بعده" : "أعلى مستوى") + "</span></span>";
    html += '<span class="pts-meta"><span>🔥 متابعة: ' + d.streakDays + " يوم</span><span>🏅 شارات: " + earned.length + " من " + BADGES.length + "</span></span>";
    html += "</div>";
    html += '<div class="bar"><i style="width:' + li.pct + '%"></i></div>';
    html += '<details class="pts-more"><summary>الشارات (' + earned.length + " من " + BADGES.length + ")</summary>";
    html += '<div class="badges">';
    BADGES.forEach(function (b) {
      var got = !!(state.badges && state.badges[b.id]);
      html += '<span class="badge-item' + (got ? " on" : "") + '" title="' + esc(b.desc) + '">' + (got ? "✓ " : "○ ") + esc(b.name) + "</span>";
    });
    html += "</div></details></section>";
    return html;
  }

  /* ======================== التحديات ======================== */
  /* ---------- الامتحانات: قايمة الامتحانات نفسها ---------- */
  function viewExams() {
    var rows = DATA.paths.filter(function (p) { return examBankSize(p) > 0; });
    var html = '<section class="sr-head">';
    html += "<h1>الاختبارات والتقييمات</h1>";
    html += '<p class="sr-count">' + (rows.length
      ? rows.length + " مسار فيه امتحان نهائي — اختار المسار وابدأ."
      : "لسه مفيش امتحانات جاهزة.") + "</p>";
    html += "</section>";
    if (!rows.length) {
      renderInto(html + '<p class="empty">بنك الأسئلة لسه بيتجهز — الامتحانات هتظهر هنا أول ما تجهز.</p>');
      return;
    }
    html += '<ul class="ch-list">';
    rows.forEach(function (p) {
      var r = examOf(p.id);
      var mark = r ? (r.passed ? "ناجح" : (r.best || 0) + "٪") : "›";
      html += '<li><a class="ch-item" href="#/e/' + esc(p.id) + '">';
      html += '<span class="ch-lvl">' + esc(LEVEL_LABEL[levelOf(p)] || "") + "</span>";
      html += '<span class="ch-title">' + esc(p.title) + "</span>";
      html += '<span class="ch-mark">' + esc(mark) + "</span>";
      html += "</a></li>";
    });
    html += "</ul>";
    renderInto(html);
  }

  /* ---------- المكتبة: مصادر حقيقية، ولو مفيش بنقول ---------- */
  function viewLibrary() {
    var lib = (UI.library && UI.library.items) || [];
    var html = '<section class="sr-head">';
    html += "<h1>" + esc((UI.library && UI.library.title) || "المكتبة") + "</h1>";
    html += '<p class="sr-count">' + (lib.length ? lib.length + " مصدر" : "مصادر مفيدة للتعلم") + "</p>";
    html += "</section>";
    if (!lib.length) {
      renderInto(html + '<p class="empty">' + esc((UI.library && UI.library.empty) || "لسه مفيش مصادر في المكتبة.") + "</p>");
      return;
    }
    html += '<ul class="ch-list">';
    lib.forEach(function (it) {
      var url = String((it && it.url) || "");
      html += '<li><a class="ch-item" href="' + esc(url || "#/lib") + '"' + (url ? ' target="_blank" rel="noopener"' : "") + '>';
      html += '<span class="ch-title">' + esc((it && it.title) || "") + "</span>";
      html += '<span class="ch-mark">›</span>';
      html += "</a></li>";
    });
    html += "</ul>";
    renderInto(html);
  }

  /* ---------- الامتحانات: قايمة الامتحانات نفسها ---------- */
  function viewExams() {
    var rows = DATA.paths.filter(function (p) { return examBankSize(p) > 0; });
    var html = '<section class="sr-head">';
    html += "<h1>الاختبارات والتقييمات</h1>";
    html += '<p class="sr-count">' + (rows.length
      ? rows.length + " مسار فيه امتحان نهائي — اختار المسار وابدأ."
      : "لسه مفيش امتحانات جاهزة.") + "</p>";
    html += "</section>";
    if (!rows.length) {
      renderInto(html + '<p class="empty">بنك الأسئلة لسه بيتجهز — الامتحانات هتظهر هنا أول ما تجهز.</p>');
      return;
    }
    html += '<ul class="ch-list">';
    rows.forEach(function (p) {
      var r = examOf(p.id);
      var mark = r ? (r.passed ? "ناجح" : (r.best || 0) + "٪") : "›";
      html += '<li><a class="ch-item" href="#/e/' + esc(p.id) + '">';
      html += '<span class="ch-lvl">' + esc(LEVEL_LABEL[levelOf(p)] || "") + "</span>";
      html += '<span class="ch-title">' + esc(p.title) + "</span>";
      html += '<span class="ch-mark">' + esc(mark) + "</span>";
      html += "</a></li>";
    });
    html += "</ul>";
    renderInto(html);
  }

  /* ---------- المكتبة: مصادر حقيقية، ولو مفيش بنقول ---------- */
  function viewLibrary() {
    var lib = (UI.library && UI.library.items) || [];
    var html = '<section class="sr-head">';
    html += "<h1>" + esc((UI.library && UI.library.title) || "المكتبة") + "</h1>";
    html += '<p class="sr-count">' + (lib.length ? lib.length + " مصدر" : "مصادر مفيدة للتعلم") + "</p>";
    html += "</section>";
    if (!lib.length) {
      renderInto(html + '<p class="empty">' + esc((UI.library && UI.library.empty) || "لسه مفيش مصادر في المكتبة.") + "</p>");
      return;
    }
    html += '<ul class="ch-list">';
    lib.forEach(function (it) {
      var url = String((it && it.url) || "");
      html += '<li><a class="ch-item" href="' + esc(url || "#/lib") + '"' + (url ? ' target="_blank" rel="noopener"' : "") + '>';
      html += '<span class="ch-title">' + esc((it && it.title) || "") + "</span>";
      html += '<span class="ch-mark">›</span>';
      html += "</a></li>";
    });
    html += "</ul>";
    renderInto(html);
  }

  function viewChallenges() {
    var solved = CHALLENGES.filter(function (c) { return isChallengeDone(c.id); }).length;
    var html = '<section class="sr-head">';
    html += "<h1>تحديات برمجية</h1>";
    html += '<p class="sr-count">' + CHALLENGES.length + " تحدي قصير — بيتشغّل على جهازك جوه sandbox. محلول: " + solved + " من " + CHALLENGES.length + "</p>";
    html += "</section>";
    html += '<ul class="ch-list">';
    CHALLENGES.forEach(function (c) {
      var done = isChallengeDone(c.id);
      html += '<li><a class="ch-item' + (done ? " ch-done" : "") + '" href="#/ch/' + esc(c.id) + '">';
      html += '<span class="ch-lvl">' + (LEVEL_LABEL[c.level] || "") + "</span>";
      html += '<span class="ch-title">' + esc(c.title) + "</span>";
      html += '<span class="ch-mark">' + (done ? "✓" : "›") + "</span>";
      html += "</a></li>";
    });
    html += "</ul>";
    renderInto(html);
  }

  function viewChallenge(id) {
    var c = null;
    for (var i = 0; i < CHALLENGES.length; i++) if (CHALLENGES[i].id === id) c = CHALLENGES[i];
    if (!c) { renderInto('<p class="empty">التحدي ده مش موجود.</p>'); return; }
    var html = '<article class="lesson ch-page">';
    html += '<a class="crumb" href="#/ch">← كل التحديات</a>';
    html += "<h1>" + '<span class="lvl">' + (LEVEL_LABEL[c.level] || "") + "</span>" + esc(c.title) + "</h1>";
    html += '<div class="block"><h2>📝 المطلوب</h2><p>' + esc(c.prompt) + "</p></div>";
    html += '<div class="sandbox"><p class="sb-label">اكتب حلك وشغّله — بيتشغّل على جهازك بمهلة ' + (SB_TIMEOUT / 1000) + " ثانية، بدون سيرفر.</p>";
    html += '<textarea id="ch-code" class="sb-code" dir="ltr" spellcheck="false" rows="8">' + esc(c.starter || "") + "</textarea>";
    html += '<div class="sb-actions"><button class="btn" id="ch-run" type="button">تحقّق من الحل</button>';
    html += '<button class="btn ghost" id="ch-hint" type="button">تلميح</button></div>';
    html += '<div class="sb-out" id="ch-out" aria-live="polite"></div>';
    html += '<p class="ch-hint" id="ch-hint-txt" hidden>' + esc(c.hint || "") + "</p>";
    html += "</div></article>";
    renderInto(html);

    var runBtn = document.getElementById("ch-run");
    var hintBtn = document.getElementById("ch-hint");
    var chCode = document.getElementById("ch-code");
    if (chCode && CH_DRAFT[c.id]) chCode.value = CH_DRAFT[c.id];
    function chSet(cls, msg) {
      CH_MSG[c.id] = { cls: cls, msg: msg };
      var o = document.getElementById("ch-out");
      if (o) { o.className = cls; o.textContent = msg; }
    }
    if (CH_MSG[c.id]) chSet(CH_MSG[c.id].cls, CH_MSG[c.id].msg);
    if (chCode) chCode.addEventListener("input", function () { CH_DRAFT[c.id] = chCode.value; });
    if (hintBtn) hintBtn.addEventListener("click", function () {
      var h = document.getElementById("ch-hint-txt");
      if (h) h.hidden = !h.hidden;
    });
    if (runBtn) runBtn.addEventListener("click", function () {
      var code = document.getElementById("ch-code").value;
      CH_DRAFT[c.id] = code;
      runBtn.disabled = true;
      runSandbox(code, c.assert).then(function (r) {
        var b = document.getElementById("ch-run");
        if (b) b.disabled = false;
        if (r.timeout) { chSet("sb-out bad", "الكود واخد وقت أطول من " + (SB_TIMEOUT / 1000) + " ثانية — غالبًا فيه حلقة مش بتقف."); return; }
        if (r.blocked) { chSet("sb-out bad", "المتصفح مش مسموح له يشغّل الكود هنا."); return; }
        if (!r.ok) { chSet("sb-out bad", "خطأ: " + (r.error || "الكود مش شغال")); return; }
        if (r.assert === false) { chSet("sb-out bad", "الحل مش مظبوط لسه — جرّب تاني أو افتح التلميح."); return; }
        setChallengeDone(c.id);
        chSet("sb-out ok", "صح ✓ التحدي اتحل.");
      });
    });
  }

  /* ======================== الراوتر ======================== */
  /* ======================== الحساب والأدوار ========================
     التطبيق بقى بحساب حقيقي: الطالب بيدخل بإيميله وكلمة سر، وتقدّمه
     بيتحفظ على السيرفر باسم حسابه. الأدوار تلاتة (طالب · مدرس · صاحب
     المنصة) والسيرفر هو اللي بيقول دور كل واحد — الواجهة بتعرض اللي
     السيرفر قاله وبس، ومفيش شاشة بتظهر لحد مش من حقه. */

  var ROLE_LABEL = { student: "طالب", teacher: "مدرس", owner: "صاحب المنصة" };
  var AUTH_MODE = "in";
  var AUTH_BUSY = false;
  var AUTH_ERR = "";
  var ACCOUNT = { loading: false, tried: false, data: null, err: "", msg: "" };
  var PEOPLE = { loading: false, tried: false, rows: null, err: "", totals: null, busy: "" };
  var SAVE_TIMER = null;
  var SAVING = false;
  var LAST_SENT = "";

  function cloud() { return window.AcademyCloud || null; }
  function session() {
    var C = cloud();
    if (!C || typeof C.session !== "function") return null;
    try { return C.session(); } catch (e) { return null; }
  }
  function roleOf() { var s = session(); return (s && s.role) || "student"; }
  function roleLabel(r) { return ROLE_LABEL[r] || "طالب"; }
  function signedIn() { return !!session(); }

  /* أرقام التقدّم اللي بتترفع مع الحفظ — عشان المدرس يشوف نسبة الإتمام */
  function serverStats() {
    var o = overall();
    var pathsDone = 0;
    DATA.paths.forEach(function (p) {
      var s = stats(p);
      if (s.total && s.done === s.total) pathsDone++;
    });
    var qScore = 0, qTotal = 0;
    DATA.paths.forEach(function (p) {
      var s = stats(p);
      qScore += s.score; qTotal += s.totalQ;
    });
    return {
      lessonsDone: o.done,
      pathsDone: pathsDone,
      certs: o.certs,
      examsDone: Object.keys(state.exam || {}).length,
      score: qTotal ? Math.round((qScore / qTotal) * 100) : 0,
      xp: Number(state.xp) || 0
    };
  }

  /* رفع التقدّم للسيرفر — بعد أي حفظ، بهدوء، ومن غير ما يعطّل الواجهة */
  function queueServerSave() {
    if (!signedIn()) return;
    clearTimeout(SAVE_TIMER);
    SAVE_TIMER = setTimeout(flushServerSave, 2500);
  }

  function flushServerSave() {
    var C = cloud();
    if (!C || !signedIn() || SAVING) return;
    var text = "";
    try { text = JSON.stringify(state); } catch (e) { return; }
    if (!text || text === LAST_SENT) return;
    SAVING = true;
    C.saveProgress(text, serverStats()).then(function () {
      SAVING = false; LAST_SENT = text;
      syncNote("التقدّم اتحفظ على السيرفر ✓");
    }, function () {
      SAVING = false;
      syncNote("التقدّم محفوظ على جهازك — هيترفع للسيرفر أول ما النت يرجع.");
    });
  }

  function afterAuth() {
    var C = cloud();
    var local = localState();
    var localEmpty = !local || !local.lessons || !Object.keys(local.lessons).length;
    if (!C) { render(); return; }
    /* أول دخول على جهاز جديد: بنجيب تقدّمه من السيرفر لو الجهاز فاضي */
    if (!localEmpty) { LAST_SENT = ""; flushServerSave(); render(); return; }
    C.pullProgress().then(function (res) {
      if (res && res.state) {
        try {
          var incoming = JSON.parse(res.state);
          state = emptyState();
          mergeProgress({ data: incoming });
          save();
          syncNote("رجّعنا تقدّمك من السيرفر ✓");
        } catch (e) {}
      }
      render();
    }, function () { render(); });
  }

  /* رسالة خطأ مفهومة: أخطاء الشبكة بتطلع من المتصفح بالإنجليزي، فبنترجمها */
  function errText(e) {
    var m = (e && e.message) ? String(e.message) : "";
    if (!m || /fetch|network|load failed|timeout|aborted/i.test(m)) {
      return "مش قادرين نوصل بالسيرفر دلوقتي — تقدّمك محفوظ على جهازك، وهيترفع أول ما يرجع.";
    }
    return m;
  }

  function paintAcct() {
    var btn = document.getElementById("acct-btn");
    if (!btn) return;
    var s = session();
    btn.textContent = s ? (s.name || "حسابي") : "دخول";
    btn.setAttribute("data-on", s ? "1" : "");
  }

  /* الشريط السفلي: بيتبني من UI.tabs (قابل للتغيير من لوحة التحكم) */
  function paintTabs() {
    var bar = document.getElementById("tabbar");
    if (!bar) return;
    var hash = (location.hash || "").replace(/^#\/?/, "");
    var head = hash.split("/")[0] || "";
    var html = "";
    (UI.tabs || []).forEach(function (t) {
      var on = (t.id === "home" && head === "") ||
               (t.id === "sections" && (head === "sections" || head === "p" || head === "l")) ||
               (t.id === "fav" && head === "fav") ||
               (t.id === "me" && (head === "me" || head === "profile" || head === "settings" || head === "notifications" || head === "help" || head === "about" || head === "teacher" || head === "owner"));
      html += '<a href="' + esc(t.href) + '" data-tab="' + esc(t.id) + '"' + (on ? ' class="on"' : "") + '><span class="ti">' + iconOf(t.icon) + "</span>" + esc(t.label || "") + "</a>";
    });
    bar.innerHTML = html;
  }

  /* ---------- شاشة الدخول ---------- */
  function viewLogin() {
    if (signedIn()) { location.hash = "#/"; return; }
    var up = AUTH_MODE === "up";
    var html = '<section class="auth">';
    html += '<div class="auth-card">';
    html += '<img class="auth-logo" src="logo.png" alt="" width="56" height="56" onerror="this.style.display=\'none\'">';
    html += "<h1>أكاديمية مستر يوسف</h1>";
    html += '<p class="auth-sub">سجّل دخولك عشان تقدّمك وشهاداتك يتحفظوا على حسابك — وتفتحهم من أي جهاز.</p>';
    html += '<div class="auth-tabs" role="tablist">';
    html += '<button type="button" class="auth-tab' + (up ? "" : " on") + '" data-mode="in">دخول</button>';
    html += '<button type="button" class="auth-tab' + (up ? " on" : "") + '" data-mode="up">حساب جديد</button>';
    html += "</div>";
    if (up) html += '<label class="field"><span>اسمك</span><input id="auth-name" type="text" autocomplete="name" maxlength="60" placeholder="الاسم اللي هيظهر في الشهادة"></label>';
    html += '<label class="field"><span>الإيميل</span><input id="auth-email" type="email" inputmode="email" autocomplete="email" dir="ltr" placeholder="example@mail.com"></label>';
    html += '<label class="field"><span>كلمة السر</span><input id="auth-pass" type="password" dir="ltr" autocomplete="' + (up ? "new-password" : "current-password") + '" placeholder="٦ حروف على الأقل"></label>';
    if (AUTH_ERR) html += '<p class="auth-err">' + esc(AUTH_ERR) + "</p>";
    html += '<button type="button" class="btn btn-primary auth-go" id="auth-go"' + (AUTH_BUSY ? " disabled" : "") + ">" + (AUTH_BUSY ? "لحظة…" : (up ? "اعمل حساب وابدأ" : "دخول")) + "</button>";
    html += '<p class="auth-note">تقدّمك بيتحفظ على جهازك دايماً، وبيتزامن مع حسابك أول ما تدخل. <a href="privacy.html">سياسة الخصوصية</a></p>';
    html += "</div></section>";
    renderInto(html);
    bindAuth();
  }

  function bindAuth() {
    var tabs = document.querySelectorAll(".auth-tab");
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener("click", function () {
        AUTH_MODE = this.getAttribute("data-mode") === "up" ? "up" : "in";
        AUTH_ERR = "";
        viewLogin();
      });
    }
    var go = document.getElementById("auth-go");
    var pass = document.getElementById("auth-pass");
    if (pass) pass.addEventListener("keydown", function (e) { if (e.key === "Enter") submitAuth(); });
    if (go) go.addEventListener("click", submitAuth);
  }

  function submitAuth() {
    if (AUTH_BUSY) return;
    var C = cloud();
    var emailEl = document.getElementById("auth-email");
    var passEl = document.getElementById("auth-pass");
    var nameEl = document.getElementById("auth-name");
    var email = emailEl ? String(emailEl.value || "").trim() : "";
    var pass = passEl ? String(passEl.value || "") : "";
    var name = nameEl ? String(nameEl.value || "").trim() : "";
    AUTH_ERR = "";
    if (!C) { AUTH_ERR = "طبقة الحساب مش متحمّلة — حدّث الصفحة."; viewLogin(); return; }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { AUTH_ERR = "اكتب إيميل مظبوط."; viewLogin(); return; }
    if (pass.length < 6) { AUTH_ERR = "كلمة السر لازم ٦ حروف أو أكتر."; viewLogin(); return; }
    AUTH_BUSY = true;
    viewLogin();
    var work = AUTH_MODE === "up" ? C.signUp(email, pass, name) : C.signIn(email, pass);
    work.then(function () {
      AUTH_BUSY = false; AUTH_ERR = "";
      ACCOUNT.data = null; ACCOUNT.tried = false; ACCOUNT.err = "";
      PEOPLE.rows = null; PEOPLE.tried = false;
      afterAuth();
    }, function (e) {
      AUTH_BUSY = false;
      AUTH_ERR = errText(e);
      viewLogin();
    });
  }

  /* ---------- حسابي (الطالب) ---------- */
  function summaryOf(rows) {
    var n = rows.length, sum = 0, certs = 0, active = 0;
    rows.forEach(function (r) {
      var st = r.stats || {};
      sum += Math.min(100, Math.round((Number(st.lessonsDone) || 0)));
      certs += Number(st.certs) || 0;
      if (r.lastSeenAt && r.lastSeenAt > "2026-12-28") active++;
    });
    return { count: n, avg: n ? Math.round(sum / n) : 0, certs: certs, active: active };
  }

  function viewAccount() {
    var s = session();
    if (!s) { location.hash = "#/login"; return; }
    var C = cloud();
    if (!ACCOUNT.data && !ACCOUNT.loading && !ACCOUNT.tried && C) {
      ACCOUNT.loading = true;
      ACCOUNT.tried = true;
      C.me().then(function (d) {
        ACCOUNT.loading = false; ACCOUNT.data = d; ACCOUNT.err = "";
        if ((location.hash || "").indexOf("#/me") === 0) render();
      }, function (e) {
        ACCOUNT.loading = false;
        ACCOUNT.err = errText(e);
        if ((location.hash || "").indexOf("#/me") === 0) render();
      });
    }
    var u = (ACCOUNT.data && ACCOUNT.data.user) || s || {};
    if (s && s.name) u = { name: s.name, email: u.email || s.email, role: u.role || s.role, code: u.code || s.code, avatarUrl: u.avatarUrl || (ACCOUNT.data && ACCOUNT.data.user && ACCOUNT.data.user.avatarUrl) || "" };
    var o = overall();
    var role = u.role || roleOf();
    var lvl = (Number(state.xp) || 0) >= 2000 ? "المستوى الذهبي" : ((Number(state.xp) || 0) >= 800 ? "المستوى الفضي" : "المستوى البرونزي");
    var html = '<section class="me">';
    html += '<div class="me-hero">';
    html += avatarBlock(u, true);
    html += '<div class="mh-t"><h1>' + esc(u.name || "طالب") + " 👑</h1>";
    html += '<p class="mh-sub">' + (role === "owner" ? "صاحب الأكاديمية" : role === "teacher" ? "مدرّس في الأكاديمية" : "طالب في الأكاديمية") + "</p>";
    html += '<span class="mh-badge">⭐ ' + esc(lvl) + "</span></div>";
    html += "</div>";

    html += '<div class="dash-stats me-stats">';
    html += '<div class="stat"><b>' + o.done + "/" + o.total + "</b><span>درس خلصته</span></div>";
    html += '<div class="stat"><b>' + o.certs + "</b><span>شهادة</span></div>";
    html += '<div class="stat"><b>' + (Number(state.xp) || 0) + "</b><span>نقطة</span></div>";
    html += '<div class="stat"><b>' + (Object.keys(state.exam || {}).length) + "</b><span>امتحان</span></div>";
    html += "</div>";

    if (ACCOUNT.err) html += '<p class="auth-err">' + esc(ACCOUNT.err) + "</p>";

    html += '<div class="me-menu">';
    var menu = (UI.account && UI.account.menu) || [];
    menu.forEach(function (m) {
      if (m.id === "teacher" && role !== "teacher") return;
      if (m.id === "owner" && role !== "owner") return;
      if (m.action === "logout") {
        html += '<button type="button" id="me-out"><span class="mm-ico">' + iconOf(m.icon) + "</span> " + esc(m.title) + '<span class="mm-ar">‹</span></button>';
      } else {
        html += '<a href="' + esc(m.href) + '"><span class="mm-ico">' + iconOf(m.icon) + "</span> " + esc(m.title) + '<span class="mm-ar">‹</span></a>';
      }
    });
    if (role === "teacher") html += '<a href="#/teacher"><span class="mm-ico">'+iconOf("user")+'</span> طلابـي <span class="mm-ar">‹</span></a>';
    if (role === "owner") html += '<a href="#/owner"><span class="mm-ico">'+iconOf("info")+'</span> إدارة المنصة <span class="mm-ar">‹</span></a>';
    html += "</div>";

    if (role === "student") {
      var teacher = (ACCOUNT.data && ACCOUNT.data.teacher) || null;
      html += '<div class="me-box">';
      html += "<h2>مدرسي</h2>";
      if (teacher) {
        html += '<p class="me-line">أنت مع <b>' + esc(teacher.name || teacher.email) + "</b> — بيشوف تقدّمك ونسبة إتمامك.</p>";
        html += '<button type="button" class="chip" id="me-leave">فكّ الارتباط</button>';
      } else {
        html += '<p class="me-line">لو مدرسك أدالك كود، اكتبه هنا عشان يتابع تقدّمك.</p>';
        html += '<div class="me-join"><input id="me-code" type="text" dir="ltr" maxlength="10" placeholder="كود المدرس" autocomplete="off"><button type="button" class="btn btn-primary" id="me-join-btn">انضم</button></div>';
      }
      html += "</div>";
    }

    if (role === "teacher" && (u.code || (s && s.code))) {
      html += '<div class="me-box"><h2>كود مدرستك</h2>';
      html += '<p class="me-line">ادي الكود ده لطلابك — أول ما يكتبوه في صفحتهم هتلاقيهم في «طلابي».</p>';
      html += '<p class="me-code" dir="ltr">' + esc(u.code || s.code) + "</p></div>";
    }

    if (ACCOUNT.msg) html += '<p class="me-msg">' + esc(ACCOUNT.msg) + "</p>";

    var bn = (UI.account && UI.account.banner) || { title: "معاً نحو\nمستقبل أفضل", icon: "🏆" };
    html += '<div class="me-banner"><b>' + esc(String(bn.title || "").replace(/\n/g, "<br>")) + '</b><span class="mb-ico">' + esc(bn.icon || "🏆") + "</span></div>";
    html += "</section>";
    renderInto(html);
    bindAccount();
  }

  function viewProfile() {
    var s = session() || {};
    var u = (ACCOUNT.data && ACCOUNT.data.user) || s;
    var o = overall();
    var html = '<section class="me">';
    html += '<div class="me-hero">';
    html += avatarBlock(u, true);
    html += '<div class="mh-t"><h1>' + esc(u.name || "طالب") + "</h1>";
    html += '<p class="mh-sub" dir="ltr">' + esc(u.email || s.email || "") + "</p>";
    html += '<span class="mh-badge">' + esc(roleLabel(u.role || roleOf())) + "</span></div>";
    html += "</div>";
    html += '<div class="dash-stats me-stats">';
    html += '<div class="stat"><b>' + o.done + "/" + o.total + "</b><span>درس خلصته</span></div>";
    html += '<div class="stat"><b>' + o.certs + "</b><span>شهادة</span></div>";
    html += '<div class="stat"><b>' + (Number(state.xp) || 0) + "</b><span>نقطة</span></div>";
    html += "</div>";
    html += '<a class="btn wide" href="#/me">رجوع لحسابي</a>';
    html += "</section>";
    renderInto(html);
  }

  function viewSettings() {
    var s = session() || {};
    var html = '<section class="me">';
    html += '<div class="lessons-head"><a class="icon-btn" href="#/me" aria-label="رجوع">‹</a><h1>إعدادات الحساب</h1></div>';
    html += '<div class="me-menu">';
    html += '<a href="#/profile"><span class="mm-ico">👤</span> ملفي الشخصي <span class="mm-ar">‹</span></a>';
    html += '<button type="button" id="me-pull"><span class="mm-ico">🔄</span> استرجع تقدّمي من السيرفر <span class="mm-ar">‹</span></button>';
    html += '<button type="button" id="me-export"><span class="mm-ico">⬇️</span> تصدير التقدّم <span class="mm-ar">‹</span></button>';
    html += '<label class="mm-row" for="me-import-input"><span class="mm-ico">⬆️</span> استيراد التقدّم <span class="mm-ar">‹</span></label>';
    html += '<input id="me-import-input" type="file" accept="application/json,.json" hidden>';
    html += '<button type="button" id="me-reset"><span class="mm-ico">🗑️</span> تصفير التقدّم <span class="mm-ar">‹</span></button>';
    html += '<button type="button" id="me-out"><span class="mm-ico">🚪</span> تسجيل الخروج <span class="mm-ar">‹</span></button>';
    html += "</div>";
    html += '<div class="me-box"><h2>حسابك</h2>';
    html += '<p class="me-line">الإيميل: <b dir="ltr">' + esc(s.email || "") + "</b></p>";
    html += '<p class="me-line">تقدّمك بيتحفظ على جهازك، وبيتزامن مع السيرفر باسم حسابك أول ما تكون متصل.</p>';
    html += "</div>";
    if (ACCOUNT.msg) html += '<p class="me-msg">' + esc(ACCOUNT.msg) + "</p>";
    html += "</section>";
    renderInto(html);
    bindAccount();
  }

  /* صورة البروفايل — الضغط على الصورة نفسها بيغيّرها (الرابط كامل من الـWorker) */
  function avatarBlock(u, editable) {
    var av = (u && u.avatarUrl) ? String(u.avatarUrl) : "";
    var inner = av
      ? '<img src="' + esc(av) + '" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:inherit">'
      : esc(String((u && (u.name || u.email)) || "?").slice(0, 1));
    if (!editable) return '<div class="me-avatar-lg">' + inner + "</div>";
    return '<label class="me-avatar-lg" style="position:relative;cursor:pointer;display:grid;place-items:center;overflow:visible">' +
      inner +
      '<input type="file" accept="image/*" hidden id="me-av-pick">' +
      '<span style="position:absolute;bottom:-2px;inset-inline-end:-2px;width:26px;height:26px;border-radius:50%;background:#ffc928;display:grid;place-items:center;box-shadow:0 1px 4px rgba(11,27,74,.3)"><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false" fill="none" stroke="#0b1b4a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.2"/></svg></span>' +
      "</label>";
  }

  function shrinkImage(file, maxSide) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var w = img.naturalWidth || 1, h = img.naturalHeight || 1;
        var scale = Math.min(1, maxSide / Math.max(w, h));
        var cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
        var c = document.createElement("canvas");
        c.width = cw; c.height = ch;
        var ctx = c.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);
        URL.revokeObjectURL(url);
        resolve({ mime: "image/jpeg", data: c.toDataURL("image/jpeg", 0.82).split(",")[1] || "" });
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("الصورة مش مقروءة — جرّب صورة تانية.")); };
      img.src = url;
    });
  }

  /* مستمع واحد على الصفحة كلها — بيشتغل من أي شاشة فيها الصورة */
  document.addEventListener("change", function (ev) {
    var el = ev.target;
    if (!el || el.id !== "me-av-pick") return;
    var file = el.files && el.files[0];
    el.value = "";
    if (!file) return;
    var C = cloud();
    if (!C || !C.saveAvatar) return;
    ACCOUNT.msg = "بنجهّز الصورة…";
    render();
    shrinkImage(file, 320).then(function (img) {
      return C.saveAvatar(img.mime, img.data);
    }).then(function (res) {
      if (res && res.avatarUrl && ACCOUNT.data && ACCOUNT.data.user) ACCOUNT.data.user.avatarUrl = res.avatarUrl;
      ACCOUNT.data = null; ACCOUNT.tried = false;
      ACCOUNT.msg = "صورتك اتغيّرت ✓";
      render();
    }, function (e) {
      ACCOUNT.msg = (e && e.message) ? e.message : "الصورة ما اترفعتش — جرّب تانية.";
      render();
    });
  });

  function bindAccount() {
    var exp = document.getElementById("me-export");
    if (exp) exp.addEventListener("click", function () {
      var name = exportProgress();
      ACCOUNT.msg = "اتصدّر ملف " + name;
      render();
    });
    var imp = document.getElementById("me-import-input");
    if (imp) imp.addEventListener("change", function () {
      var file = imp.files && imp.files[0];
      if (!file) return;
      importProgressFile(file, function (res) {
        ACCOUNT.msg = res ? ("تم الاستيراد: " + res.added + " درس جديد، " + res.improved + " نتيجة اتحسّنت.") : "الملف مش ملف تقدّم صالح.";
        render();
      });
    });
    var rst = document.getElementById("me-reset");
    if (rst) rst.addEventListener("click", function () {
      if (!window.confirm("هتمسح كل التقدّم والشهادات. متأكد؟")) return;
      state = emptyState();
      state.clearedAt = new Date().toISOString();
      save();
      ACCOUNT.msg = "اتصفّر التقدّم.";
      render();
    });
    var out = document.getElementById("me-out");
    if (out) out.addEventListener("click", function () {
      var C = cloud();
      flushServerSave();
      if (C) C.signOut();
      ACCOUNT.data = null; ACCOUNT.tried = false; PEOPLE.rows = null; PEOPLE.tried = false;
      location.hash = "#/login";
      render();
    });
    var pull = document.getElementById("me-pull");
    if (pull) pull.addEventListener("click", function () {
      var C = cloud();
      if (!C) return;
      ACCOUNT.msg = "بنجيب من السيرفر…";
      render();
      C.pullProgress().then(function (res) {
        if (!res || !res.state) { ACCOUNT.msg = "مفيش نسخة على السيرفر لسه."; render(); return; }
        try {
          var incoming = JSON.parse(res.state);
          mergeProgress({ data: incoming });
          save();
          ACCOUNT.msg = "اترجّع تقدّمك من السيرفر ✓";
        } catch (e) { ACCOUNT.msg = "النسخة اللي على السيرفر مش سليمة."; }
        render();
      }, function (e) {
        ACCOUNT.msg = errText(e);
        render();
      });
    });
    var joinBtn = document.getElementById("me-join-btn");
    if (joinBtn) joinBtn.addEventListener("click", function () {
      var C = cloud();
      var el = document.getElementById("me-code");
      var code = el ? String(el.value || "").trim() : "";
      if (!C || !code) return;
      ACCOUNT.msg = "بنتأكد من الكود…";
      render();
      C.join(code).then(function (res) {
        ACCOUNT.data = null; ACCOUNT.tried = false; ACCOUNT.msg = "";
        syncNote("اتربطت بمدرسك ✓");
        render();
      }, function (e) {
        ACCOUNT.msg = errText(e);
        render();
      });
    });
    var leaveBtn = document.getElementById("me-leave");
    if (leaveBtn) leaveBtn.addEventListener("click", function () {
      var C = cloud();
      if (!C) return;
      C.leave().then(function () { ACCOUNT.data = null; ACCOUNT.tried = false; render(); }, function () {});
    });
  }

  /* ---------- طلابي (المدرس) / إدارة المنصة (صاحب المنصة) ---------- */
  function viewPeople(role) {
    var C = cloud();
    var key = role === "owner" ? "owner" : "teacher";
    if (!PEOPLE.rows && !PEOPLE.loading && !PEOPLE.tried && C) {
      PEOPLE.loading = true;
      PEOPLE.tried = true;
      var call = key === "owner" ? C.users() : C.students();
      call.then(function (data) {
        PEOPLE.loading = false;
        PEOPLE.err = "";
        if (key === "owner") { PEOPLE.rows = (data && data.users) || []; PEOPLE.totals = (data && data.totals) || null; }
        else { PEOPLE.rows = (data && data.students) || []; PEOPLE.totals = null; }
        if ((location.hash || "").indexOf(key === "owner" ? "#/owner" : "#/teacher") === 0) render();
      }, function (e) {
        PEOPLE.loading = false;
        PEOPLE.err = errText(e);
        if ((location.hash || "").indexOf(key === "owner" ? "#/owner" : "#/teacher") === 0) render();
      });
    }

    var s = session() || {};
    var rows = (PEOPLE.rows || []).slice();
    var sum = summaryOf(rows);

    var html = '<section class="people">';
    html += '<a class="crumb" href="#/me">← حسابي</a>';
    html += "<h1>" + (key === "owner" ? "إدارة المنصة" : "طلابي") + "</h1>";
    html += '<p class="people-sub">' + (key === "owner"
      ? "كل الطلاب والمدرسين في مكان واحد: مين مسجّل، مين بيكمّل، ومين محتاج متابعة."
      : "الطلاب اللي انضمّوا بكودك. نسبة الإتمام بتتحدّث مع كل حفظ لتقدّمهم.") + "</p>";


    html += '<div class="dash-stats">';
    html += '<div class="stat"><b>' + sum.count + "</b><span>" + (key === "owner" ? "حساب" : "طالب") + "</span></div>";
    html += '<div class="stat"><b>' + sum.avg + "%</b><span>متوسط الإتمام</span></div>";
    html += '<div class="stat"><b>' + sum.active + "</b><span>نشِط آخر يومين</span></div>";
    html += '<div class="stat"><b>' + sum.certs + "</b><span>شهادة</span></div>";
    html += "</div>";

    if (key === "teacher") {
      html += '<p class="me-line people-code">كود مدرستك: <b class="me-code" dir="ltr">' + esc(s.code || "—") + "</b> — ابعته لطلابك يكتبوه في صفحة حسابهم.</p>";
    }
    if (PEOPLE.err) html += '<p class="auth-err">' + esc(PEOPLE.err) + "</p>";
    if (PEOPLE.loading && !rows.length) html += '<p class="empty">بيتم التحميل…</p>';
    if (!rows.length && !PEOPLE.loading && !PEOPLE.err) {
      html += '<div class="st-empty"><p>' + (key === "owner" ? "لسه مفيش حسابات." : "لسه مفيش طلاب.") + '</p><p>' + (key === "owner"
        ? "أول ما حد يسجّل في الأكاديمية هيتكتب هنا."
        : "أول ما طالب ينضم بكودك هيتكتب هنا بكل أرقامه.") + '</p></div>';
    }

    if (rows.length) {
      html += '<div class="people-rows">';
      rows.forEach(function (r) {
        var st = r.stats || {};
        var pct = Math.max(0, Math.min(100, Math.round(Number(st.lessonsDone) || 0)));
        html += '<div class="p-row">';
        html += '<div class="p-main"><b>' + esc(r.name || r.email || "—") + "</b>";
        html += '<small dir="ltr">' + esc(r.email || "") + "</small></div>";
        html += '<div class="p-side"><span class="role-chip role-' + esc(r.role || "student") + '">' + esc(roleLabel(r.role)) + "</span>";
        if (key === "owner" && r.role !== "owner") {
          var next = r.role === "teacher" ? "student" : "teacher";
          html += '<button type="button" class="chip p-act" data-uid="' + esc(r.uid) + '" data-role="' + next + '">' + (next === "teacher" ? "خلّيه مدرس" : "خلّيه طالب") + "</button>";
        }
        html += "</div>";
        html += '<div class="p-bar"><i style="width:' + pct + '%"></i></div>';
        html += '<div class="p-num">' + pct + "% · " + (Number(st.lessonsDone) || 0) + " درس · " + (Number(st.certs) || 0) + " شهادة"
          + (r.teacherName ? ' · <span class="p-teacher">مدرسه: ' + esc(r.teacherName) + "</span>" : "")
          + (r.code ? ' · <span class="p-code" dir="ltr">' + esc(r.code) + "</span>" : "") + "</div>";
        html += "</div>";
      });
      html += "</div>";
    } else if (!PEOPLE.loading) {
      html += '<div class="me-box"><p class="me-line">' + (key === "owner" ? "لسه مفيش مستخدمين غيرك." : "لسه مفيش طلاب. ابعت كودك لطلابك يكتبوه في صفحة حسابهم.") + "</p></div>";
    }
    html += "</section>";
    renderInto(html);
    bindPeople(key);
  }

  function bindPeople(key) {
    var acts = document.querySelectorAll(".p-act");
    for (var i = 0; i < acts.length; i++) {
      acts[i].addEventListener("click", function () {
        var C = cloud();
        var uid = this.getAttribute("data-uid");
        var role = this.getAttribute("data-role");
        if (!C || !uid) return;
        PEOPLE.busy = uid;
        C.setRole(uid, role).then(function () {
          PEOPLE.busy = "";
          PEOPLE.rows = null; PEOPLE.tried = false;
          render();
        }, function (e) {
          PEOPLE.busy = "";
          PEOPLE.err = errText(e);
          render();
        });
      });
    }
  }

  function render() {
    var hash = (location.hash || "").replace(/^#\/?/, "");
    var parts = hash.split("/").filter(Boolean);

    /* الحساب أول حاجة: مفيش دخول = شاشة الدخول. الأكاديمية نفسها مش
       مفتوحة لأي حد من غير حساب — ده اللي بيخلي لكل واحد بياناته. */
    paintAcct();
    paintTabs();
    /* فوتر التقدّم بتاع الصفحة الرئيسية بس — مش في الدروس ولا المكتبة ولا الاختبارات */
    var lf = document.getElementById("legacy-foot");
    if (lf) lf.hidden = parts.length !== 0;
    if (!signedIn()) { viewLogin(); return; }

    if (parts[0] === "login") { viewLogin(); return; }
    /* صفحة «حسابي» بقت صفحة التصميم بتاعة مستر يوسف (academy/account/) */
    if (parts[0] === "me" || parts[0] === "profile" || parts[0] === "settings" || parts[0] === "notifications" || parts[0] === "help" || parts[0] === "about") {
      var sub = parts[0] === "me" ? "" : parts[0];
      var target = "account/" + (sub ? "#" + sub : "");
      renderInto('<p class="empty">بيفتح صفحة حسابك… <a href="' + target + '">اضغط هنا لو مافتحتش</a></p>');
      try { location.href = target; } catch (e) {}
      return;
    }
    if (parts[0] === "teacher") { if (roleOf() === "student") { viewAccount(); return; } viewPeople("teacher"); return; }
    if (parts[0] === "owner") { if (roleOf() !== "owner") { viewAccount(); return; } viewPeople("owner"); return; }

    if (!DATA.paths.length) { renderInto('<p class="empty">بيتم التحميل…</p>'); return; }

    if (parts[0] === "p" && parts[1]) {
      var p = findPath(parts[1]);
      if (p) { loadPath(p.id); viewPath(p); return; }
    }
    if (parts[0] === "l" && parts[1]) {
      var hit = findLesson(parts[1]);
      if (hit) {
        if (lessonReady(hit.lesson)) { viewLesson(hit.path, hit.lesson); return; }
        if (PATH_STATE[hit.path.id] === "failed") {
          /* ملف المسار مش موجود — المحتوى المدمج هو الخطة ب */
          renderInto('<p class="empty">بيتم التحميل…</p>');
          loadBundle(function () { render(); });
          return;
        }
        renderInto('<p class="empty">بيتم تحميل الدرس…</p>');
        loadPath(hit.path.id, function () { render(); });
        return;
      }
    }
    if (parts[0] === "e" && parts[1]) {
      var ep = findPath(parts[1]);
      if (ep) {
        if (!examBank(ep).length && !EXAMS.loaded && !EXAMS_TRYING && examBankSize(ep)) {
          renderInto('<p class="empty">بيتم تحميل الامتحان…</p>');
          loadExams(ep, function () { render(); });
          return;
        }
        viewExam(ep); return;
      }
    }
    if (parts[0] === "q") {
      var q = decodeURIComponent(parts.slice(1).join("/"));
      if (q && q.trim() && !allPathsReady()) {
        viewSearchLoading(q);
        ensureAllPaths(function () { render(); });
        return;
      }
      viewSearch(q);
      return;
    }
    if (parts[0] === "lessons") { viewLessons(); return; }
    if (parts[0] === "sections") {
      if (parts[1] === "lessons") { viewLessons(); return; }
      if (parts[1]) { viewSectionGroup(parts[1]); return; }
      viewSections(); return;
    }
    if (parts[0] === "fav") { viewFav(); return; }
    if (parts[0] === "profile") { viewProfile(); return; }
    if (parts[0] === "settings") { viewSettings(); return; }
    if (parts[0] === "notifications" || parts[0] === "help" || parts[0] === "about") { viewInfo(parts[0]); return; }
    if (parts[0] === "exams") { viewExams(); return; }
    if (parts[0] === "lib") { viewLibrary(); return; }
    if (parts[0] === "exams") { viewExams(); return; }
    if (parts[0] === "lib") { viewLibrary(); return; }
    if (parts[0] === "st") { viewStats(); return; }
    if (parts[0] === "ch") {
      if (parts[1]) viewChallenge(parts[1]); else viewChallenges();
      return;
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

  var qInput = document.getElementById("q");
  if (qInput) {
    if (location.hash.indexOf("#/q/") === 0) {
      try { qInput.value = decodeURIComponent(location.hash.replace("#/q/", "")); } catch (e) {}
    }
    var qTimer = null;
    qInput.addEventListener("input", function () {
      clearTimeout(qTimer);
      var v = qInput.value;
      qTimer = setTimeout(function () {
        var t = v.trim();
        if (t.length >= 2) {
          try { history.replaceState(null, "", "#/q/" + encodeURIComponent(t)); } catch (e) { location.hash = "#/q/" + encodeURIComponent(t); }
          render();
        } else if ((location.hash || "").indexOf("#/q/") === 0) {
          try { history.replaceState(null, "", "#/"); } catch (e) { location.hash = "#/"; }
          render();
        }
      }, 130);
    });
  }

  var resetBtn = document.getElementById("reset-btn");
  if (resetBtn) {
    resetBtn.addEventListener("click", function () {
      if (!window.confirm("هتمسح كل التقدّم والشهادات. متأكد؟")) return;
      state = emptyState();
      state.clearedAt = new Date().toISOString();
      save();
      render();
    });
  }

  loadUi(function (changed) { if (changed) { render(); } });
  bootContent();

  showStoreIssue();

  var badge = document.getElementById("ver-badge");
  if (badge) badge.textContent = "الأكاديمية · v" + VERSION;

  var menuBtn = document.getElementById("menu-btn");
  var menuSheet = document.getElementById("menu-sheet");
  if (menuBtn && menuSheet) {
    menuBtn.addEventListener("click", function () {
      var open = menuSheet.hasAttribute("hidden");
      if (open) menuSheet.removeAttribute("hidden"); else menuSheet.setAttribute("hidden", "");
      menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
    });
    menuSheet.addEventListener("click", function (e) {
      if (e.target === menuSheet) { menuSheet.setAttribute("hidden", ""); menuBtn.setAttribute("aria-expanded", "false"); }
    });
  }

  var acctBtn = document.getElementById("acct-btn");
  if (acctBtn) {
    acctBtn.addEventListener("click", function () {
      location.hash = signedIn() ? "#/me" : "#/login";
      render();
    });
  }

  var exportBtn = document.getElementById("export-btn");
  if (exportBtn) {
    exportBtn.addEventListener("click", function () {
      var name = exportProgress();
      var note = document.getElementById("data-note");
      if (note) note.textContent = "اتصدّر ملف " + name;
    });
  }

  var importInput = document.getElementById("import-input");
  if (importInput) {
    importInput.addEventListener("change", function () {
      var file = importInput.files && importInput.files[0];
      var note = document.getElementById("data-note");
      if (!file) return;
      importProgressFile(file, function (res) {
        if (!res) { if (note) note.textContent = "الملف مش ملف تقدّم صالح."; }
        else {
          if (note) note.textContent = "تم الاستيراد: " + res.added + " درس جديد، " + res.improved + " نتيجة اتحسّنت. تقدّمك القديم زي ما هو.";
          render();
        }
        importInput.value = "";
      });
    });
  }

  /* ======================== البدء ========================
     بنجيب التقدّم من السيرفر الأول (لو فيه) وبعدها بنرسم، عشان الريفريش
     يرجّع آخر حاجة محفوظة على السيرفر مش آخر حاجة على الجهاز بس.
     لو النت بطيء بنرسم على 2.5 ثانية ونكمّل في الخلفية. */
  function boot() {
    var api = syncApi();
    var drawn = false;

    /* رقم النسخة في الهيدر من مكان واحد (VERSION فوق) */
    var badge = document.getElementById("ver-badge");
    if (badge) badge.textContent = "الأكاديمية · v" + VERSION;
    window.addEventListener("pagehide", function () { flushPush(); flushServerSave(); });
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") flushPush();
    });
    document.addEventListener("core:sync", function (e) {
      noteFromSync(e && e.detail && e.detail.state);
    });

    function draw() {
      if (drawn) return;
      drawn = true;
      state = load();
      showStoreIssue();
      render();
    }

    function afterPull() {
      HYDRATED = true;
      /* المستخدم عمل حاجة قبل ما السيرفر يرد: بندمج بدل ما نرمي أي ناحية.
         لازم نمسك نسخة الذاكرة قبل ما نقرا من localStorage، لأن سحب السيرفر
         بيكتب على نفس المفتاح وممكن يمسح اللي المستخدم عمله. */
      if (EARLY_SAVE) {
        var server = localState();
        var mine = state;
        EARLY_SAVE = false;
        if (server) { state = mine; mergeProgress({ data: server }); }
        render();
        return;
      }
      if (!drawn) { draw(); return; }
      /* الرسم حصل قبل ما رد السيرفر يوصل: لو الحالة اتغيّرت نعيد الرسم */
      var before = "";
      try { before = JSON.stringify(state); } catch (e) { before = ""; }
      var fresh = load();
      var after = "";
      try { after = JSON.stringify(fresh); } catch (e) { after = ""; }
      if (before !== after) { state = fresh; render(); }
    }

    if (!api || typeof api.kvSet !== "function") { HYDRATED = true; draw(); return; }

    var timer = setTimeout(draw, 2500);
    try {
      pullKey().then(function () {
        clearTimeout(timer);
        afterPull();
      }, function () {
        clearTimeout(timer);
        afterPull();
      });
    } catch (e) {
      clearTimeout(timer);
      draw();
    }
  }

  if (IS_APP) {
    document.documentElement.classList.add("is-app");
    bindAndroidBack();
  }
  boot();
})();
