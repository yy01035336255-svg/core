/* ============================================================
   إعداد واحد للمنظومة — مستر يوسف
   ------------------------------------------------------------
   كل حاجة بتخص مكان التشغيل (اسم المستودع، السيرفر، المسار)
   بتتغيّر من هنا وبس. مفيش أي صفحة بتكتب العنوان بإيدها.

   عشان تنقل المنظومة لسيرفر تاني:
     ١) غيّر host و base تحت.
     ٢) سيب repo فاضي لو السيرفر مش جيت هاب.
     ٣) خلاص — كل اللينكات بتتبني من القيم دي.
   ============================================================ */
(function (root) {
  "use strict";

  var CFG = {
    owner: "yy01035336255-svg",
    repo: "core",
    branch: "main",
    host: "github.io",       // أي دومين تاني: اكتبه هنا
    base: "/core/",          // مسار الموقع على السيرفر (بسلاش في الآخر)
    apiBase: "",             // لو السيرفر فيه API: اكتب الجذر هنا
    paths: {
      hub: "hub/",
      progress: "progress/",
      api: "api/",
      stock: "stock/",
      books: "books/",
      operations: "operations/",
      content: "content/",
      agent: "agent/",
      code: "code/",
      automation: "automation/",
      files: "files/",
      data: "data/",
      dev: "dev/",
      front: "front/",
      export: "export/",
      studio: "studio/",
      ui: "ui/",
      project: "project/"
    }
  };

  CFG.isGithub = CFG.host === "github.io";
  CFG.pagesBase = "https://" + CFG.owner + "." + CFG.host + CFG.base;
  CFG.repoUrl = CFG.repo ? "https://github.com/" + CFG.owner + "/" + CFG.repo : "";
  CFG.repoEdit = function (path) {
    if (!CFG.repo) return "";
    return "https://github.com/" + CFG.owner + "/" + CFG.repo + "/edit/" + CFG.branch + "/" + String(path || "").replace(/^\//, "");
  };

  CFG.path = function (id) { return CFG.paths[id] || (String(id || "").replace(/^\//, "").replace(/\/?$/, "/")); };
  CFG.site = function (id) { return CFG.pagesBase + CFG.path(id); };
  CFG.rel = function (id) { return "../" + CFG.path(id); };

  root.CoreConfig = CFG;

  // توافق مع النسخة القديمة (assets/app.js) — لو موجود بيسيبه زي ما هو
  if (!root.CoreRepo) {
    root.CoreRepo = {
      owner: CFG.owner,
      repo: CFG.repo,
      pagesBase: CFG.pagesBase,
      repoUrl: CFG.repoUrl,
      pagesHost: CFG.owner + "." + CFG.host
    };
  }
})(typeof window !== "undefined" ? window : globalThis);
