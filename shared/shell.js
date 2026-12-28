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

  function ensureConfig(doc) {
    if (root.CoreConfig) return;
    try {
      var tag = doc.createElement("script");
      tag.src = "../shared/config.js?v=1.0.0";
      doc.head.appendChild(tag);
    } catch (e) {}
  }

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

  function mount(options) {
    options = options || {};
    var doc = root.document;
    var site = siteInfo(options);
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
