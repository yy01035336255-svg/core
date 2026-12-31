/* ============================================================
   هيكل التطبيق الموحّد — مستر يوسف
   ------------------------------------------------------------
   أي أداة مستقلة بتستدعي:
     CoreShell.mount({ name: "التصدير", logo: "../shared/logo.svg" })
   فبيحصل الآتي:
   ١) هيدر فيه الشعار واسم الأداة («‹الأداة› مستر يوسف») وحالة الدخول ولينك المركز.
   ٢) بوابة الدخول الموحّد — والمحتوى مايظهرش قبل ما الدخول ينجح.
   ============================================================ */
(function (root) {
  "use strict";

  /* ---------- الإعداد الموحّد ----------
     ملف واحد (shared/config.js) فيه السيرفر والمسار واسم المستودع.
     أي لينك جوه الشريط بيتحسب منه، فالنقل لسيرفر تاني = تعديل ملف واحد.
  ------------------------------------- */

  /* اسم الصفحة في الهيدر: على الموبايل بنعرض اسم البرنامج بس
     (اللاحقة «Mr Youssef» بتتشال بالـCSS عشان الاسم ما يتقصّش). */
  function nameParts(full) {
    var s = String(full || "");
    var m = s.match(/^(.*?)\s*(Mr Youssef)$/i);
    if (m && m[1]) return { site: m[1], suffix: m[2] };
    return { site: s, suffix: "" };
  }


  /* ---------- فحص النسخة عند الفتح ----------
     GitHub Pages بيخدم كل الملفات بـcache-control: max-age=600،
     فالمتصفح ممكن يفضل على HTML قديم ١٠ دقايق بعد أي نشر.
     بنقارن رقم النسخة اللي شفناها آخر مرة بـversion.json (no-store)،
     ولو اتغيّر بنعيد التحميل مرة واحدة بـ?v=<build>.
  ------------------------------------------- */
  var BUILD_KEY = "core.build.seen";
  function versionGuard() {
    try {
      if (!root.fetch) return;
      root.fetch("../version.json", { cache: "no-store" }).then(function (r) {
        return r.ok ? r.json() : null;
      }).then(function (j) {
        var v = String((j && j.version) || "").trim();
        if (!v) return;
        var seen = "";
        try { seen = root.localStorage.getItem(BUILD_KEY) || ""; } catch (e) { return; }
        if (!seen) { try { root.localStorage.setItem(BUILD_KEY, v); } catch (e) {} return; }
        if (seen === v) return;
        try { root.localStorage.setItem(BUILD_KEY, v); } catch (e) {}
        var guard = "core.build.reloaded." + v;
        try { if (root.sessionStorage.getItem(guard)) return; root.sessionStorage.setItem(guard, "1"); } catch (e) {}
        try {
          var u = new root.URL(root.location.href);
          u.searchParams.set("v", v);
          root.location.replace(u.toString());
        } catch (e) {}
      }).catch(function () {});
    } catch (e) {}
  }
  try { versionGuard(); } catch (e) {}
  /* التاب المفتوح: بنعيد الفحص لما الصفحة تبقى ظاهرة (رجع من الخلفية)،
     وكل ٥ دقايق وهي ظاهرة — عشان النسخة الجديدة توصل من غير ما المستخدم يعمل حاجة. */
  try {
    if (root.document && root.document.addEventListener) {
      root.document.addEventListener("visibilitychange", function () {
        if (root.document.visibilityState === "visible") { try { versionGuard(); } catch (e) {} }
      });
      root.setInterval(function () {
        if (root.document.visibilityState === "visible") { try { versionGuard(); } catch (e) {} }
      }, 300000);
    }
  } catch (e) {}


  /* ---------- تسجيل عامل الخدمة لكل الصفحات ----------
     صفحات الأقسام مكانتش بتسجله، فكانت بتقع على كاش المتصفح (١٠ دقايق)
     بدل ما تعدي على الـSW اللي بيجيب الصفحة من الشبكة بـno-store.
  ------------------------------------------------ */
  function registerSW() {
    try {
      if (!root.navigator || !("serviceWorker" in root.navigator)) return;
      var me = (root.document && root.document.currentScript && root.document.currentScript.src) || "";
      var base = String(me).replace(/shared\/shell\.js.*$/, "");
      if (!base) return;
      root.navigator.serviceWorker.register(base + "sw.js", { scope: base }).catch(function () {});
    } catch (e) {}
  }
  try { registerSW(); } catch (e) {}

  function ensureConfig(doc) {
    if (root.CoreConfig) return;
    try {
      var tag = doc.createElement("script");
      tag.src = "../shared/config.js?v=1.0.0";
      doc.head.appendChild(tag);
    } catch (e) {}
  }

  /* ---------- الإيجنت العائم في كل الصفحات ----------
     نفس الشريط اللي جوه اللوحة، في أي صفحة مستقلة كمان.
     مفيش محرّك تاني هنا: الأمر بيتسجّل وبيتحوّل للوحة اللي بتنفّذه،
     فالإيجنت يفضل نسخة واحدة والأدوات كلها معاه.
  ------------------------------------------------ */
  function ensureAgentBar(doc) {
    try {
      if (doc.getElementById("ph-orb-wrap")) return;
      if (doc.querySelector('script[src*="agentbar.js"]')) return;
      var tag = doc.createElement("script");
      tag.src = "../assets/agentbar.js?v=1.0.1";
      tag.defer = true;
      doc.head.appendChild(tag);
    } catch (e) {}
  }
  try {
    /* بنستنى نهاية التحليل قبل ما نحقن الشريط: الباكنج بيحط وسم agentbar.js
       في آخر كل صفحة، وساعتها الفحص بيلاقيه ومايتحمّلش مرتين. زمان كنا بنحقن
       وقت التحليل فالصفحة كانت بتطلب agentbar.js بنسختين وتنفّذه مرتين. */
    if (root.document) {
      if (root.document.readyState === "loading") {
        root.document.addEventListener("DOMContentLoaded", function () { ensureAgentBar(root.document); });
      } else {
        ensureAgentBar(root.document);
      }
    }
  } catch (e) {}

  function linkTo(id, fallback) {
    var cfg = root.CoreConfig;
    if (cfg && typeof cfg.rel === "function") {
      try { return cfg.rel(id); } catch (e) {}
    }
    return fallback;
  }

  function brandName(name) {
    var clean = String(name || "").trim()
      .replace(/\s*مستر يوسف\s*$/, "")
      .replace(/\s*Mr Youssef\s*$/i, "")
      .trim();
    if (!clean) return "Mr Youssef";
    return clean + " Mr Youssef";
  }

  function siteInfo(options) {
    if (options.site) return options.site;
    if (root.CoreSites && root.CoreSites.siteOf) {
      try { return root.CoreSites.siteOf(root.location.pathname); } catch (e) { return null; }
    }
    return null;
  }

  function applyIcon(doc, site, logo) {
    var href = site && root.CoreSites ? root.CoreSites.iconDataUri(site) : logo;
    var link = doc.querySelector('link[rel="icon"]');
    if (!link) {
      link = doc.createElement("link");
      link.rel = "icon";
      doc.head.appendChild(link);
    }
    link.href = href;
  }

  function insertCover(doc, site, logo) {
    if (!site || !root.CoreSites) return;
    var wrap = doc.createElement("div");
    wrap.className = "my-cover";
    wrap.style.setProperty("--cover-color", site.color);
    wrap.innerHTML =
      '<div class="my-cover__mark">' +
      '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><g fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
      root.CoreSites.glyphPath(site.glyph) + "</g></svg></div>" +
      '<div class="my-cover__text"><b>' + site.en + "</b><span>" + site.role + "</span></div>";
    var header = doc.querySelector(".my-shell");
    if (header && header.parentNode) header.parentNode.insertBefore(wrap, header.nextSibling);
    else doc.body.insertBefore(wrap, doc.body.firstChild);
  }

  /* حارس الدور: لو الشاشة مش من دور اللي داخل، بنعرض «مش مسموح» بدل الصفحة.
     الحماية الحقيقية على السيرفر — ده بيمنع الوصول من لينك مباشر كمان. */
  function blockedByRole(options, site) {
    var roles = root.CoreRoles;
    if (!roles || !roles.can) return false;
    var screen = String((options && options.screen) || (site && site.id) || "");
    if (!screen || roles.can(screen)) return false;
    roles.blocked(root.document.body, screen);
    return true;
  }

  /* صفحات البرامج مش كلها بتحمّل roles.js — بنحمّله هنا لو ناقص، وبعدها
     بنعيد الفحص. مش بنستنى التحميل عشان الصفحة ماتعلقش لو الملف وقع. */
  function ensureRoles(doc, after) {
    if (root.CoreRoles) { after(); return; }
    var tag = doc.createElement("script");
    tag.src = "../shared/roles.js";
    tag.onload = function () { if (root.CoreRoles) after(); };
    tag.onerror = function () {};
    doc.head.appendChild(tag);
  }

  function mount(options) {
    options = options || {};
    var doc = root.document;
    var site = siteInfo(options);
    if (root.CoreRoles) {
      if (blockedByRole(options, site)) return Promise.resolve(null);
    } else {
      ensureRoles(doc, function () { blockedByRole(options, site); });
    }
    var fullName = brandName(options.name || (site ? site.ar : ""));
    var logo = options.logo || "../shared/logo.svg";
    var hub = options.hub || linkTo("hub", "../hub/");
    ensureConfig(doc);

    doc.documentElement.classList.add("my-pending");
    try { doc.title = fullName; } catch (e) {}
    var boot = function () {
      var info = siteInfo(options);
      applyIcon(doc, info, logo);
      insertCover(doc, info, logo);
    };
    if (root.CoreSites) boot();
    else {
      var tag = doc.createElement("script");
      tag.src = "../shared/sites.js?v=1.0.3";
      tag.onload = boot;
      tag.onerror = boot;
      doc.head.appendChild(tag);
    }

    var header = doc.createElement("header");
    header.className = "my-shell";
    header.innerHTML = [
      '<div class="my-shell__brand">',
      '<img class="my-shell__logo" src="' + logo + '" alt="">',
      '<h1 class="my-shell__name">' + nameParts(fullName).site + ' <span class="my-shell__suffix">' + nameParts(fullName).suffix + '</span></h1>',
      '</div>',
      '<div class="my-shell__side">',
      '<span class="my-shell__who" id="my-who"></span>',
      '<a class="my-shell__link" href="' + hub + '">المركز</a>',
      '<a class="my-shell__link" href="' + linkTo("progress", "../progress/") + '">المتابعة</a>',
      '<a class="my-shell__link" href="' + linkTo("api", "../api/") + '">APIs</a>',
      '<button class="my-shell__link" type="button" id="my-out" style="background:transparent;cursor:pointer">خروج</button>',
      '</div>'
    ].join("");
    doc.body.insertBefore(header, doc.body.firstChild);

    doc.getElementById("my-out").addEventListener("click", function () {
      root.CoreAuth.signOut();
      root.location.reload();
    });

    var ready = root.CoreAuth.gate({ appName: fullName, logo: logo });
    ready.then(function (user) {
      // المستخدم اللي داخل بالفعل: البوابة مش بتترسم، فلازم نشيل حجب المحتوى هنا
      doc.documentElement.classList.remove("my-pending");
      var who = doc.getElementById("my-who");
      if (!who) return;
      // الهيدر بيعرض اسم المنصة بس — إيميل الحساب مبيظهرش للمستخدم
      who.hidden = true;
      who.textContent = "";
      if (options.onReady) options.onReady(user);
    });
    return ready;
  }

  /* ---------- طبقة القدرات (Skills) ----------
     أي أداة جديدة بتسجّل نفسها من غير ما نلمس أي ملف تاني:
       CoreSkills.register({ id:"pdf", name:"PDF", icon:"📄", href:"../export/", group:"محتوى" })
     والمركز (hub) بيقرا القايمة دي ويعرضها.
  --------------------------------------------- */
  var registry = [];
  function register(skill) {
    if (!skill || !skill.id) return false;
    var existing = registry.findIndex(function (item) { return item.id === skill.id; });
    if (existing >= 0) registry[existing] = skill; else registry.push(skill);
    return true;
  }
  function list(group) {
    return registry.filter(function (item) { return !group || item.group === group; });
  }
  root.CoreSkills = { register: register, list: list, all: function () { return registry.slice(); } };

  root.CoreShell = { version: "1.0.0", mount: mount, brandName: brandName, skills: root.CoreSkills };
})(typeof window !== "undefined" ? window : globalThis);
