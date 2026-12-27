/* ============================================================
   مستر يوسف — العروض التقديمية (v3.56.0)
   ------------------------------------------------------------
   عرض شرائح كامل: ضيف شريحة، اكتب عنوانها ونقطها، اختار الشكل،
   واعرضها ملء الشاشة بالأسهم. وتطبعها PDF من نافذة الطباعة
   (صفحة عريضة لكل شريحة). كله محلي على جهازك.
   ============================================================ */

(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var store = B.store;

  var KEY = "slides.v1";
  var LAYOUTS = {
    title: "عنوان + عنوان فرعي",
    bullets: "عنوان + نقاط",
    body: "عنوان + نص",
    section: "شريحة فاصلة"
  };

  function uid() {
    return "s" + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36);
  }

  function blankDeck() {
    return {
      slides: [
        { id: uid(), layout: "title", title: "عرض جديد", body: "اكتب تحت العنوان الفرعي…", notes: "" },
        { id: uid(), layout: "bullets", title: "النقاط الأساسية", body: "النقطة الأولى\nالنقطة التانية\nالنقطة التالتة", notes: "" }
      ],
      at: Date.now()
    };
  }

  function sanitizeDeck(raw) {
    var deck = { slides: [], at: Date.now() };
    if (!raw || !Array.isArray(raw.slides)) return deck;
    raw.slides.forEach(function (slide) {
      if (!slide || typeof slide !== "object") return;
      deck.slides.push({
        id: String(slide.id || uid()),
        layout: LAYOUTS[slide.layout] ? slide.layout : "bullets",
        title: String(slide.title == null ? "" : slide.title).slice(0, 200),
        body: String(slide.body == null ? "" : slide.body).slice(0, 4000),
        notes: String(slide.notes == null ? "" : slide.notes).slice(0, 2000)
      });
    });
    return deck;
  }

  function bulletsOf(body) {
    return String(body || "")
      .split(/\r?\n/)
      .map(function (line) { return line.replace(/^[-•*]\s*/, "").trim(); })
      .filter(function (line) { return line.length > 0; });
  }

  function slideHtml(slide, opts) {
    var settings = opts || {};
    var layout = LAYOUTS[slide.layout] ? slide.layout : "bullets";
    var title = escapeHtml(slide.title || "");
    var body = escapeHtml(slide.body || "");
    var cls = "sl-slide sl-layout-" + layout + (settings.extraClass ? " " + settings.extraClass : "");
    var inner = "";
    if (layout === "title") {
      inner = "<div class='sl-inner sl-center'><h1>" + title + "</h1><p class='sl-sub'>" + body.replace(/\n/g, "<br>") + "</p></div>";
    } else if (layout === "section") {
      inner = "<div class='sl-inner sl-center'><h1>" + title + "</h1>" + (body ? "<p class='sl-sub'>" + body.replace(/\n/g, "<br>") + "</p>" : "") + "</div>";
    } else if (layout === "body") {
      inner = "<div class='sl-inner'><h2>" + title + "</h2><p class='sl-text'>" + body.replace(/\n/g, "<br>") + "</p></div>";
    } else {
      var items = bulletsOf(slide.body);
      var list = items.map(function (item) { return "<li>" + escapeHtml(item) + "</li>"; }).join("");
      inner = "<div class='sl-inner'><h2>" + title + "</h2><ul class='sl-points'>" + list + "</ul></div>";
    }
    return "<section class='" + cls + "'>" + inner + "</section>";
  }

  function escapeHtml(text) {
    return String(text == null ? "" : text)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function initSlidesPanel() {
    var listEl = $("sl-list"), statusEl = $("sl-status-slides") || $("sl-status"), stageEl = $("sl-stage");
    var titleEl = $("sl-title"), bodyEl = $("sl-body"), layoutEl = $("sl-layout"), notesEl = $("sl-notes");
    var previewEl = $("sl-preview"), countEl = $("sl-count");
    if (!listEl || !titleEl) return;

    var deck = blankDeck();
    var current = 0;
    var presenting = false;
    var presentIndex = 0;

    function setStatus(text, tone) {
      if (!statusEl) return;
      statusEl.textContent = text || "";
      statusEl.className = "status" + (tone ? " " + tone : "");
    }

    function save() {
      try { return store.set(KEY, JSON.stringify(deck)); } catch (error) { return false; }
    }

    function load() {
      try {
        var raw = store.get(KEY, "");
        if (!raw) return false;
        var data = JSON.parse(raw);
        if (!data || !Array.isArray(data.slides) || !data.slides.length) return false;
        deck = sanitizeDeck(data);
        return true;
      } catch (error) { return false; }
    }

    function updateCount() {
      if (!countEl) return;
      countEl.textContent = "شريحة " + arNum(current + 1) + " من " + arNum(deck.slides.length);
    }

    function arNum(value) {
      return String(value).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[Number(d)]; });
    }

    function renderList() {
      listEl.innerHTML = "";
      deck.slides.forEach(function (slide, index) {
        var item = document.createElement("button");
        item.type = "button";
        item.className = "sl-item" + (index === current ? " sl-item-active" : "");
        item.setAttribute("data-index", String(index));
        item.setAttribute("aria-label", "شريحة " + (index + 1));
        var num = document.createElement("span");
        num.className = "sl-item-num";
        num.textContent = arNum(index + 1);
        var name = document.createElement("span");
        name.className = "sl-item-title";
        name.textContent = String(slide.title || "بدون عنوان").slice(0, 40);
        item.appendChild(num);
        item.appendChild(name);
        listEl.appendChild(item);
      });
    }

    function renderEditor() {
      var slide = deck.slides[current];
      if (!slide) return;
      titleEl.value = slide.title || "";
      bodyEl.value = slide.body || "";
      if (layoutEl) layoutEl.value = slide.layout || "bullets";
      if (notesEl) notesEl.value = slide.notes || "";
      renderPreview();
      updateCount();
    }

    function renderPreview() {
      if (!previewEl) return;
      var slide = deck.slides[current];
      previewEl.innerHTML = slide ? slideHtml(slide) : "";
    }

    function select(index) {
      if (index < 0 || index >= deck.slides.length) return;
      current = index;
      renderList();
      renderEditor();
    }

    function commitField() {
      var slide = deck.slides[current];
      if (!slide) return;
      slide.title = titleEl.value;
      slide.body = bodyEl.value;
      if (layoutEl) slide.layout = layoutEl.value;
      if (notesEl) slide.notes = notesEl.value;
      renderPreview();
      renderList();
      save();
    }

    [titleEl, bodyEl, notesEl].forEach(function (el) {
      if (!el) return;
      el.addEventListener("input", function () {
        commitField();
        setStatus("اتحفظ ✓", "ok");
      });
    });
    if (layoutEl) layoutEl.addEventListener("change", function () { commitField(); setStatus("الشكل اتغيّر ✓", "ok"); });

    listEl.addEventListener("click", function (event) {
      var btn = event.target.closest ? event.target.closest("[data-index]") : null;
      if (!btn) return;
      select(Number(btn.getAttribute("data-index")));
    });

    var addBtn = $("sl-add-slide") || $("sl-add"); // كان فيه تعارض id مع قايمة التسوق
    if (addBtn) {
      addBtn.addEventListener("click", function () {
        var slide = { id: uid(), layout: "bullets", title: "شريحة جديدة", body: "نقطة أولى\nنقطة تانية", notes: "" };
        deck.slides.splice(current + 1, 0, slide);
        current += 1;
        renderList();
        renderEditor();
        save();
        setStatus("زوّدنا شريحة ✓", "ok");
      });
    }

    var dupBtn = $("sl-dup");
    if (dupBtn) {
      dupBtn.addEventListener("click", function () {
        var source = deck.slides[current];
        if (!source) return;
        var copy = { id: uid(), layout: source.layout, title: source.title, body: source.body, notes: source.notes };
        deck.slides.splice(current + 1, 0, copy);
        current += 1;
        renderList();
        renderEditor();
        save();
        setStatus("اتعملت نسخة ✓", "ok");
      });
    }

    var delBtn = $("sl-delete");
    if (delBtn) {
      delBtn.addEventListener("click", function () {
        if (deck.slides.length <= 1) { setStatus("لازم تفضل شريحة واحدة على الأقل.", "bad"); return; }
        deck.slides.splice(current, 1);
        current = Math.max(0, Math.min(current, deck.slides.length - 1));
        renderList();
        renderEditor();
        save();
        setStatus("اتمسحت ✓", "ok");
      });
    }

    function move(step) {
      var target = current + step;
      if (target < 0 || target >= deck.slides.length) return;
      var slide = deck.slides.splice(current, 1)[0];
      deck.slides.splice(target, 0, slide);
      current = target;
      renderList();
      renderEditor();
      save();
      setStatus("اتنقلت ✓", "ok");
    }

    var upBtn = $("sl-up"), downBtn = $("sl-down");
    if (upBtn) upBtn.addEventListener("click", function () { move(-1); });
    if (downBtn) downBtn.addEventListener("click", function () { move(1); });

    var prevBtn = $("sl-prev"), nextBtn = $("sl-next");
    if (prevBtn) prevBtn.addEventListener("click", function () { select(current - 1); });
    if (nextBtn) nextBtn.addEventListener("click", function () { select(current + 1); });

    /* ---------- العرض ملء الشاشة ---------- */
    function showPresent() {
      if (!stageEl) return;
      stageEl.innerHTML = "";
      var frame = document.createElement("div");
      frame.className = "sl-stage-slide";
      frame.innerHTML = slideHtml(deck.slides[presentIndex] || deck.slides[0]);
      var badge = document.createElement("div");
      badge.className = "sl-stage-num";
      badge.textContent = arNum(presentIndex + 1) + " / " + arNum(deck.slides.length);
      var hint = document.createElement("div");
      hint.className = "sl-stage-hint";
      hint.textContent = "الأسهم للتنقّل · Esc للخروج";
      stageEl.appendChild(frame);
      stageEl.appendChild(badge);
      stageEl.appendChild(hint);
    }

    function startPresent() {
      if (!stageEl) return;
      presenting = true;
      presentIndex = current;
      stageEl.hidden = false;
      showPresent();
      if (stageEl.requestFullscreen) {
        try { stageEl.requestFullscreen(); } catch (error) { /* المتصفح رافض */ }
      }
      setStatus("بنعرض ملء الشاشة — الأسهم للتنقّل.", "ok");
    }

    function stopPresent() {
      presenting = false;
      if (stageEl) {
        stageEl.hidden = true;
        stageEl.innerHTML = "";
      }
      if (document.fullscreenElement && document.exitFullscreen) {
        try { document.exitFullscreen(); } catch (error) { /* مفيش */ }
      }
      select(presentIndex);
      setStatus("خرجت من العرض ✓", "ok");
    }

    var presentBtn = $("sl-present");
    if (presentBtn) presentBtn.addEventListener("click", startPresent);

    document.addEventListener("keydown", function (event) {
      if (!presenting) return;
      if (event.key === "Escape") { event.preventDefault(); stopPresent(); return; }
      if (event.key === "ArrowRight" || event.key === "ArrowDown" || event.key === " " || event.key === "PageDown") {
        event.preventDefault();
        if (presentIndex < deck.slides.length - 1) { presentIndex += 1; showPresent(); }
        return;
      }
      if (event.key === "ArrowLeft" || event.key === "ArrowUp" || event.key === "PageUp") {
        event.preventDefault();
        if (presentIndex > 0) { presentIndex -= 1; showPresent(); }
      }
    });

    if (stageEl) {
      stageEl.addEventListener("click", function (event) {
        if (event.target && event.target.id === "sl-stage-close") { stopPresent(); return; }
        if (presentIndex < deck.slides.length - 1) { presentIndex += 1; showPresent(); }
        else stopPresent();
      });
    }

    /* ---------- الطباعة / PDF ---------- */
    function printRoot() {
      var root = document.getElementById("sl-print-root");
      if (root) return root;
      root = document.createElement("div");
      root.id = "sl-print-root";
      document.body.appendChild(root);
      return root;
    }

    function finishPrint() {
      document.documentElement.classList.remove("sl-print-mode");
      var root = document.getElementById("sl-print-root");
      if (root) root.innerHTML = "";
    }

    var printBtn = $("sl-print");
    if (printBtn) {
      printBtn.addEventListener("click", function () {
        if (!deck.slides.length) { setStatus("مفيش شرايح.", "bad"); return; }
        var root = printRoot();
        root.innerHTML = deck.slides.map(function (slide) {
          return slideHtml(slide, { extraClass: "sl-print-slide" });
        }).join("");
        document.documentElement.classList.add("sl-print-mode");
        setStatus("بيفتح نافذة الطباعة…", "ok");
        setTimeout(function () {
          try { window.print(); } catch (error) { setStatus("المتصفح مش سامح بالطباعة هنا.", "bad"); }
          setTimeout(finishPrint, 800);
        }, 120);
      });
    }

    window.addEventListener("afterprint", function () {
      if (document.documentElement.classList.contains("sl-print-mode")) finishPrint();
    });

    /* ---------- حفظ / تحميل العرض ---------- */
    function download(text, name, mime) {
      try {
        var blob = new Blob([text], { type: mime });
        var url = URL.createObjectURL(blob);
        var link = document.createElement("a");
        link.href = url;
        link.download = name;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        return true;
      } catch (error) { return false; }
    }

    var saveBtn = $("sl-save");
    if (saveBtn) {
      saveBtn.addEventListener("click", function () {
        var ok = download(JSON.stringify(deck, null, 2), "presentation.json", "application/json;charset=utf-8");
        setStatus(ok ? "نزل ملف العرض ✓ — تقدر ترجعه بأي وقت." : "التنزيل اتمنع.", ok ? "ok" : "bad");
      });
    }

    var fileEl = $("sl-file"), pickBtn = $("sl-pick");
    if (pickBtn && fileEl) {
      pickBtn.addEventListener("click", function () { fileEl.click(); });
      fileEl.addEventListener("change", function () {
        var file = fileEl.files && fileEl.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function () {
          try {
            var data = JSON.parse(String(reader.result || "{}"));
            var next = sanitizeDeck(data);
            if (!next.slides.length) { setStatus("الملف مش عرض صالح.", "bad"); return; }
            deck = next;
            current = 0;
            renderList();
            renderEditor();
            save();
            setStatus("اتحمّل العرض: " + arNum(deck.slides.length) + " شريحة ✓", "ok");
          } catch (error) { setStatus("مش قادر أقرا الملف.", "bad"); }
        };
        reader.onerror = function () { setStatus("مش قادر أقرا الملف.", "bad"); };
        reader.readAsText(file);
      });
    }

    var newBtn = $("sl-new");
    if (newBtn) {
      newBtn.addEventListener("click", function () {
        if (!window.confirm("هتبدأ عرض جديد وتفضل الشرايح القديمة في ملف لو نزّلته. متأكد؟")) return;
        deck = blankDeck();
        current = 0;
        renderList();
        renderEditor();
        save();
        setStatus("عرض جديد ✓", "ok");
      });
    }

    load();
    renderList();
    renderEditor();
  }

  window.CoreSlides = {
    init: initSlidesPanel,
    slideHtml: slideHtml,
    bulletsOf: bulletsOf,
    sanitizeDeck: sanitizeDeck,
    blankDeck: blankDeck,
    escapeHtml: escapeHtml
  };

  try { initSlidesPanel(); } catch (error) { console.error("slides panel failed", error); }
})();
