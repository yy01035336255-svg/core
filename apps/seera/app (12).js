/* ============================================================
   سيرتي — سيرة ذاتية عربية: نموذج + معاينة A4 + PDF + نسخة نصية
   كل حاجة محفوظة على الجهاز (localStorage).
   ============================================================ */
(function () {
  "use strict";
  var KEY = "seera.v1";
  var $ = function (id) { return document.getElementById(id); };
  var el = function (t, c, x) { var n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };

  var EMPTY = {
    name: "", title: "", phone: "", email: "", city: "", link: "", summary: "",
    exp: [], edu: [], skills: [], langs: [], proj: [], certs: [],
    template: "classic", accent: "#111111"
  };
  var CV = load();

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return JSON.parse(JSON.stringify(EMPTY));
      var d = JSON.parse(raw);
      return Object.assign(JSON.parse(JSON.stringify(EMPTY)), d);
    } catch (e) { return JSON.parse(JSON.stringify(EMPTY)); }
  }
  var saveT = null;
  function save(now) {
    clearTimeout(saveT);
    var run = function () {
      try { localStorage.setItem(KEY, JSON.stringify(CV)); } catch (e) { toast("مساحة الجهاز اتملّت"); }
    };
    if (now) run(); else saveT = setTimeout(run, 350);
  }

  var toastT = null;
  function toast(m) {
    var t = $("toast"); t.textContent = m; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, 2400);
  }

  /* ---------------- تابات ---------------- */
  function show(v) {
    Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (b) {
      b.classList.toggle("on", b.dataset.view === v);
    });
    Array.prototype.forEach.call(document.querySelectorAll(".view"), function (s) {
      s.classList.toggle("on", s.id === "view-" + v);
    });
    if (v === "preview") renderSheet();
    window.scrollTo(0, 0);
  }

  /* ---------------- الحقول البسيطة ---------------- */
  function bindFields() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-k]"), function (inp) {
      inp.value = CV[inp.dataset.k] || "";
      inp.addEventListener("input", function () {
        CV[inp.dataset.k] = inp.value;
        save(); updateFill(); if ($("view-preview").classList.contains("on")) renderSheet();
      });
    });
    $("template").value = CV.template;
    $("accent").value = CV.accent;
    $("template").addEventListener("change", function () {
      CV.template = $("template").value; save(); renderSheet();
    });
    $("accent").addEventListener("change", function () {
      CV.accent = $("accent").value; save(); renderSheet();
    });
  }

  function updateFill() {
    var keys = ["name", "title", "phone", "email", "city", "summary"];
    var score = keys.filter(function (k) { return (CV[k] || "").trim(); }).length;
    if (CV.exp.length) score += 2;
    if (CV.edu.length) score += 1;
    if (CV.skills.length) score += 2;
    if (CV.langs.length) score += 1;
    var pct = Math.min(100, Math.round(score / 12 * 100));
    $("fillPct").textContent = pct + "%";
  }

  /* ---------------- قوائم الخبرات والمهارات ---------------- */
  var SPECS = {
    exp: {
      box: "expList", title: "خبرة",
      fields: [
        { k: "role", ph: "المسمى الوظيفي", w: "half" },
        { k: "org", ph: "الشركة / المكان", w: "half" },
        { k: "from", ph: "من (2024)", w: "half" },
        { k: "to", ph: "إلى (الآن)", w: "half" },
        { k: "details", ph: "إيه اللي عملته — كل سطر نقطة", w: "full", area: true }
      ]
    },
    proj: {
      box: "projList", title: "مشروع",
      fields: [
        { k: "name", ph: "اسم المشروع", w: "half" },
        { k: "link", ph: "لينك (اختياري)", w: "half" },
        { k: "desc", ph: "وصف في سطر", w: "full" }
      ]
    },
    certs: {
      box: "certList", title: "شهادة",
      fields: [
        { k: "name", ph: "اسم الشهادة", w: "half" },
        { k: "org", ph: "الجهة", w: "half" },
        { k: "year", ph: "السنة", w: "half" }
      ]
    },
    edu: {
      box: "eduList", title: "مؤهل",
      fields: [
        { k: "degree", ph: "المؤهل (بكالوريوس…)", w: "half" },
        { k: "org", ph: "الجامعة / المدرسة", w: "half" },
        { k: "from", ph: "من", w: "half" },
        { k: "to", ph: "إلى", w: "half" },
        { k: "grade", ph: "التقدير (اختياري)", w: "full" }
      ]
    },
    langs: {
      box: "langList", title: "لغة",
      fields: [
        { k: "name", ph: "اللغة", w: "half" },
        { k: "level", ph: "المستوى (ممتاز / جيد / مبتدئ)", w: "half" }
      ]
    },
    skills: {
      box: "skillList", title: "مهارة",
      fields: [
        { k: "name", ph: "المهارة (JavaScript · صيانة موبايل…)", w: "half" },
        { k: "level", ph: "المستوى", w: "half", select: [["5", "خبير"], ["4", "قوي"], ["3", "كويس"], ["2", "أساسي"]] }
      ]
    }
  };

  function renderList(kind) {
    var spec = SPECS[kind];
    var box = $(spec.box);
    box.innerHTML = "";
    if (!CV[kind].length) {
      box.appendChild(el("p", "empty", "مفيش " + spec.title + " لسه — اضغط + " + spec.title));
      return;
    }
    CV[kind].forEach(function (row, i) {
      var wrap = el("div", "entry");
      var head = el("div", "e-h");
      head.appendChild(el("b", null, spec.title + " " + (i + 1)));
      var rm = el("button", "rm", "×");
      rm.type = "button"; rm.title = "احذف";
      rm.addEventListener("click", function () {
        CV[kind].splice(i, 1); save(true); renderList(kind); renderSheet(); updateFill();
      });
      head.appendChild(rm);
      wrap.appendChild(head);

      var grid = el("div", "row2");
      spec.fields.forEach(function (f) {
        var lab = el("label", "fld");
        if (f.w === "full") lab.style.gridColumn = "1 / -1";
        lab.appendChild(el("span", null, f.ph));
        var inp;
        if (f.select) {
          inp = document.createElement("select");
          f.select.forEach(function (o) { inp.appendChild(new Option(o[1], o[0])); });
          inp.value = row[f.k] || "4";
        } else {
          inp = f.area ? document.createElement("textarea") : document.createElement("input");
          if (f.area) inp.rows = 3;
          inp.value = row[f.k] || "";
          inp.placeholder = f.ph;
        }
        inp.addEventListener("input", function () {
          row[f.k] = inp.value; save(); if ($("view-preview").classList.contains("on")) renderSheet();
        });
        inp.addEventListener("change", function () {
          row[f.k] = inp.value; save(); if ($("view-preview").classList.contains("on")) renderSheet();
        });
        lab.appendChild(inp);
        grid.appendChild(lab);
      });
      wrap.appendChild(grid);
      box.appendChild(wrap);
    });
  }

  function addRow(kind) {
    var blank = {};
    SPECS[kind].fields.forEach(function (f) { blank[f.k] = f.select ? "4" : ""; });
    CV[kind].push(blank);
    save(true); renderList(kind); updateFill();
  }

  /* ---------------- رسم الورقة ---------------- */
  function contactNodes(parent) {
    var box = el("div", "cv-contact");
    [CV.phone, CV.email, CV.city, CV.link].forEach(function (v) {
      if (v && v.trim()) box.appendChild(el("div", null, v.trim()));
    });
    parent.appendChild(box);
  }
  function dots(level) {
    var d = el("span", "dots");
    for (var i = 1; i <= 5; i++) {
      var s = el("i", i <= (parseInt(level, 10) || 0) ? "on" : "");
      d.appendChild(s);
    }
    return d;
  }
  function section(title, nodes) {
    if (!nodes.length) return null;
    var frag = document.createDocumentFragment();
    frag.appendChild(el("h4", null, title));
    nodes.forEach(function (n) { frag.appendChild(n); });
    return frag;
  }

  function buildSections() {
    var out = [];
    if ((CV.summary || "").trim()) {
      var p = el("p", "sum", CV.summary.trim());
      out.push(section("نبذة", [p]));
    }
    if (CV.exp.length) {
      var jobs = CV.exp.filter(function (j) { return (j.role || j.org); }).map(function (j) {
        var box = el("div", "job");
        var top = el("div", "jt");
        top.appendChild(el("span", "role", j.role || "—"));
        var when = [j.from, j.to].filter(Boolean).join(" – ");
        if (when) top.appendChild(el("span", "when", when));
        box.appendChild(top);
        if (j.org) box.appendChild(el("div", "org", j.org));
        var lines = (j.details || "").split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
        if (lines.length) {
          var ul = document.createElement("ul");
          lines.forEach(function (l) { ul.appendChild(el("li", null, l.replace(/^[-•]\s*/, ""))); });
          box.appendChild(ul);
        }
        return box;
      });
      out.push(section("الخبرة", jobs));
    }
    if (CV.proj.length) {
      var prj = CV.proj.filter(function (p) { return (p.name || p.desc); }).map(function (p) {
        var box = el("div", "job");
        var top = el("div", "jt");
        top.appendChild(el("span", "role", p.name || "مشروع"));
        if (p.link) top.appendChild(el("span", "when", p.link));
        box.appendChild(top);
        if (p.desc) box.appendChild(el("p", null, p.desc));
        return box;
      });
      out.push(section("مشاريع", prj));
    }
    if (CV.edu.length) {
      var ed = CV.edu.filter(function (e) { return (e.degree || e.org); }).map(function (e) {
        var box = el("div", "job");
        var top = el("div", "jt");
        top.appendChild(el("span", "role", e.degree || "—"));
        var when = [e.from, e.to].filter(Boolean).join(" – ");
        if (when) top.appendChild(el("span", "when", when));
        box.appendChild(top);
        if (e.org) box.appendChild(el("div", "org", e.org + (e.grade ? " · " + e.grade : "")));
        return box;
      });
      out.push(section("التعليم", ed));
    }
    if (CV.skills.length) {
      var tg = el("div", "tags");
      CV.skills.filter(function (s) { return s.name; }).forEach(function (s) {
        var t = el("span", "tag", s.name);
        t.appendChild(dots(s.level));
        tg.appendChild(t);
      });
      out.push(section("المهارات", [tg]));
    }
    if (CV.langs.length) {
      var lg = el("div", "tags");
      CV.langs.filter(function (l) { return l.name; }).forEach(function (l) {
        lg.appendChild(el("span", "tag", l.name + (l.level ? " — " + l.level : "")));
      });
      out.push(section("اللغات", [lg]));
    }
    if (CV.certs.length) {
      var cr = CV.certs.filter(function (c) { return c.name; }).map(function (c) {
        var p = el("p", null, "• " + c.name + (c.org ? " — " + c.org : "") + (c.year ? " (" + c.year + ")" : ""));
        return p;
      });
      out.push(section("شهادات ودورات", cr));
    }
    return out;
  }

  function renderSheet() {
    var sheet = $("cvSheet");
    sheet.className = "sheet " + (CV.template || "classic");
    sheet.style.setProperty("--ac", CV.accent || "#111");
    sheet.innerHTML = "";
    var sections = buildSections();

    if (CV.template === "side") {
      var aside = el("div", "aside");
      aside.appendChild(el("div", "cv-name", CV.name || "اسمك"));
      aside.appendChild(el("div", "cv-title", CV.title || ""));
      contactNodes(aside);
      var main = el("div", "main");
      sections.forEach(function (s) { if (s) main.appendChild(s); });
      sheet.appendChild(main);
      sheet.appendChild(aside);
      return;
    }

    var head = el("header");
    head.appendChild(el("div", "cv-name", CV.name || "اسمك"));
    if (CV.title) head.appendChild(el("div", "cv-title", CV.title));
    contactNodes(head);
    sheet.appendChild(head);
    sections.forEach(function (s) { if (s) sheet.appendChild(s); });
    fitSheet();
  }

  /* تصغير الورقة عشان تبان كاملة على الموبايل */
  function fitSheet() {
    var sheet = $("cvSheet");
    if (!sheet) return;
    var wrap = sheet.parentElement;
    var avail = Math.max(240, wrap.clientWidth - 20);
    var w = sheet.offsetWidth || 794;
    var scale = Math.min(1, avail / w);
    sheet.style.transform = "scale(" + scale + ")";
    sheet.style.marginBottom = "-" + Math.round((1 - scale) * sheet.offsetHeight) + "px";
    wrap.style.height = Math.round(sheet.offsetHeight * scale) + "px";
    wrap.style.overflow = "hidden";
  }

  window.addEventListener("resize", function () { fitSheet(); });

  /* ---------------- ATS + PDF ---------------- */
  function atsText() {
    var L = [];
    L.push(CV.name || "");
    if (CV.title) L.push(CV.title);
    L.push([CV.phone, CV.email, CV.city, CV.link].filter(Boolean).join(" | "));
    L.push("");
    if (CV.summary) { L.push("نبذة"); L.push(CV.summary); L.push(""); }
    if (CV.exp.length) {
      L.push("الخبرة");
      CV.exp.forEach(function (j) {
        L.push((j.role || "") + (j.org ? " — " + j.org : "") + (j.from || j.to ? " (" + [j.from, j.to].filter(Boolean).join(" - ") + ")" : ""));
        (j.details || "").split("\n").filter(Boolean).forEach(function (d) { L.push("- " + d.replace(/^[-•]\s*/, "")); });
      });
      L.push("");
    }
    if (CV.proj.length) {
      L.push("مشاريع");
      CV.proj.forEach(function (p) { L.push((p.name || "") + (p.desc ? ": " + p.desc : "") + (p.link ? " — " + p.link : "")); });
      L.push("");
    }
    if (CV.edu.length) {
      L.push("التعليم");
      CV.edu.forEach(function (e) {
        L.push((e.degree || "") + (e.org ? " — " + e.org : "") + (e.from || e.to ? " (" + [e.from, e.to].filter(Boolean).join(" - ") + ")" : "") + (e.grade ? " · " + e.grade : ""));
      });
      L.push("");
    }
    if (CV.skills.length) {
      L.push("المهارات");
      L.push(CV.skills.filter(function (s) { return s.name; }).map(function (s) { return s.name; }).join(" · "));
      L.push("");
    }
    if (CV.langs.length) {
      L.push("اللغات");
      L.push(CV.langs.filter(function (l) { return l.name; }).map(function (l) { return l.name + (l.level ? " (" + l.level + ")" : ""); }).join(" · "));
      L.push("");
    }
    if (CV.certs.length) {
      L.push("شهادات");
      CV.certs.forEach(function (c) { L.push("- " + c.name + (c.org ? " — " + c.org : "") + (c.year ? " " + c.year : "")); });
    }
    return L.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }

  function download(name, text, mime) {
    var b = new Blob([text], { type: mime || "text/plain;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(b); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  }

  function exportJson() {
    download("seera-" + (CV.name || "cv").replace(/\s+/g, "-") + ".json", JSON.stringify(CV, null, 2), "application/json");
    toast("نزلت نسخة JSON");
  }
  function importJson(file) {
    var r = new FileReader();
    r.onload = function () {
      try {
        var d = JSON.parse(r.result);
        if (!d || typeof d !== "object") throw new Error("bad");
        CV = Object.assign(JSON.parse(JSON.stringify(EMPTY)), d);
        save(true); boot(true); toast("تم استرجاع النسخة");
      } catch (e) { toast("الملف مش نسخة سيرة صحيحة"); }
    };
    r.readAsText(file);
  }

  /* ---------------- ربط ---------------- */
  function boot(skipBind) {
    if (!skipBind) {
      bindFields();
      $("btnAddExp").addEventListener("click", function () { addRow("exp"); });
      $("btnAddProj").addEventListener("click", function () { addRow("proj"); });
      $("btnAddCert").addEventListener("click", function () { addRow("certs"); });
      $("btnAddEdu").addEventListener("click", function () { addRow("edu"); });
      $("btnAddLang").addEventListener("click", function () { addRow("langs"); });
      $("btnAddSkill").addEventListener("click", function () { addRow("skills"); });

      $("btnPrint").addEventListener("click", function () { renderSheet(); window.print(); });
      $("btnQuickPrint").addEventListener("click", function () { show("preview"); renderSheet(); setTimeout(function () { window.print(); }, 250); });
      $("btnAts").addEventListener("click", function () {
        download("cv-text-" + (CV.name || "cv").replace(/\s+/g, "-") + ".txt", atsText());
        toast("نزلت النسخة النصية");
      });
      $("btnExport").addEventListener("click", exportJson);
      $("btnImport").addEventListener("click", function () { $("importFile").click(); });
      $("importFile").addEventListener("change", function (e) {
        if (e.target.files && e.target.files[0]) importJson(e.target.files[0]);
        e.target.value = "";
      });
      $("btnWipe").addEventListener("click", function () {
        if (!confirm("تمسح كل بيانات السيرة من الجهاز؟")) return;
        CV = JSON.parse(JSON.stringify(EMPTY));
        localStorage.removeItem(KEY);
        location.reload();
      });
      Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (b) {
        b.addEventListener("click", function () { show(b.dataset.view); });
      });
    } else {
      Array.prototype.forEach.call(document.querySelectorAll("[data-k]"), function (inp) {
        inp.value = CV[inp.dataset.k] || "";
      });
      $("template").value = CV.template; $("accent").value = CV.accent;
    }
    ["exp", "proj", "certs", "edu", "langs", "skills"].forEach(renderList);
    updateFill();
    renderSheet();
  }

  document.addEventListener("DOMContentLoaded", function () { boot(false); });
})();
