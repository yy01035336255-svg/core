/* ============================================================
   بناء التطبيقات من شريط الإيجنت — assets/appbuild.js
   ------------------------------------------------------------
   الفعل «ابنِ تطبيق» بيربط الإيجنت بمولّد المواقع الحقيقي اللي في
   قسم برمجة (assets/app.js → CoreTools.defs.make_site)، وبينشر الناتج
   على حساب المستخدم ويرجّع اللينك في نفس الرد.

   قبل كده مكنش فيه فعل بناء في جدول الأفعال، فأمر زي «اعمل أداة وانشرها»
   كان بيتوجّه لفعل تاني (فاتورة) ويرد بـ«محتاج: client · items».
   ============================================================ */
(function (root) {
  "use strict";
  if (!root) return;
  var A = root.PH && root.PH.actions;
  if (!A) return;

  function storeGet(key) {
    try {
      var s = root.CoreBridge && root.CoreBridge.store;
      if (s) return s.get(key, "");
      return root.localStorage ? root.localStorage.getItem(key) : "";
    } catch (error) { return ""; }
  }

  function siteTool() {
    var T = root.CoreTools;
    if (!T || !T.defs || !T.defs.make_site || typeof T.defs.make_site.run !== "function") return null;
    return T.defs.make_site;
  }

  /* البناء والنشر من نفس المسار الحقيقي اللي اللوحة بتستخدمه:
     الموديل من worker/core (بمفتاح المنصة، والفاتورة على صاحبها)،
     والنشر من /cf_publish. كده الشريط بيبني من غير ما يحتاج مفتاح
     موديل في ⚙️ (app.js بيرفض يبني لو مفيش مفتاح في المتصفح). */
  var WORKER = "https://core.yy01035336255.workers.dev";
  var SITE_ACCOUNT = "fbef67374209ddafdb601eae75c3da2a";
  var SITE_SYSTEM = "انت بتكتب مواقع كاملة لمستر يوسف. رجّع ملف HTML واحد بس: <!doctype html> في الأول و</html> في الآخر، وCSS و JavaScript جواه في <style> و <script>، من غير أي ملفات خارجية ومن غير أي مكتبة من CDN ومن غير صور من النت (استخدم إيموجي أو SVG جواه). الموقع عربي RTL، موبايل أولاً، ألوان هادية، وواضح وسريع. من غير أي شرح حوالين الكود ومن غير ```.";

  function sessionToken() {
    try {
      var s = JSON.parse(root.localStorage.getItem("core.auth.session") || "null");
      return (s && s.token) ? String(s.token) : "";
    } catch (error) { return ""; }
  }

  /* ---------- التحقق من اكتمال الصفحة ----------
     الموديل ساعات بيرجّع HTML مقطوع (المخرجات بتقف في نص الوسم)، والباني
     القديم كان بيقبل أي حاجة فيها "<html" — فالنتيجة صفحة تفتح وشكلها تمام
     وزراراتها ميتة. هنا بنرفض الناقص قبل ما يوصل للنشر. */
  function countOf(text, re) {
    var m = String(text).match(re);
    return m ? m.length : 0;
  }

  function htmlProblems(html) {
    var s = String(html || "");
    var problems = [];
    if (s.length < 400) problems.push("الصفحة أقصر من إنها تكون تطبيق");
    if (!/<html[\s>]/i.test(s)) problems.push("مفيش <html>");
    if (!/<\/html>\s*$/i.test(s)) problems.push("مفيش </html> في الآخر — الكلام اتقطع");
    if (countOf(s, /<script\b/gi) !== countOf(s, /<\/script>/gi)) problems.push("<script> مفتوح ومش مقفول");
    if (countOf(s, /<style\b/gi) !== countOf(s, /<\/style>/gi)) problems.push("<style> مفتوح ومش مقفول");
    if (countOf(s, /<body\b/gi) !== countOf(s, /<\/body>/gi)) problems.push("<body> مفتوح ومش مقفول");
    return problems;
  }

  /* معرّض للاختبار من برّه (اختبار المسار الذهبي) — نفس الفحص اللي بيتنفّذ قبل النشر */
  try { root.__agHtmlProblems = htmlProblems; } catch (error) {}

  function assertComplete(html) {
    var problems = htmlProblems(html);
    if (problems.length) throw new Error("صفحة ناقصة: " + problems.join(" · "));
    return html;
  }

  /* نداء واحد بمهلة ٤٥ ثانية — عشان الفعل ما يعلّقش لو الموديل اتأخر */
  function askOnce(brief) {
    var token = sessionToken();
    var headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 45000);
    return fetch(WORKER + "/api/model/generate", {
      method: "POST",
      headers: headers,
      signal: ctrl ? ctrl.signal : undefined,
      body: JSON.stringify({
        prompt: SITE_SYSTEM + "\n\nاعمل التطبيق/الموقع ده كامل:\n" + brief + "\n\nلازم ملف واحد جاهز يفتح في المتصفح على طول، ومحتواه حقيقي وبيشتغل من غير نت.",
        provider: "gemini",
        /* السيرفر بيرجع ٢٠٤٨ توكن لو الطلب مبعتلوش رقم — والتطبيق الكامل
           بيعدّيهم فبيرجع مقطوع في النص. بنطلب السقف (٨١٩٢) صريح. */
        maxTokens: 8192
      })
    }).then(function (r) { return r.json().then(function (d) { return { status: r.status, d: d }; }); })
      .then(function (out) {
        if (!out.d || !out.d.ok) throw new Error((out.d && (out.d.error || out.d.message)) || ("HTTP " + out.status));
        var html = String(out.d.text || "").trim().replace(/^```(?:html)?\s*/i, "").replace(/```\s*$/, "").trim();
        if (html.indexOf("<") > 0) html = html.slice(html.indexOf("<"));
        return assertComplete(html);
      })
      .then(function (html) { clearTimeout(timer); return html; }, function (error) { clearTimeout(timer); throw error; });
  }

  /* ٣ محاولات كحد أقصى — كل محاولة بعد الأولى بتطلب نسخة أقصر عشان
     الصفحة تطلع كاملة، ولو كلهم ناقصين بنفشل بصراحة بدل ما ننشر صفحة ميتة. */
  var SHORTER = "\n\n(اختصر التطبيق لأهم وظيفة واحدة بس، وخلي الصفحة كاملة ومقفولة: لازم تنتهي بـ </html>.)";
  function askSite(brief) {
    var attempt = function (n) {
      var ask = n === 1 ? brief : (brief + SHORTER);
      return askOnce(ask).catch(function (error) {
        if (n >= 3) throw error;
        return attempt(n + 1);
      });
    };
    return attempt(1);
  }

  /* أي وعد خارجي بيتقفل بمهلة — عشان مفيش حاجة تعلّق الشريط */
  function withTimeout(promise, ms, fallback) {
    return new Promise(function (resolve) {
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; resolve(fallback); } }, ms);
      Promise.resolve(promise).then(function (value) {
        if (done) return;
        done = true; clearTimeout(timer); resolve(value);
      }, function () {
        if (done) return;
        done = true; clearTimeout(timer); resolve(fallback);
      });
    });
  }

  /* مين اللي بينده؟ صاحب المنصة ولا عضو؟ (من /api/tokens — me.role) */
  var ownerCache = null;
  function isOwner() {
    if (ownerCache !== null) return Promise.resolve(ownerCache);
    var token = sessionToken();
    if (!token) { ownerCache = false; return Promise.resolve(false); }
    return withTimeout(
      fetch(WORKER + "/api/tokens", { headers: { Authorization: "Bearer " + token }, cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) { return !!(d && d.me && d.me.role === "owner"); })
        .catch(function () { return false; }),
      6000, false
    ).then(function (owner) { ownerCache = !!owner; return ownerCache; });
  }

  /* النشر: CorePath.publish (GitHub Pages على حساب صاحب المنصة) الأول —
     ده المسار اللي بيطلّع لينك من غير ما صاحب المنصة يفتح حاجة.
     لو مفيش توكن GitHub، بنجرّب /cf_publish، ولو ده رفض (عضو) بنقول السبب. */
  function publishViaGitHub(html, slug) {
    var P = root.CorePath;
    if (!P || typeof P.publish !== "function") return Promise.reject(new Error("no_corepath"));
    var token = "";
    try { token = String(P.ghToken() || ""); } catch (error) { token = ""; }
    var ready = token
      ? Promise.resolve(token)
      : withTimeout(
        (root.YC && root.YC.ghToken && root.YC.ghToken.load) ? root.YC.ghToken.load() : Promise.resolve(""),
        6000, ""
      );
    return ready.then(function (tok) {
      if (!tok) return Promise.reject(new Error("no_gh_token"));
      return withTimeout(P.publish(html, slug), 25000, null).then(function (out) {
        if (!out) throw new Error("publish_timeout");
        return out;
      });
    });
  }

  function publishViaWorker(html, slug) {
    var token = sessionToken();
    var headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    return fetch(WORKER + "/cf_publish", {
      method: "POST",
      headers: headers,
      body: JSON.stringify({ name: slug, html: html, account: SITE_ACCOUNT })
    }).then(function (r) { return r.json().then(function (d) { return { status: r.status, d: d }; }); })
      .then(function (out) {
        if (out.status === 401) throw new Error("النشر محتاج تسجيل دخول من ⚙️.");
        if (out.status === 403) throw new Error("owner_only");
        if (!out.d || !out.d.ok) throw new Error("النشر فشل: " + String((out.d && (out.d.hint || out.d.detail || out.d.error)) || ("HTTP " + out.status)).slice(0, 140));
        return String(out.d.url || "");
      });
  }

  function publishSite(html, slug) {
    /* صاحب المنصة: /cf_publish على طول (ده المسار اللي بيشتغل معاه).
       عضو: CorePath.publish الأول (توكن GitHub بتاعه)، وبعده /cf_publish. */
    return isOwner().then(function (owner) {
      if (owner) {
        return publishViaWorker(html, slug).catch(function () {
          return publishViaGitHub(html, slug).then(function (out) { return String((out && out.url) || ""); });
        });
      }
      return publishViaGitHub(html, slug)
        .then(function (out) { return String((out && out.url) || ""); })
        .catch(function () {
          return publishViaWorker(html, slug).catch(function (error) {
            var why = String((error && error.message) || "خطأ");
            if (why === "owner_only") throw new Error("النشر محتاج حساب صاحب المنصة — التطبيق اتبنى بس مش اتنشر من الحساب ده.");
            throw error;
          });
        });
    });
  }

  function slugOf(text) {
    var s = String(text || "").replace(/[^\u0621-\u064Aa-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 28);
    if (s.length < 3) s = "app-" + Date.now().toString(36);
    return s;
  }

  A.register({
    id: "app.build",
    section: "tools",
    sectionName: "بناء التطبيقات",
    title: "بناء تطبيق أو أداة ونشرها",
    desc: "بيبني تطبيق أو أداة كاملة من وصف في سطر، بينشرها على حسابك، وبيرجّع اللينك.",
    example: "اعمل أداة لإدارة المهام وانشرها",
    /* اسم الباراميتر «text» مقصود: محرّك الإيجنت بيملأه بنص الأمر نفسه،
       فالوصف بيوصل من غير ما نحتاج مفتاح موديل أو سؤال زيادة. */
    params: [{ name: "text", type: "string" }],
    /* الوصف بيتاخد من الأمر نفسه: بنشيل أفعال البداية وطلب النشر من الآخر،
       فـ«اعمل أداة لإدارة مهام وانشرها» تبقى وصفها «أداة لإدارة مهام». */
    parse: function (raw) {
      var text = String(raw || "").trim();
      text = text.replace(/^(اعمل|ابني|ابنِ|أنشئ|انشئ|سوّي|جهّز|صمّم|صمم|هات)\s+/, "")
        .replace(/^(لي|لى)\s+/, "")
        .replace(/\s*(و?انشره?ا?|و?انشر|و?طلع\s*لينك|هات\s*اللينك)\s*$/i, "")
        .trim();
      return { brief: text };
    },
    handler: function (p) {
      var brief = String((p && (p.brief || p.text || p.description || p.topic)) || "").trim()
        .replace(/^(اعمل|ابني|ابنِ|أنشئ|انشئ|سوّي|جهّز|صمّم|صمم|هات)\s+/, "")
        .replace(/^(لي|لى)\s+/, "")
        .replace(/\s*(و?انشره?ا?|و?انشر|و?طلع\s*لينك|هات\s*اللينك)\s*$/i, "")
        .trim();
      if (brief.length < 8) {
        return {
          ok: false,
          text: "قوللي التطبيق بيعمل إيه في سطر واحد (ولمين) وأنا أبني وأنشر — مثال: «أداة لإدارة مهام بمواعيد وتذكير»."
        };
      }
      var slug = slugOf(brief);
      return askSite(brief)
        .then(function (html) {
          root.__agSite = { topic: brief, html: html, slug: slug };
          try {
            var b = root.CoreBridge && root.CoreBridge.store;
            if (b) { b.set("core.site.last", html); b.set("core.site.slug", slug); } else { root.localStorage.setItem("core.site.last", html); }
          } catch (error) {}
          return publishSite(html, slug).then(function (url) {
            try {
              var b2 = root.CoreBridge && root.CoreBridge.store;
              if (b2) b2.set("core.site.published", url); else root.localStorage.setItem("core.site.published", url);
            } catch (error) {}
            return { ok: true, text: "بنيت التطبيق ونشرته.\nاللينك: " + url + "\n\nاللينك بيبقى لايف بعد دقيقة أو دقيقتين (جيت هاب بيبني الصفحة). لو فتحته على طول وطلع 404، استنى دقيقة وجرّب تاني.", data: { url: url, brief: brief } };
          }, function (publishError) {
            return {
              ok: true,
              text: "بنيت التطبيق (" + Math.round(html.length / 1024) + " كيلو) بس النشر وقف: " + String((publishError && publishError.message) || "خطأ"),
              data: { brief: brief }
            };
          });
        })
        .catch(function (error) {
          return { ok: false, text: "البناء فشل — " + String((error && error.message) || "خطأ") + "\nمفيش أي حاجة اتنشرت. جرّب تكتب الوصف أقصر أو أبسط، أو جرّب تاني." };
        });
    }
  });

  /* الشريط ما يفضلش «بيكتب» للأبد:
     المحرّك (assets/agent.js) بيعمل نداء توجيه للموديل من غير مهلة، ولو علّق
     الشريط بيفضل مفتوح. بنلف CoreAgent.run بمهلة ٤٥ ثانية، ولو عدّت بننفّذ
     فعل البناء مباشرة لو الأمر بيطلب بناء، وإلا بنقول للمستخدم بصراحة. */
  var ENGINE_MS = 45000;

  function directBuild(text) {
    var raw = String(text || "");
    if (!/أداة|تطبيق|برنامج|موقع|صفحة/i.test(raw)) return null;
    if (!/اعمل|ابني|ابنِ|أنشئ|انشئ|سوّي|جهّز|صمّم|صمم/i.test(raw)) return null;
    return A.run("app.build", { text: raw });
  }

  function wrapEngine() {
    var C = root.CoreAgent;
    if (!C || typeof C.run !== "function" || C.__deadlined) return;
    var original = C.run;
    C.run = function (text) {
      return new Promise(function (resolve) {
        var done = false;
        var timer = setTimeout(function () {
          if (done) return;
          done = true;
          var fallback = directBuild(text);
          if (fallback && typeof fallback.then === "function") {
            fallback.then(function (res) {
              resolve({ entry: { ok: !!(res && res.ok), text: String((res && res.text) || ""), link: String((res && res.data && res.data.url) || "") } });
            }, function () {
              resolve({ entry: { ok: false, text: "المحرّك اتأخر في الرد — جرّب تكتب الأمر تاني." } });
            });
            return;
          }
          resolve({ entry: { ok: false, text: "المحرّك اتأخر في الرد — جرّب تكتب الأمر تاني، أو استخدم تاب 🧠 الأوركستراتور." } });
        }, ENGINE_MS);
        Promise.resolve(original.call(C, text)).then(function (value) {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve(value);
        }, function (error) {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve({ entry: { ok: false, text: "المحرّك وقع: " + String((error && error.message) || "خطأ") } });
        });
      });
    };
    C.__deadlined = true;
  }

  /* سؤال واحد مفهوم بدل «محتاج: client · items»:
     بنود الفاتورة بقت اختيارية في التعريف، والـhandler نفسه بيقول
     «محتاج بنود الفاتورة — مثال: سكر 2 × 30» بالعربي. */
  try { wrapEngine(); } catch (error) {}
  /* لو المحرّك اتحمّل بعد الملف ده، بنلفّه أول ما يظهر */
  try { root.addEventListener("load", function () { try { wrapEngine(); } catch (error) {} }); } catch (error) {}

  try {
    var invoice = A.get("invoices.create");
    if (invoice && invoice.params) {
      invoice.params.forEach(function (param) {
        if (param && param.name === "items") param.required = false;
      });
    }
  } catch (error) {}
  /* ---------- زرار «ابنيه وانشره» في المحادثة ----------
     المحادثة العادية (الموديل) بترد على أمر البناء بكود وبتقول للمستخدم
     ارفعه بنفسه — وده مش المسار. بنحط في الرد زرار واحد بيحوّل الطلب
     للإيجنت (app.build) اللي بيبني وينشر ويرجّع اللينك. */
  var BUILD_WORDS = /أداة|تطبيق|برنامج|موقع|صفحة/;
  var BUILD_VERBS = /اعمل|ابني|ابنِ|أنشئ|انشئ|سوّي|جهّز|صمّم|صمم/;

  function isBuildRequest(text) {
    var t = String(text || "");
    return BUILD_WORDS.test(t) && BUILD_VERBS.test(t);
  }

  function linkifyLine(line) {
    var p = document.createElement("p");
    var m = String(line).match(/https?:\/\/\S+/);
    if (!m) { p.textContent = line; return p; }
    var before = line.slice(0, m.index);
    var after = line.slice(m.index + m[0].length);
    if (before) p.appendChild(document.createTextNode(before));
    var a = document.createElement("a");
    a.href = m[0]; a.target = "_blank"; a.rel = "noopener"; a.textContent = m[0];
    p.appendChild(a);
    if (after) p.appendChild(document.createTextNode(after));
    return p;
  }

  function showBuildResult(container, res) {
    var text = String((res && res.text) || "مفيش رد من البناء.");
    var box = document.createElement("div");
    box.className = "bubble";
    box.style.marginTop = "8px";
    text.split("\n").forEach(function (line) {
      if (line.trim()) box.appendChild(linkifyLine(line));
    });
    container.appendChild(box);
  }

  var chatWired = false;
  function installChatBuildButton() {
    if (chatWired) return;
    var answer = document.getElementById("answer");
    var run = document.getElementById("run");
    var prompt = document.getElementById("prompt");
    if (!answer || !run || !prompt) return;
    chatWired = true;

    var pendingBuild = "";
    var pendingAt = 0;

    /* الزرار بيتحط في رد المحادثة لو جه؛ ولو المحادثة وقعت أو مردّتش
       (مفتاح موديل ناقص مثلاً) بيتحط تحت رسالة المستخدم نفسها بعد ٤ ثواني —
       عشان الطلب ما يضيعش والمسار يفضل متاح. */
    function attachButton() {
      if (!pendingBuild) return;
      var rows = answer.querySelectorAll(".msg.bot, .msg.me");
      if (!rows.length) return;
      var last = rows[rows.length - 1];
      if (last.getAttribute("data-build-btn")) return;
      if (last.className.indexOf("me") !== -1 && Date.now() - pendingAt < 4000) return;
      last.setAttribute("data-build-btn", "1");
      var text = pendingBuild;
      pendingBuild = "";
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ghost small";
      btn.style.marginTop = "8px";
      btn.textContent = "ابنيه وانشره";
      btn.addEventListener("click", function () {
        btn.disabled = true;
        btn.textContent = "بيبني وينشر…";
        var done = function (res) {
          btn.textContent = (res && res.ok) ? "اتبنى واتنشر ✓" : "البناء فشل";
          showBuildResult(last, res);
        };
        var failed = function (error) {
          btn.textContent = "البناء فشل";
          showBuildResult(last, { ok: false, text: "البناء فشل — " + String((error && error.message) || "خطأ") });
        };
        try {
          Promise.resolve(A.run("app.build", { text: text })).then(done, failed);
        } catch (error) { failed(error); }
      });
      last.appendChild(btn);
    }

    var remember = function () {
      var t = String(prompt.value || "");
      if (!isBuildRequest(t)) return;
      pendingBuild = t;
      pendingAt = Date.now();
      setTimeout(attachButton, 4200);
    };
    run.addEventListener("click", remember, true);
    prompt.addEventListener("keydown", function (event) {
      if (event.key === "Enter" && !event.shiftKey) remember();
    }, true);

    if (typeof MutationObserver !== "undefined") {
      new MutationObserver(attachButton).observe(answer, { childList: true, subtree: false });
    }
  }

  try { installChatBuildButton(); } catch (error) {}
  try { root.addEventListener("load", function () { try { installChatBuildButton(); } catch (error) {} }); } catch (error) {}
  try { setTimeout(function () { try { installChatBuildButton(); } catch (error) {} }, 1200); } catch (error) {}

})(typeof window !== "undefined" ? window : null);
