/* ============================================================
   خريطة المواقع — مستر يوسف
   ------------------------------------------------------------
   ملف واحد فيه كل برنامج: اسمه بالعربي، اسمه بالإنجليزي (بينتهي
   بـ Mr Youssef)، لونه، شكله، ودوره في سطر.
   الهيدر بياخد منه الأيقونة والغلاف، والمركز بياخد منه اللستة.
   ============================================================ */
(function (root) {
  "use strict";

  var SITES = [
    {
      id: "stock", dir: "stock", ar: "المخزون والبيع", en: "Inventory & Sales Mr Youssef",
      role: "بضاعتك وأسعارها وموردينك وهامش ربحك.", color: "#0f6b57", glyph: "box", live: true
    },
    {
      id: "books", dir: "books", ar: "الحسابات", en: "Accounting Mr Youssef",
      role: "فواتير وعملاء وديون وأقساط ومصاريف.", color: "#0e7490", glyph: "receipt", live: true
    },
    {
      id: "operations", dir: "operations", ar: "التشغيل", en: "Operations Mr Youssef",
      role: "مواعيد وقوايم شغل وتوصيل وأجور وتقرير يومي.", color: "#b45309", glyph: "bolt", live: true
    },
    {
      id: "content", dir: "content", ar: "المحتوى", en: "Content Studio Mr Youssef",
      role: "كتابة وعناوين وتقويم نشر وتنظيف نص وملفاتك.", color: "#7c3aed", glyph: "pen", live: true
    },
    {
      id: "agent", dir: "agent", ar: "الإيجنت", en: "AI Agent Mr Youssef",
      role: "بيسألك بالعربي وبينفّذ الشغل لوحده — والمفاتيح بتتعرف لوحدها.", color: "#1d4ed8", glyph: "spark", live: true
    },
    {
      id: "code", dir: "code", ar: "البرمجة", en: "Code Builder Mr Youssef",
      role: "تبني وتجرّب وتنشر أدوات من غير ما تكتب كود.", color: "#4338ca", glyph: "code", live: true
    },
    {
      id: "automation", dir: "automation", ar: "الأتمتة", en: "Automation Mr Youssef",
      role: "حاجات بتشتغل لوحدها وأنت نايم.", color: "#047857", glyph: "gear", live: true
    },
    {
      id: "files", dir: "files", ar: "الملفات", en: "Files & Docs Mr Youssef",
      role: "ترفع ملف وترجعلك نتيجة جاهزة.", color: "#0f766e", glyph: "file", live: true
    },
    {
      id: "data", dir: "data", ar: "البيانات", en: "Data & Backup Mr Youssef",
      role: "بياناتك محفوظة ومرتّبة وممكن ترجّعها في أي وقت.", color: "#475569", glyph: "db", live: true
    },
    {
      id: "dev", dir: "dev", ar: "المطوّر", en: "Dev Studio Mr Youssef",
      role: "مشاريع وAPI وmock وsnippets — كل حاجة من المتصفح.", color: "#0369a1", glyph: "code", live: true
    },
    {
      id: "front", dir: "front", ar: "الباب الواحد", en: "Command Center Mr Youssef",
      role: "تكتب الأمر أو ترفع ملف — وترجع لك النتيجة.", color: "#111827", glyph: "door", live: true
    }
  ];

  var GLYPHS = {
    box: '<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4"/><path d="M12 12v8"/>',
    receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6"/><path d="M9 12h6"/>',
    bolt: '<path d="M13 2 4 14h6l-1 8 9-12h-6z"/>',
    pen: '<path d="M4 20l4-1 10-10-3-3L5 16z"/><path d="M14 6l3 3"/>',
    spark: '<path d="M12 3l2.2 5.3L20 10l-5.8 1.7L12 17l-2.2-5.3L4 10l5.8-1.7z"/>',
    code: '<path d="M9 7l-5 5 5 5"/><path d="M15 7l5 5-5 5"/>',
    gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
    file: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/>',
    db: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/>',
    door: '<path d="M6 3h9v18H6z"/><path d="M15 12h4"/><circle cx="12" cy="12" r="1"/>'
  };

  function siteOf(pathname) {
    var path = String(pathname || "").replace(/\/index\.html?$/, "/");
    for (var i = 0; i < SITES.length; i += 1) {
      var dir = SITES[i].dir;
      if (!dir) continue;
      if (new RegExp("/" + dir + "/?$").test(path)) return SITES[i];
    }
    return null;
  }
  function byId(id) {
    for (var i = 0; i < SITES.length; i += 1) if (SITES[i].id === id) return SITES[i];
    return null;
  }
  function list() { return SITES.slice(); }
  function glyphPath(glyph) { return GLYPHS[glyph] || GLYPHS.box; }

  function iconSvg(site, size) {
    var s = size || 64;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="' + s + '" height="' + s + '">' +
      '<rect width="24" height="24" rx="6" fill="' + site.color + '"/>' +
      '<g fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
      glyphPath(site.glyph) + "</g></svg>";
  }
  function iconDataUri(site) {
    var svg = iconSvg(site, 64);
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  root.CoreSites = {
    list: list,
    byId: byId,
    siteOf: siteOf,
    iconSvg: iconSvg,
    iconDataUri: iconDataUri,
    glyphPath: glyphPath
  };
})(window);
