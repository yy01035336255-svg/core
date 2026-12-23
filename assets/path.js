/* ============================================================
   مستر يوسف — المسار (v3.62.0)
   ------------------------------------------------------------
   من الفكرة للينك شغال، خطوة خطوة: اسم ونبذة، شكل، معاينة،
   نشر. الموقع بيتولّد محلياً على الجهاز من غير أي مفتاح،
   والنشر على حساب صاحبه — مقفول افتراضياً، والعام اختيار صريح.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;

  var KEY = "path.project.v1";
  var WS_KEY = "workspace.projects.v1";
  var SITE_HOST = "https://jbmhwoxrvcokvsaerlla.supabase.co";

  var STYLES = {
    calm: {
      label: "هادئ",
      hint: "أبيض وأخضر — مناسب للشغل والخدمات",
      bg: "#f7f6f3", ink: "#16221f", muted: "#5d6b66", accent: "#0f6b5c",
      accent2: "#e7f1ef", card: "#ffffff", line: "#e3e1da"
    },
    dark: {
      label: "داكن",
      hint: "أسود وفيروزي — شكله حديث",
      bg: "#0f1419", ink: "#f2f5f7", muted: "#9fb0b8", accent: "#4fd1b5",
      accent2: "#16232a", card: "#172029", line: "#233039"
    },
    warm: {
      label: "دافئ",
      hint: "بيج وبرتقالي — مناسب للأكل والحرف",
      bg: "#fdf6ee", ink: "#2a1d12", muted: "#7a6653", accent: "#c2681f",
      accent2: "#fbe9d7", card: "#fffaf4", line: "#eddfcd"
    }
  };

  function esc(text) {
    return String(text == null ? "" : text)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function digitsOnly(text) {
    return String(text == null ? "" : text).replace(/[^0-9]/g, "");
  }

  function arNum(value) {
    return String(value).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[Number(d)]; });
  }

  function splitPoints(pitch) {
    return String(pitch || "")
      .split(/\r?\n|،|,|\.|؛|;/)
      .map(function (part) { return part.trim(); })
      .filter(function (part) { return part.length > 2; })
      .slice(0, 3);
  }

  function slugify(name) {
    // مفتاح التخزين لازم يكون حروف لاتينية وأرقام بس — الاسم العربي بيظهر في الصفحة نفسها
    var base = String(name || "").trim().toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32);
    return (base || "site") + "-" + Date.now().toString(36);
  }

  /* ---------- الموقع نفسه (محلي، بدون أي خدمة) ---------- */
  function buildSite(project) {
    var p = project || {};
    var style = STYLES[p.style] || STYLES.calm;
    var name = String(p.name || "").trim() || "مشروعي";
    var pitch = String(p.pitch || "").trim();
    var points = splitPoints(pitch);
    var phone = digitsOnly(p.phone);
    var whatsapp = phone.length >= 8 ? "https://wa.me/" + phone : "";
    var intro = pitch ? esc(pitch) : "اكتب هنا نبذة قصيرة عن نشاطك.";
    var cards = points.map(function (point) {
      return "<article class='card'><h3>" + esc(point.slice(0, 60)) + "</h3></article>";
    }).join("");
    var contact = whatsapp
      ? "<a class='cta' href='" + whatsapp + "' rel='noopener noreferrer' target='_blank'>كلّمنا على واتساب</a>"
      : "<p class='muted'>ضيف رقم واتساب من اللوحة عشان يظهر زر التواصل.</p>";
    return "<!doctype html>\n<html lang='ar' dir='rtl'>\n<head>\n" +
      "<meta charset='utf-8'>\n" +
      "<meta name='viewport' content='width=device-width, initial-scale=1'>\n" +
      "<meta name='theme-color' content='" + style.accent + "'>\n" +
      "<title>" + esc(name) + "</title>\n" +
      "<style>\n" +
      "*{box-sizing:border-box}\n" +
      "html,body{margin:0;padding:0}\n" +
      "body{background:" + style.bg + ";color:" + style.ink + ";font-family:'Segoe UI',Tahoma,'Noto Sans Arabic',system-ui,sans-serif;line-height:1.8}\n" +
      ".wrap{max-width:880px;margin:0 auto;padding:0 18px}\n" +
      "header{padding:56px 0 40px;background:linear-gradient(180deg," + style.accent2 + ",transparent)}\n" +
      "h1{font-size:clamp(26px,6vw,44px);margin:0 0 12px;line-height:1.25}\n" +
      ".lead{font-size:clamp(15px,2.4vw,19px);color:" + style.muted + ";margin:0 0 24px;white-space:pre-line}\n" +
      ".cta{display:inline-block;background:" + style.accent + ";color:#fff;text-decoration:none;padding:13px 22px;border-radius:12px;font-weight:700}\n" +
      "section{padding:28px 0}\n" +
      ".grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}\n" +
      ".card{background:" + style.card + ";border:1px solid " + style.line + ";border-radius:14px;padding:16px}\n" +
      ".card h3{margin:0;font-size:16px}\n" +
      ".muted{color:" + style.muted + "}\n" +
      "footer{border-top:1px solid " + style.line + ";padding:22px 0;color:" + style.muted + ";font-size:13px}\n" +
      "</style>\n</head>\n<body>\n" +
      "<header><div class='wrap'>\n" +
      "<h1>" + esc(name) + "</h1>\n" +
      "<p class='lead'>" + intro + "</p>\n" +
      contact + "\n" +
      "</div></header>\n" +
      "<section class='wrap'><div class='grid'>" + cards + "</div></section>\n" +
      "<footer><div class='wrap'>© " + arNum(new Date().getFullYear()) + " " + esc(name) + " — كل الحقوق محفوظة.</div></footer>\n" +
      "</body>\n</html>";
  }

  /* ---------- النشر ---------- */
  function session() {
    try {
      var parsed = JSON.parse(store.get("core.sb.session", ""));
      if (parsed && parsed.access_token && parsed.user && parsed.user.id) return parsed;
      return null;
    } catch (error) { return null; }
  }

  var PUBLIC_BUCKET = "sites-public";

  function publish(html, name, isPublic) {
    var live = session();
    if (!live) return Promise.reject(new Error("محتاج تسجّل دخولك الأول عشان الموقع يبقى ليك انت."));
    var path = live.user.id + "/" + name + ".html";
    var bucket = isPublic ? PUBLIC_BUCKET : "sites";
    function upload(key) {
      return fetch(SITE_HOST + "/storage/v1/object/" + bucket + "/" + key, {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + live.access_token,
          "Content-Type": "text/html; charset=utf-8",
          "x-upsert": "true"
        },
        body: html
      });
    }
    return upload(path).then(function (response) {
      if (response.status === 400) {
        path = live.user.id + "/site-" + Date.now().toString(36) + ".html";
        return upload(path);
      }
      return response;
    }).then(function (response) {
      if (!response.ok) {
        try { console.error("publish upload failed", response.status); } catch (error) {}
        throw new Error("مش قادر أحفظ الموقع — جرّب تاني بعد شوية.");
      }
      return fetch(SITE_HOST + "/functions/v1/site", {
        method: "POST",
        headers: { "Authorization": "Bearer " + live.access_token, "Content-Type": "application/json" },
        body: JSON.stringify({ name: path, is_public: isPublic === true })
      });
    }).then(function (register) {
      if (!register.ok) throw new Error("الموقع اتحفظ بس مش قادر أسجّله — جرّب تاني.");
      return {
        path: path,
        bucket: bucket,
        url: isPublic ? SITE_HOST + "/storage/v1/object/public/" + PUBLIC_BUCKET + "/" + path : "",
        isPublic: isPublic === true
      };
    });
  }

  function unpublish(path) {
    var live = session();
    if (!live) return Promise.reject(new Error("محتاج تسجّل دخولك الأول."));
    if (!path) return Promise.reject(new Error("مفيش موقع منشور."));
    function drop(bucket) {
      return fetch(SITE_HOST + "/storage/v1/object/" + bucket + "/" + path, {
        method: "DELETE",
        headers: { "Authorization": "Bearer " + live.access_token }
      }).then(function (response) {
        if (!response.ok && response.status !== 404) throw new Error("مش قادر أقفل الموقع — جرّب تاني.");
        return true;
      });
    }
    return drop(PUBLIC_BUCKET).then(function () { return drop("sites"); }).then(function () {
      return { removed: true };
    });
  }

  function makePrivate(path) {
    var live = session();
    if (!live) return Promise.reject(new Error("محتاج تسجّل دخولك الأول."));
    return fetch(SITE_HOST + "/storage/v1/object/" + PUBLIC_BUCKET + "/" + path, {
      method: "DELETE",
      headers: { "Authorization": "Bearer " + live.access_token }
    }).then(function (response) {
      if (!response.ok && response.status !== 404) throw new Error("مش قادر أقفل اللينك — جرّب تاني.");
      return fetch(SITE_HOST + "/functions/v1/site", {
        method: "POST",
        headers: { "Authorization": "Bearer " + live.access_token, "Content-Type": "application/json" },
        body: JSON.stringify({ name: path, is_public: false })
      }).then(function () { return { isPublic: false }; });
    });
  }

  /* ---------- المشروع في مساحة المشروع (نفس الموديل) ---------- */
  function syncWorkspace(project) {
    try {
      var raw = store.get(WS_KEY, "");
      var data = raw ? JSON.parse(raw) : { projects: [], activeId: "" };
      if (!data || !Array.isArray(data.projects)) data = { projects: [], activeId: "" };
      var id = project.workspaceId;
      var existing = data.projects.find(function (p) { return p.id === id; });
      var tasks = [
        { id: "t-brief", text: "اكتب الفكرة", done: true },
        { id: "t-build", text: "اعمل الموقع", done: !!project.html },
        { id: "t-publish", text: "انشر وخد اللينك", done: !!project.url }
      ];
      if (existing) {
        existing.name = project.name || existing.name;
        existing.brief = project.pitch || existing.brief;
        existing.tasks = tasks;
        existing.updatedAt = new Date().toISOString();
        if (project.url) {
          var has = existing.links.some(function (l) { return l.url === project.url; });
          if (!has) existing.links.unshift({ id: "l-" + Date.now().toString(36), label: "لينك الموقع", url: project.url, at: new Date().toISOString() });
        }
      } else {
        id = "p" + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36);
        project.workspaceId = id;
        data.projects.unshift({
          id: id,
          name: project.name || "مشروع",
          brief: project.pitch || "",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          tasks: tasks,
          notes: [],
          links: project.url ? [{ id: "l-" + Date.now().toString(36), label: "لينك الموقع", url: project.url, at: new Date().toISOString() }] : []
        });
      }
      store.set(WS_KEY, JSON.stringify(data));
      return true;
    } catch (error) { return false; }
  }

  function initPathPanel() {
    var nameEl = $("pt-name"), pitchEl = $("pt-pitch"), phoneEl = $("pt-phone");
    var stylesEl = $("pt-styles"), previewEl = $("pt-preview"), linkEl = $("pt-link");
    var statusEl = $("pt-status"), noteEl = $("pt-built-note"), authNote = $("pt-auth-note");
    if (!nameEl || !stylesEl) return;

    var project = { step: 1, name: "", pitch: "", phone: "", style: "calm", html: "", url: "", path: "", isPublic: false, workspaceId: "" };

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function save() {
      try { return store.set(KEY, JSON.stringify(project)); } catch (error) { return false; }
    }

    function load() {
      try {
        var raw = store.get(KEY, "");
        if (!raw) return false;
        var data = JSON.parse(raw);
        if (!data || typeof data !== "object") return false;
        project = {
          step: Number(data.step) || 1,
          name: String(data.name || "").slice(0, 120),
          pitch: String(data.pitch || "").slice(0, 2000),
          phone: digitsOnly(data.phone).slice(0, 20),
          style: STYLES[data.style] ? data.style : "calm",
          html: String(data.html || ""),
          url: String(data.url || ""),
          path: String(data.path || ""),
          isPublic: !!data.isPublic,
          workspaceId: String(data.workspaceId || "")
        };
        return true;
      } catch (error) { return false; }
    }

    function showStep(step) {
      project.step = step;
      [1, 2, 3, 4].forEach(function (n) {
        var block = $("pt-step-" + n);
        if (block) block.hidden = n !== step;
      });
      var steps = document.querySelectorAll("#pt-steps li");
      Array.prototype.forEach.call(steps, function (li) {
        var n = Number(li.getAttribute("data-step"));
        li.className = n === step ? "pt-step-on" : (n < step ? "pt-step-done" : "");
      });
      save();
    }

    function renderStyles() {
      stylesEl.innerHTML = "";
      Object.keys(STYLES).forEach(function (key) {
        var style = STYLES[key];
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "pt-style" + (project.style === key ? " pt-style-on" : "");
        btn.setAttribute("data-style", key);
        btn.setAttribute("aria-pressed", project.style === key ? "true" : "false");
        var dot = document.createElement("span");
        dot.className = "pt-dot";
        dot.style.background = style.accent;
        var name = document.createElement("span");
        name.className = "pt-style-name";
        name.textContent = style.label;
        var hint = document.createElement("span");
        hint.className = "pt-style-hint";
        hint.textContent = style.hint;
        btn.appendChild(dot);
        btn.appendChild(name);
        btn.appendChild(hint);
        stylesEl.appendChild(btn);
      });
    }

    function refreshPreview() {
      if (!previewEl) return;
      if (!project.html) { previewEl.removeAttribute("srcdoc"); return; }
      previewEl.setAttribute("srcdoc", project.html);
    }

    function refreshAuthNote() {
      var signedIn = !!session();
      if (authNote) authNote.hidden = signedIn;
      var publicNow = $("pt-public-now");
    if (publicNow) {
      publicNow.addEventListener("change", function () {
        var warnNow = $("pt-public-now-warn");
        if (warnNow) warnNow.hidden = !publicNow.checked;
        var btn = $("pt-publish");
        if (btn) btn.textContent = publicNow.checked ? "انشر وخد اللينك" : "احفظ الموقع";
        project.isPublic = publicNow.checked;
        save();
      });
    }

    var settingsBtn = $("pt-open-settings");
      if (settingsBtn) settingsBtn.hidden = signedIn;
      return signedIn;
    }

    function refreshLink() {
      if (linkEl) linkEl.value = project.url || "";
      var row = $("pt-link-row");
      if (row) row.hidden = !project.url;
      var pub = $("pt-public");
      if (pub) pub.checked = !!project.isPublic;
      var warn = $("pt-public-warn");
      if (warn) warn.hidden = !project.isPublic;
      var done = $("pt-done-note");
      if (done) {
        done.textContent = project.url
          ? "ده لينك موقعك — شغال على أي متصفح. تقدر تقفله في أي وقت."
          : "الموقع محفوظ على حسابك ومقفول — مفيش لينك يفتح لحد دلوقتي. فعّل الخيار تحت لو عايز لينك.";
      }
    }

    function build() {
      var name = String(nameEl.value || "").trim();
      var pitch = String(pitchEl.value || "").trim();
      if (name.length < 2) { setStatus("اكتب اسم المشروع الأول.", "bad"); showStep(1); nameEl.focus(); return false; }
      if (pitch.length < 10) { setStatus("اكتب سطرين عن اللي بتقدمه — ١٠ حروف على الأقل.", "bad"); showStep(1); pitchEl.focus(); return false; }
      project.name = name.slice(0, 120);
      project.pitch = pitch.slice(0, 2000);
      project.phone = digitsOnly(phoneEl ? phoneEl.value : "").slice(0, 20);
      project.html = buildSite(project);
      save();
      syncWorkspace(project);
      if (noteEl) noteEl.textContent = "الموقع جاهز — " + arNum(Math.max(1, Math.round(project.html.length / 1024))) + " كيلو، وشغال على الموبايل والكمبيوتر. بص عليه تحت، ولو عايز تعدّل ارجع للخطوة الأولى.";
      refreshPreview();
      refreshAuthNote();
      showStep(3);
      setStatus("", "");
      return true;
    }

    /* ---------- الأزرار ---------- */
    var next1 = $("pt-next-1");
    if (next1) next1.addEventListener("click", function () {
      var name = String(nameEl.value || "").trim();
      var pitch = String(pitchEl.value || "").trim();
      if (name.length < 2) { setStatus("اكتب اسم المشروع الأول.", "bad"); nameEl.focus(); return; }
      if (pitch.length < 10) { setStatus("اكتب سطرين عن اللي بتقدمه.", "bad"); pitchEl.focus(); return; }
      project.name = name.slice(0, 120);
      project.pitch = pitch.slice(0, 2000);
      project.phone = digitsOnly(phoneEl ? phoneEl.value : "").slice(0, 20);
      save();
      syncWorkspace(project);
      renderStyles();
      showStep(2);
      setStatus("تمام — اختار الشكل دلوقتي.", "ok");
    });

    stylesEl.addEventListener("click", function (event) {
      var btn = event.target.closest ? event.target.closest("[data-style]") : null;
      if (!btn) return;
      project.style = btn.getAttribute("data-style");
      renderStyles();
      save();
    });

    var back2 = $("pt-back-2");
    if (back2) back2.addEventListener("click", function () { showStep(1); setStatus("", ""); });

    var buildBtn = $("pt-build");
    if (buildBtn) buildBtn.addEventListener("click", build);

    var editBtn = $("pt-edit"), editBtn2 = $("pt-edit-2");
    [editBtn, editBtn2].forEach(function (btn) {
      if (!btn) return;
      btn.addEventListener("click", function () {
        nameEl.value = project.name;
        pitchEl.value = project.pitch;
        if (phoneEl) phoneEl.value = project.phone;
        showStep(1);
        setStatus("عدّل اللي عايزه ودوس كمّل تاني.", "");
      });
    });

    var downloadBtn = $("pt-download");
    if (downloadBtn) {
      downloadBtn.addEventListener("click", function () {
        if (!project.html) { setStatus("اعمل الموقع الأول.", "bad"); return; }
        try {
          var blob = new Blob([project.html], { type: "text/html;charset=utf-8" });
          var url = URL.createObjectURL(blob);
          var link = document.createElement("a");
          link.href = url;
          link.download = (project.name || "site") + ".html";
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
          setStatus("نزّل ملف الموقع ✓ — تقدر تحتفظ بيه.", "ok");
        } catch (error) { setStatus("التنزيل اتمنع.", "bad"); }
      });
    }

    var publishBtn = $("pt-publish");
    if (publishBtn) {
      publishBtn.addEventListener("click", function () {
        if (!project.html) { setStatus("اعمل الموقع الأول.", "bad"); showStep(1); return; }
        if (!refreshAuthNote()) { setStatus("سجّل دخولك من ⚙️ الأول — بعدها اللينك بيبقى ليك انت بس.", "bad"); return; }
        publishBtn.disabled = true;
        var wantPublic = !!($("pt-public-now") && $("pt-public-now").checked);
        setStatus(wantPublic ? "بينشر…" : "بيحفظ…", "ok");
        publish(project.html, slugify(project.name), wantPublic).then(function (result) {
          project.url = result.url;
          project.path = result.path;
          project.isPublic = result.isPublic;
          save();
          syncWorkspace(project);
          refreshLink();
          showStep(4);
          setStatus(wantPublic ? "الموقع اتنشر ✓ — اللينك تحت." : "الموقع اتحفظ على حسابك ✓ — ومفيش لينك يفتح لحد.", "ok");
        }).catch(function (error) {
          setStatus(String((error && error.message) || "النشر فشل — جرّب تاني."), "bad");
        }).then(function () { publishBtn.disabled = false; });
      });
    }

    var copyBtn = $("pt-copy");
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        if (!project.url) { setStatus("مفيش لينك لسه.", "bad"); return; }
        try {
          navigator.clipboard.writeText(project.url);
          setStatus("اللينك اتنسخ ✓", "ok");
        } catch (error) {
          if (linkEl) linkEl.select();
          setStatus("اختار اللينك وانسخه من الإدخال.", "");
        }
      });
    }

    var publicEl = $("pt-public");
    if (publicEl) {
      publicEl.addEventListener("change", function () {
        if (!project.path) { publicEl.checked = false; setStatus("احفظ الموقع الأول بعدين تقرر.", "bad"); return; }
        var warn = $("pt-public-warn");
        if (warn) warn.hidden = !publicEl.checked;
        if (!refreshAuthNote()) { setStatus("محتاج تسجّل دخولك الأول.", "bad"); return; }
        setStatus("بنحدّث الخصوصية…", "ok");
        var action = publicEl.checked
          ? publish(project.html, project.path.split("/").pop().replace(/\.html$/, ""), true)
          : makePrivate(project.path).then(function () { return { url: "", path: project.path, isPublic: false }; });
        action.then(function (result) {
          project.url = result.url;
          project.path = result.path;
          project.isPublic = result.isPublic;
          save();
          syncWorkspace(project);
          refreshLink();
          setStatus(result.isPublic ? "بقى عام — أي حد معاه اللينك يفتحه." : "بقى مقفول — اللينك اتشال، والموقع محفوظ على حسابك.", "ok");
        }).catch(function (error) {
          publicEl.checked = !publicEl.checked;
          setStatus(String((error && error.message) || "مش قادر أغيّر الخصوصية."), "bad");
        });
      });
    }

    var downBtn = $("pt-take-down");
    if (downBtn) {
      downBtn.addEventListener("click", function () {
        if (!project.path) { setStatus("مفيش موقع منشور.", "bad"); return; }
        if (!window.confirm("هتقفل اللينك ومحدش هيفتحه تاني. متأكد؟")) return;
        unpublish(project.path).then(function () {
          project.url = "";
          project.path = "";
          project.isPublic = false;
          save();
          refreshLink();
          showStep(3);
          setStatus("اللينك اتقفل ✓ — الموقع اتشال، وتقدر تنشره تاني في أي وقت.", "ok");
        }).catch(function (error) {
          setStatus(String((error && error.message) || "مش قادر أقفل اللينك."), "bad");
        });
      });
    }

    var settingsBtn = $("pt-open-settings");
    if (settingsBtn) {
      settingsBtn.addEventListener("click", function () {
        var gear = $("open-settings");
        if (gear) gear.click();
        setStatus("سجّل دخولك من الإعدادات، وبعدها ارجع وانشر.", "");
      });
    }

    /* ---------- استرجاع ---------- */
    var had = load();
    if (had) {
      nameEl.value = project.name;
      pitchEl.value = project.pitch;
      if (phoneEl) phoneEl.value = project.phone;
      renderStyles();
      refreshPreview();
      refreshLink();
      refreshAuthNote();
      if (project.step === 4 && project.url) showStep(4);
      else if (project.html) showStep(3);
      else showStep(1);
      if (noteEl && project.html) noteEl.textContent = "ده آخر موقع عملته — تقدر تنشره أو تعدّله.";
    } else {
      renderStyles();
      showStep(1);
      setStatus("ابدأ باسم المشروع، وبعدين سطرين عن اللي بتقدمه.", "");
    }
    refreshAuthNote();
  }

  window.CorePath = {
    init: initPathPanel,
    buildSite: buildSite,
    publish: publish,
    unpublish: unpublish,
    makePrivate: makePrivate,
    esc: esc,
    splitPoints: splitPoints,
    digitsOnly: digitsOnly,
    slugify: slugify,
    syncWorkspace: syncWorkspace,
    STYLES: STYLES,
    KEY: KEY
  };

  try { initPathPanel(); } catch (error) { console.error("path panel failed", error); }
})();
