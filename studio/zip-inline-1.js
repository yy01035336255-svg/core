(function () {
  "use strict";

  var OWNER = "yy01035336255-svg";
  var REPO = "core";
  var BRANCH = "main";
  var PAGES = "https://" + OWNER + ".github.io/" + REPO + "/sites/";
  var API = "https://api.github.com/repos/" + OWNER + "/" + REPO;
  var MAX_FILES = 220;
  var MAX_BYTES = 14 * 1024 * 1024;
  var SKIP = /(^|\/)(__MACOSX|\.git|node_modules|\.DS_Store|Thumbs\.db)(\/|$)/i;
  var BUILDS_KEY = "studio.zip.builds";
  var TOKEN_KEYS = ["path.gh.token", "core.gh.videoToken"];

  var $ = function (id) { return document.getElementById(id); };
  var state = { file: null, entries: [], kind: "static", touched: false, running: false };

  /* ---------- المفتاح ---------- */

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

  function loadGhToken() {
    if (ghTokenNow()) return Promise.resolve(ghTokenNow());
    var uid = ghUserId();
    if (!uid || !window.YC || typeof YC.rest !== "function") return Promise.resolve("");
    return Promise.resolve(YC.rest("/rest/v1/settings?select=data&user_id=eq." + encodeURIComponent(uid))).then(function (res) {
      var rows = res && res.body ? res.body : res;
      for (var i = 0; i < (rows || []).length; i += 1) {
        var keys = rows[i] && rows[i].data && rows[i].data.keys;
        if (keys && typeof keys.github === "string" && keys.github) { ghCache = keys.github.trim(); break; }
      }
      return ghCache;
    }).catch(function () { return ghCache; });
  }

  function token() { return ghTokenNow(); }

  function needToken() {
    $("tok").classList.add("show");
  }

  $("toksave").addEventListener("click", function () {
    var v = String($("tokv").value || "").trim();
    if (!v) return;
    try { localStorage.setItem("path.gh.token", v); } catch (e) {}
    $("tokv").value = "";
    $("tok").classList.remove("show");
    say("المفتاح اتحفظ على الجهاز — دوس «اشتغل» تاني.", "");
  });

  /* ---------- أدوات ---------- */

  function esc(text) {
    return String(text == null ? "" : text).replace(/[&<>"]/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c];
    });
  }

  function slugOf(name) {
    var base = String(name || "project").replace(/\.zip$/i, "").toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 28) || "project";
    var stamp = Date.now().toString(36).slice(-4);
    return base + "-" + stamp;
  }

  function api(path, options) {
    var opts = options || {};
    var headers = {
      "Accept": "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json"
    };
    if (token()) headers.Authorization = "Bearer " + token();
    return fetch(API + path, {
      method: opts.method || "GET",
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (response) {
      return response.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = { raw: text.slice(0, 200) }; }
        if (response.status === 401 || response.status === 403) {
          throw new Error("المفتاح مش مسموح له يكتب في المستودع — اتأكد إن صلاحية Contents = Read and write.");
        }
        if (!response.ok) {
          throw new Error("جيت هاب رفض الطلب (" + response.status + ")" + (data && data.message ? ": " + data.message : ""));
        }
        return data;
      });
    });
  }

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* ---------- خطوات الحالة ---------- */

  var stepEls = {};
  function step(key, label, note) {
    if (!stepEls[key]) {
      var li = document.createElement("li");
      li.innerHTML = '<span class="i"></span><span class="x"><b>' + esc(label) + "</b><small></small></span>";
      $("steps").appendChild(li);
      stepEls[key] = li;
    }
    var li2 = stepEls[key];
    li2.className = "run";
    if (note) li2.querySelector("small").textContent = note;
    return li2;
  }
  function stepDone(key, note, bad) {
    var li = stepEls[key];
    if (!li) return;
    li.className = bad ? "bad" : "ok";
    li.querySelector(".i").textContent = bad ? "" : "";
    if (note) li.querySelector("small").textContent = note;
  }
  function say(text, tone) {
    var box = $("msg");
    box.className = "msg" + (tone ? " " + tone : "");
    box.innerHTML = text;
  }

  /* ---------- قراءة الزيب ---------- */

  function detect(paths) {
    var has = function (re) { return paths.some(function (p) { return re.test(p); }); };
    if (has(/(^|\/)pubspec\.yaml$/i)) return "flutter";
    if (has(/(^|\/)package\.json$/i)) return "web";
    if (has(/(^|\/)requirements\.txt$/i) || has(/\.py$/i)) return "python";
    return "static";
  }

  function pickKind(kind) {
    state.kind = kind;
    var input = document.querySelector('#kinds input[value="' + kind + '"]');
    if (input) input.checked = true;
  }

  function readZip(file) {
    if (!window.JSZip) {
      say("<b>مش قادر أقرا الزيب</b>مكتبة فك الضغط مش متحمّلة — حدّث الصفحة وجرّب تاني.", "bad");
      return Promise.reject(new Error("no jszip"));
    }
    return file.arrayBuffer().then(function (buffer) {
      return window.JSZip.loadAsync(buffer).then(function (zip) {
        var paths = [];
        var total = 0;
        var skipped = 0;
        zip.forEach(function (rel, entry) {
          if (entry.dir) return;
          if (SKIP.test(rel)) { skipped += 1; return; }
          paths.push(rel.replace(/^\/+/, ""));
          total += (entry._data && entry._data.uncompressedSize) || 0;
        });
        if (!paths.length) throw new Error("الزيب فاضي — مفيش ملفات جواه.");
        if (paths.length > MAX_FILES) throw new Error("الزيب فيه " + paths.length + " ملف — الحد الأقصى " + MAX_FILES + " ملف.");
        return { paths: paths, total: total, skipped: skipped, bytes: new Uint8Array(buffer), raw: buffer };
      });
    });
  }

  /* ---------- الرفع ---------- */

  function toBase64(bytes) {
    var out = "";
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      out += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(out);
  }

  /* ---------- التخزين الخاص (Supabase) ----------
     الزيب مش بيروح للمستودع العام خالص: بيرفع على بَكِت خاص في حساب
     المستخدم، والسيرفر بياخده برابط موقّع مؤقت، وبعد البناء بيتمسح. */

  /* المشروع القديم (Supabase) اتشال — الرفع السحابي مقفول لحد ما يتربط بمساحة تانية. */
  var SB = "";
  var BUCKET = "sites";

  function session() {
    try {
      var raw = JSON.parse(localStorage.getItem("core.auth.session") || "null");
      if (!raw) return null;
      var token = raw.token || raw.access_token || "";
      var uid = raw.uid || (raw.user && raw.user.id) || "";
      if (!token || !uid) return null;
      return { token: token, uid: uid };
    } catch (e) { return null; }
  }

  function storageUpload(sess, slug, bytes) {
    var path = sess.uid + "/studio/" + slug + ".zip";
    return fetch(SB + "/storage/v1/object/" + BUCKET + "/" + path, {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + sess.token,
        "Content-Type": "application/zip",
        "x-upsert": "true"
      },
      body: bytes
    }).then(function (response) {
      if (response.status === 401 || response.status === 403) {
        throw new Error("الحساب مش مسموح له يرفع — سجّل دخولك من في اللوحة وجرّب تاني.");
      }
      if (!response.ok) throw new Error("رفع الزيب فشل (HTTP " + response.status + ") — جرّب تاني.");
      return path;
    });
  }

  function signZip(sess, path) {
    return fetch(SB + "/storage/v1/object/sign/" + BUCKET + "/" + path, {
      method: "POST",
      headers: { "Authorization": "Bearer " + sess.token, "Content-Type": "application/json" },
      body: JSON.stringify({ expiresIn: 3600 })
    }).then(function (response) {
      if (!response.ok) throw new Error("مقدرتش أجهّز رابط مؤقت للزيب (HTTP " + response.status + ").");
      return response.json();
    }).then(function (body) {
      if (!body || !body.signedURL) throw new Error("الرابط المؤقت مرجعش من التخزين.");
      return SB + "/storage/v1" + body.signedURL;
    });
  }

  function dropZip(sess, path) {
    if (!sess || !path) return Promise.resolve(false);
    return fetch(SB + "/storage/v1/object/" + BUCKET + "/" + path, {
      method: "DELETE",
      headers: { "Authorization": "Bearer " + sess.token }
    }).then(function (response) { return response.ok; }).catch(function () { return false; });
  }

  /* ---------- متابعة البناء ---------- */

  function readStatus(slug) {
    var path = "/contents/.studio/out/" + slug + ".json?ref=" + BRANCH + "&t=" + Date.now();
    return fetch(API + path, {
      cache: "no-store",
      headers: { "Authorization": "Bearer " + token(), "Accept": "application/vnd.github+json", "Cache-Control": "no-cache" }
    }).then(function (response) {
      if (!response.ok) return null;
      return response.json().then(function (data) {
        try {
          var text = atob(String(data.content || "").replace(/\s/g, ""));
          return JSON.parse(decodeURIComponent(escape(text)));
        } catch (e) { return null; }
      });
    }).catch(function () { return null; });
  }

  var lastStepKey = "";
  function waitBuild(slug, deadline) {
    return readStatus(slug).then(function (body) {
      if (!body) {
        if (Date.now() > deadline) throw new Error("السيرفر ماردّش في الوقت المتوقع — افتح Actions وشوف البناء.");
        return sleep(4000).then(function () { return waitBuild(slug, deadline); });
      }
      if (body.state === "failed") {
        return { failed: true, body: body };
      }
      if (body.state === "ok") return { failed: false, body: body };
      var key = "build-" + (body.step || "بناء");
      if (key !== lastStepKey) {
        if (lastStepKey && stepEls[lastStepKey]) stepDone(lastStepKey, "خلص");
        lastStepKey = key;
        step(key, body.step || "البناء في السيرفر", body.message || "");
      } else if (stepEls[key]) {
        stepEls[key].querySelector("small").textContent = body.message || "";
      }
      if ($("log")) $("log").textContent = body.log || "";
      return sleep(4000).then(function () { return waitBuild(slug, deadline); });
    });
  }

  function deploy() {
    return api("/actions/workflows/deploy.yml/dispatches", { method: "POST", body: { ref: BRANCH } }).catch(function () { return null; });
  }

  /* ---------- التشغيل ---------- */

  function reset() {
    $("steps").innerHTML = "";
    stepEls = {};
    lastStepKey = "";
    $("log").textContent = "";
    $("result").classList.remove("show");
    say("", "");
  }

  function remember(build) {
    var list = [];
    try { list = JSON.parse(localStorage.getItem(BUILDS_KEY) || "[]") || []; } catch (e) { list = []; }
    list.unshift(build);
    list = list.slice(0, 8);
    try { localStorage.setItem(BUILDS_KEY, JSON.stringify(list)); } catch (e) {}
    renderBuilds();
  }

  function renderBuilds() {
    var list = [];
    try { list = JSON.parse(localStorage.getItem(BUILDS_KEY) || "[]") || []; } catch (e) { list = []; }
    $("bempty").style.display = list.length ? "none" : "block";
    $("builds").innerHTML = list.map(function (item) {
      return '<li><span><b>' + esc(item.title || item.slug) + '</b><br><span class="t">' + esc(item.kindLabel || item.kind || "") +
        " · " + esc(item.when || "") + "</span></span>" +
        (item.url ? '<a href="' + esc(item.url) + '" target="_blank" rel="noopener">افتح</a>' : "");
    }).join("");
  }

  function run() {
    if (state.running) return;
    if (!state.file) { say("اختار ملف زيب الأول.", "bad"); return; }
    if (!token()) { needToken(); say("محتاج مفتاح جيت هاب عشان المشروع يتنشر على حسابك.", "bad"); return; }
    if (!SB) { say("<b>التخزين السحابي متوقف</b>الرفع محتاج مساحة تخزين على حسابك، وهي متقفلة دلوقتي.", "bad"); return; }

    state.running = true;
    $("run").disabled = true;
    $("run").textContent = "شغال…";
    reset();

    var slug = slugOf(state.file.name);
    var title = String(state.file.name || "").replace(/\.zip$/i, "").slice(0, 50) || slug;
    var kind = state.kind;
    var kindLabel = ({ static: "موقع ثابت", web: "تطبيق ويب", python: "برنامج بايثون", flutter: "تطبيق فلاتر" })[kind] || kind;
    var zipInfo = { files: 0, total: 0 };
    var sess = session();
    var zipPath = "";
    var zipUrl = "";
    if (!sess) {
      state.running = false;
      $("run").disabled = false;
      $("run").textContent = "اشتغل";
      say("<b>محتاج تدخل بحسابك الأول</b>الزبيب بيتحفظ في تخزين خاص على حسابك، فافتح اللوحة وسجّل دخولك من  → الحساب والمزامنة، وبعدها ارجع هنا.", "bad");
      return;
    }

    step("zip", "قراءة الزيب", state.file.name);
    readZip(state.file).then(function (out) {
      zipInfo = out;
      stepDone("zip", out.paths.length + " ملف · " + Math.round(out.bytes.length / 1024) + " كيلو" + (out.skipped ? " · اتجاهل " + out.skipped : ""));
      if (out.bytes.length > MAX_BYTES) throw new Error("الزيب كبير (" + Math.round(out.bytes.length / 1048576) + " ميجا) — الحد " + Math.round(MAX_BYTES / 1048576) + " ميجا.");
      var auto = detect(out.paths);
      if (!state.touched) { kind = auto; pickKind(auto); }
      step("upload", "رفع الزيب", "بيروح لتخزين خاص على حسابك — مش للمستودع");
      return storageUpload(sess, slug, out.bytes);
    }).then(function (path) {
      zipPath = path;
      stepDone("upload", "اترفع في مكان خاص");
      step("sign", "رابط مؤقت", "بجهّز رابط موقّع للسيرفر (ساعة واحدة)");
      return signZip(sess, path);
    }).then(function (signed) {
      zipUrl = signed;
      stepDone("sign", "الرابط جاهز");
      step("dispatch", "تشغيل البناء", "ببعت الطلب للسيرفر");
      return api("/actions/workflows/studio-build.yml/dispatches", {
        method: "POST",
        body: { ref: BRANCH, inputs: { slug: slug, kind: kind, title: title, zip_url: zipUrl } }
      });
    }).then(function () {
      stepDone("dispatch", "البناء اشتغل");
      return waitBuild(slug, Date.now() + 15 * 60 * 1000);
    }).then(function (result) {
      var body = result.body || {};
      if (result.failed) {
        stepDone("build-" + (body.step || "بناء"), body.message || "فشل", true);
        $("log").textContent = body.log || body.reason || "";
        say("<b>البناء وقف: " + esc(body.step || "") + "</b>" + esc(body.message || "") +
          (body.reason ? "<br><span style='font-size:11.5px'>السبب: " + esc(String(body.reason).split("\n").slice(-3).join(" ")) + "</span>" : ""), "bad");
        remember({ slug: slug, title: title, kind: kind, kindLabel: kindLabel, url: "", when: new Date().toLocaleString("ar-EG") });
        return null;
      }
      stepDone("build-" + (body.step || "البناء"), body.note || "");
      var url = body.url || (PAGES + slug + "/");
      step("cleanup", "مسح الزيب", "بمسح نسخة الزيب من التخزين");
      step("deploy", "النشر على الموقع", "بجهّز الصفحة على لينك");
      return deploy().then(function () { return sleep(4000); }).then(function () {
        stepDone("deploy", "اللينك جاهز");
        $("url").textContent = url;
        $("open").href = url;
        $("result").classList.add("show");
        say("<b>تم — النتيجة جاهزة</b>" + esc(body.message || "") +
          (body.files ? " · " + body.files + " ملف" : "") + "<br><span style='font-size:11.5px'>لو اللينك لسه مش فاتح، استنى دقيقة وجرّب تاني (جيت هاب بينشر ببطء شوية).</span>", "ok");
        remember({ slug: slug, title: title, kind: kind, kindLabel: kindLabel, url: url, when: new Date().toLocaleString("ar-EG") });
        return null;
      });
    }).catch(function (error) {
      var message = error && error.message ? error.message : String(error);
      var open = Object.keys(stepEls).filter(function (k) { return stepEls[k].className === "run"; })[0];
      if (open) stepDone(open, "وقف هنا", true);
      say("<b>وقفت</b>" + esc(message), "bad");
    }).then(function () {
      // مهم: الزيب يتمسح من التخزين بعد البناء مهما كانت النتيجة
      return dropZip(sess, zipPath).then(function (gone) {
        if (gone) stepDone("cleanup", "الزيب اتمسح من التخزين");
      });
    }).then(function () {
      state.running = false;
      $("run").disabled = false;
      $("run").textContent = "اشتغل";
    });
  }

  /* ---------- الأحداث ---------- */

  $("zip").addEventListener("change", function (event) {
    var file = event.target.files && event.target.files[0];
    if (!file) return;
    if (!/\.zip$/i.test(file.name)) {
      $("zipinfo").className = "file bad";
      $("zipinfo").textContent = "الملف لازم يكون .zip";
      $("run").disabled = true;
      return;
    }
    state.file = file;
    $("zipinfo").className = "file";
    $("zipinfo").textContent = file.name + " · " + Math.round(file.size / 1024) + " كيلو";
    $("run").disabled = false;
    // تحديد النوع مبدئيًا من غير فك الضغط الكامل
    state.file.arrayBuffer().then(function (buffer) {
      if (!window.JSZip) return;
      return window.JSZip.loadAsync(buffer).then(function (zip) {
        var paths = [];
        zip.forEach(function (rel, entry) { if (!entry.dir && !SKIP.test(rel)) paths.push(rel); });
        var kind = detect(paths);
        pickKind(kind);
        $("detect").textContent = "اتحدد لوحده: " + ({ static: "موقع ثابت", web: "تطبيق ويب (npm)", python: "برنامج بايثون", flutter: "تطبيق فلاتر" })[kind] + " · " + paths.length + " ملف — تقدر تغيّره.";
      });
    }).catch(function () {});
  });

  $("drop").addEventListener("dragover", function (event) { event.preventDefault(); $("drop").classList.add("on"); });
  $("drop").addEventListener("dragleave", function () { $("drop").classList.remove("on"); });
  $("drop").addEventListener("drop", function (event) {
    event.preventDefault();
    $("drop").classList.remove("on");
    var file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    if (!file) return;
    var input = $("zip");
    try {
      var dt = new DataTransfer();
      dt.items.add(file);
      input.files = dt.files;
    } catch (e) {}
    state.file = file;
    $("zipinfo").className = "file";
    $("zipinfo").textContent = file.name + " · " + Math.round(file.size / 1024) + " كيلو";
    $("run").disabled = false;
    input.dispatchEvent(new Event("change"));
  });

  $("run").addEventListener("click", run);
  $("again").addEventListener("click", function () {
    state.file = null;
    $("zip").value = "";
    $("zipinfo").textContent = "";
    $("run").disabled = true;
    reset();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  Array.prototype.forEach.call(document.querySelectorAll('#kinds input'), function (input) {
    input.addEventListener("change", function () { state.kind = input.value; state.touched = true; });
  });

  /* التوكن من صف المستخدم — لو موجود بنفتح الصفحة جاهزة، ولو لأ بنسأل عنه */
  loadGhToken().then(function () { if (!token()) needToken(); });
  renderBuilds();
})();
