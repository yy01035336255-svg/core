var KEY = "agent.rules.v1";
  var REPO = "yy01035336255-svg/core";
  var FILE = "agent/rules.json";
  var serverBook = null;
  var serverSha = "";
  var dirty = false;

  /* التوكن: من اللوحة (YC.ghToken) الأول، وبعدها صف المستخدم في سوبابيز
     (نفس المصدر اللي path.js بيكتب فيه)، والتخزين المحلي احتياط مؤقت بس.
     path.js بقى بيمسح النسخ المحلية، فالاعتماد على localStorage لوحده كان بيقتل الوظيفة. */
  var ghCache = "";

  function ghTokenNow() {
    try {
      if (window.YC && YC.ghToken && typeof YC.ghToken.get === "function") {
        var t = String(YC.ghToken.get() || "").trim();
        if (t) return t;
      }
    } catch (e) { /* تجاهل */ }
    if (ghCache) return ghCache;
    try {
      return String(localStorage.getItem("path.gh.token") || localStorage.getItem("core.gh.videoToken") || "").trim();
    } catch (e) { return ""; }
  }

  function ghUserId() {
    try {
      var a = JSON.parse(localStorage.getItem("core.auth.session") || "null");
      if (a && a.uid) return String(a.uid);
    } catch (e) { /* تجاهل */ }
    try {
      var b = JSON.parse(localStorage.getItem("core.sb.session") || "null");
      if (b && b.user && b.user.id) return String(b.user.id);
    } catch (e) { /* تجاهل */ }
    return "";
  }

  function loadGhToken(tries) {
    tries = tries || 0;
    if (ghTokenNow()) return Promise.resolve(ghTokenNow());
    var uid = ghUserId();
    if (!uid) return Promise.resolve("");
    /* عميل الصفحة ممكن ميكونش جاهز لحظة التحميل — بنستنى ونعيد المحاولة
       بدل ما نرجع فاضي ونقول «مفيش توكن» غلط. */
    if (!window.YC || typeof YC.rest !== "function") {
      if (tries >= 12) return Promise.resolve("");
      return new Promise(function (ok) { setTimeout(ok, 250); }).then(function () { return loadGhToken(tries + 1); });
    }
    return Promise.resolve(YC.rest("/rest/v1/settings?select=data&user_id=eq." + encodeURIComponent(uid))).then(function (res) {
      var rows = res && res.body ? res.body : res;
      for (var i = 0; i < (rows || []).length; i += 1) {
        var keys = rows[i] && rows[i].data && rows[i].data.keys;
        if (keys && typeof keys.github === "string" && keys.github) { ghCache = keys.github.trim(); break; }
      }
      if (!ghCache && tries < 8) {
        return new Promise(function (ok) { setTimeout(ok, 300); }).then(function () { return loadGhToken(tries + 1); });
      }
      return ghCache;
    }).catch(function () { return ghCache; });
  }

  function token() { return ghTokenNow(); }
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { return []; }
    if (!raw) return [];
    try { var v = JSON.parse(raw); if (typeof v === "string") v = JSON.parse(v); return Array.isArray(v) ? v : []; }
    catch (e) { return []; }
  }
  function save(list) {
    try { localStorage.setItem(KEY, JSON.stringify(JSON.stringify(list))); return true; } catch (e) { return false; }
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]; }); }

  /* ---------- السيرفر: نفس الملف اللي runner.py بيقراه ---------- */
  function loadServer() {
    return fetch("../" + FILE, { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) { serverBook = (data && Array.isArray(data.items)) ? data : { items: [] }; })
      .catch(function () { serverBook = null; });
  }
  function loadSha() {
    var t = token();
    if (!t) return Promise.resolve("");
    return fetch("https://api.github.com/repos/" + REPO + "/contents/" + FILE, { headers: { Authorization: "Bearer " + t, Accept: "application/vnd.github+json" } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { serverSha = (d && d.sha) || ""; })
      .catch(function () {});
  }
  function commitServer(message) {
    var t = token();
    if (!t) return Promise.reject(new Error("مفيش توكن GitHub على الجهاز ده — التعديل هيفضل محلي بس."));
    var body = {
      message: message || "قواعد: تحديث من صفحة القواعد",
      content: btoa(unescape(encodeURIComponent(JSON.stringify(serverBook, null, 2) + "\n"))),
      branch: "main"
    };
    if (serverSha) body.sha = serverSha;
    return fetch("https://api.github.com/repos/" + REPO + "/contents/" + FILE, {
      method: "PUT",
      headers: { Authorization: "Bearer " + t, Accept: "application/vnd.github+json", "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }).then(function (r) {
      if (!r.ok) throw new Error("الرفع فشل (HTTP " + r.status + ")");
      return r.json();
    }).then(function (d) {
      serverSha = (d && d.content && d.content.sha) || serverSha;
      dirty = false;
      return d;
    });
  }

  function serverCard(r) {
    return '<div class="card' + (r.disabled ? ' off' : '') + '">' +
      '<div class="row">' +
        '<span class="id">#' + r.id + '</span>' +
        '<span class="txt grow">' + esc(r.text) + '</span>' +
        '<button class="' + (r.disabled ? 'b-on' : 'b-off') + '" data-act="toggle-server" data-id="' + r.id + '">' + (r.disabled ? 'فعّل' : 'عطّل') + '</button>' +
        '<button class="b-del" data-act="del-server" data-id="' + r.id + '">امسح</button>' +
      '</div>' +
      '<div class="meta">' +
        (r.disabled ? '<span class="pill">معطّلة</span> ' : '<span class="pill">مفعّلة</span> ') +
        (r.source ? 'المصدر: ' + esc(r.source) + ' · ' : '') +
        (r.hits ? 'اتطبقت ' + r.hits + ' مرة · ' : '') +
        (r.at ? esc(r.at) : '') +
      '</div>' +
      (r.why ? '<div class="meta">السبب: ' + esc(r.why) + '</div>' : '') +
    '</div>';
  }

  function localCard(r) {
    return '<div class="card' + (r.disabled ? ' off' : '') + '">' +
      '<div class="row">' +
        '<span class="id">#' + r.id + '</span>' +
        '<span class="txt grow">' + esc(r.text) + '</span>' +
        '<button class="b-off" data-act="push" data-id="' + r.id + '">ارفع للسيرفر</button>' +
        '<button class="' + (r.disabled ? 'b-on' : 'b-off') + '" data-act="toggle" data-id="' + r.id + '">' + (r.disabled ? 'فعّل' : 'عطّل') + '</button>' +
        '<button class="b-del" data-act="del" data-id="' + r.id + '">امسح</button>' +
      '</div>' +
      '<div class="meta">' +
        (r.disabled ? '<span class="pill">معطّلة</span> ' : '<span class="pill">مفعّلة</span> ') +
        (r.source ? esc(r.source) + ' · ' : '') + (r.at ? esc(r.at) : '') +
      '</div>' +
    '</div>';
  }

  function render() {
    var srv = (serverBook && serverBook.items) || [];
    var srvLive = srv.filter(function (r) { return !r.disabled; }).length;
    var list = load();
    var active = list.filter(function (r) { return !r.disabled; }).length;
    document.getElementById("stat").textContent =
      "السيرفر: " + srvLive + " مفعّلة من " + srv.length + " · المحلي: " + active + " مفعّلة من " + list.length;
    document.getElementById("server-note").textContent = token()
      ? (dirty ? "فيه تعديلات على قواعد السيرفر لسه مترفعتش — اضغط «ارفع للسيرفر»." : "متوصل بتوكن GitHub — التعديلات بتترفع على المستودع على طول.")
      : "مفيش توكن GitHub على الجهاز ده: تقدر تقرا قواعد السيرفر، وأي تعديل عليها هيفضل محلي.";
    var sbox = document.getElementById("server");
    sbox.innerHTML = srv.length ? srv.map(serverCard).join("")
      : '<div class="card empty">' + (serverBook ? "مفيش قواعد على السيرفر لسه." : "مش قادر أقرا ملف القواعد — جرّب تحديث.") + '</div>';
    var lbox = document.getElementById("local");
    lbox.innerHTML = list.length ? list.map(localCard).join("") : '<div class="card empty">مفيش قواعد محلية.</div>';
    if (dirty && token()) {
      var bar = document.createElement("div");
      bar.className = "card";
      bar.innerHTML = '<div class="row"><span class="txt grow">فيه تعديلات على قواعد السيرفر.</span><button class="b-on" id="push-server">ارفع للسيرفر</button></div>';
      sbox.insertBefore(bar, sbox.firstChild);
      document.getElementById("push-server").addEventListener("click", function () {
        this.disabled = true;
        this.textContent = "برفع…";
        var btn = this;
        commitServer().then(function () { render(); }).catch(function (e) { btn.disabled = false; btn.textContent = e.message; });
      });
    }
  }

  document.addEventListener("click", function (event) {
    var btn = event.target.closest("[data-act]");
    if (!btn) return;
    var act = btn.getAttribute("data-act");
    var id = btn.getAttribute("data-id");
    var list = load();

    if (act === "toggle") {
      list.forEach(function (r) { if (String(r.id) === String(id)) r.disabled = !r.disabled; });
      save(list); render(); return;
    }
    if (act === "del") {
      save(list.filter(function (r) { return String(r.id) !== String(id); }));
      render(); return;
    }
    if (act === "push") {
      var found = list.filter(function (r) { return String(r.id) === String(id); })[0];
      if (!found) return;
      if (!serverBook) serverBook = { items: [] };
      var nextId = Math.max.apply(null, serverBook.items.map(function (r) { return Number(r.id) || 0; }).concat([0])) + 1;
      serverBook.items.push({ id: nextId, text: found.text, why: found.why || "", source: found.source || "من المتصفح", pattern: found.pattern || "", at: found.at || new Date().toISOString().slice(0, 10), disabled: false, hits: 0 });
      commitServer("قواعد: " + found.text.slice(0, 60)).then(function () { render(); })
        .catch(function (e) { btn.textContent = e.message; });
      return;
    }
    if (act === "toggle-server" || act === "del-server") {
      if (!serverBook) return;
      if (act === "toggle-server") {
        serverBook.items.forEach(function (r) { if (String(r.id) === String(id)) r.disabled = !r.disabled; });
      } else {
        serverBook.items = serverBook.items.filter(function (r) { return String(r.id) !== String(id); });
      }
      dirty = true;
      if (token()) { render(); } else { render(); }
      return;
    }
  });

  document.getElementById("add").addEventListener("click", function () {
    var input = document.getElementById("new");
    var text = input.value.trim();
    if (!text) return;
    var list = load();
    var nextId = Math.max.apply(null, list.map(function (r) { return Number(r.id) || 0; }).concat([0])) + 1;
    list.push({ id: nextId, text: text, why: "", source: "أمر المستخدم", pattern: "", at: new Date().toISOString().slice(0, 10), disabled: false, hits: 0 });
    save(list);
    input.value = "";
    render();
  });

  document.getElementById("refresh").addEventListener("click", function () {
    /* التوكن بيوصل من صف المستخدم — بنجيبه مرة عند الفتح قبل أول رندر */
  loadGhToken()
    .then(function () { render(); return loadServer(); })
    .then(function () { render(); return loadSha(); })
    .then(render)
    .catch(function () { render(); });
  });

  /* الترتيب مهم: التوكن الأول، وبعدها رندر فورًا — قبل كده كان الافتتاح
     بينادي loadServer/loadSha من غير loadGhToken خالص، فالرندر بيحصل
     والتوكن لسه مش متحمّل، والسطر بيفضل يقول «مفيش توكن» غلط. */
  loadGhToken()
    .then(function () { render(); return loadServer(); })
    .then(function () { render(); return loadSha(); })
    .then(render)
    .catch(function () { render(); });
