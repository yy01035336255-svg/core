/* ============================================================
   هرم الوكلاء — مستر يوسف
   الهرم: وكيل الملف ← المشرف ← المشرف الرئيسي ← الإيجنت ← مستر يوسف
   الشغل بيطلع مستوى مستوى، والمشرف بيرجّع الشغل الناقص بالسبب،
   وكل مراجعة بتتسجل وبتفضل محفوظة.
   ============================================================ */
(function () {
  "use strict";

  var KEY_LOG = "agent.reviews.v1";
  var KEY_WORK = "agent.work.v1";
  var TZ = "Africa/Cairo";

  var S = {
    data: null,
    identity: null,
    work: [],
    log: [],
    sel: 1,
    filter: "all",
    openReview: {}
  };

  /* ---------------- أدوات ---------------- */
  function $(id) { return document.getElementById(id); }

  /* أيقونات SVG مضمّنة بدل الإيموجي — خط واحد، بتاخد لون النص */
  var ICONS = {
    puzzle: '<path d="M4 9h2.2a1.8 1.8 0 1 1 0-3.6H8V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v1.4h1.8a1.8 1.8 0 1 1 0 3.6H16V13a1 1 0 0 1-1 1h-1.4v1.8a1.8 1.8 0 1 1-3.6 0V14H9a1 1 0 0 1-1-1V9H4z"/>',
    search: '<circle cx="10" cy="10" r="6"/><path d="M14.5 14.5 18 18"/>',
    compass: '<circle cx="10" cy="10" r="7"/><path d="M12.8 7.2 11 11l-3.8 1.8L9 9z"/>',
    shield: '<path d="M10 2.5 16 4.6v5c0 3.4-2.3 6.4-6 7.9-3.7-1.5-6-4.5-6-7.9v-5z"/>',
    user: '<circle cx="10" cy="7.2" r="2.8"/><path d="M4.5 17c.6-3 2.9-4.6 5.5-4.6s4.9 1.6 5.5 4.6"/>',
    check: '<path d="m4.5 10.5 3.5 3.5 7-7.5"/>',
    cross: '<path d="m5.5 5.5 9 9M14.5 5.5l-9 9"/>',
    dot: '<circle cx="10" cy="10" r="2.5"/>'
  };
  function iconSvg(name, cls) {
    var body = ICONS[name] || ICONS.dot;
    return '<svg class="py-ico' + (cls ? " " + cls : "") + '" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>';
  }

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function readLS(key) {
    try { var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; }
    catch (e) { return null; }
  }
  function writeLS(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch (e) { return false; }
  }
  function fmtTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso || "");
    var p = function (n) { return n < 10 ? "0" + n : "" + n; };
    try {
      var parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false
      }).formatToParts(d).reduce(function (o, x) { o[x.type] = x.value; return o; }, {});
      return parts.day + "/" + parts.month + " " + p(Number(parts.hour)) + ":" + parts.minute;
    } catch (e) {
      return p(d.getDate()) + "/" + p(d.getMonth() + 1) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
    }
  }
  function levelOf(id) {
    var lv = (S.data.levels || []).filter(function (l) { return l.id === id; });
    return lv.length ? lv[0] : null;
  }
  function itemOf(id) {
    var it = S.work.filter(function (w) { return w.id === id; });
    return it.length ? it[0] : null;
  }

  /* ---------------- التحميل ---------------- */
  function boot() {
    Promise.all([
      fetch("data.json", { cache: "no-store" }).then(function (r) { return r.json(); }),
      fetch("../identity.json", { cache: "no-store" }).then(function (r) { return r.json(); })
    ]).then(function (res) {
      S.data = res[0];
      S.identity = res[1];
      initState();
      renderAll();
    }).catch(function (err) {
      document.body.insertAdjacentHTML("afterbegin",
        '<p style="margin:12px;padding:10px;border:1px solid #b3261e;border-radius:10px;font-weight:800;font-size:.82rem">' +
        "الصفحة محتاجة تشتغل من لينك المنصة (الملفات بتتقرا من نفس المكان). " + esc(String(err && err.message || err)) + "</p>");
    });
  }

  function initState() {
    /* بنود الشغل: الحالة المحفوظة بتغلب، والبند الجديد بياخد حالته من الملف */
    var saved = readLS(KEY_WORK) || {};
    S.work = (S.data.work || []).map(function (w) {
      var s = saved[w.id] || {};
      return {
        id: w.id,
        title: w.title,
        file: w.file,
        worker: w.worker,
        note: w.note,
        stage: typeof s.stage === "number" ? s.stage : w.stage,
        status: s.status || w.status,
        rejectNote: s.rejectNote || "",
        rejectBy: s.rejectBy || ""
      };
    });

    /* السجل: مراجعات الملف + المحفوظ، من غير تكرار */
    var seed = (S.data.reviews || []).map(function (r) { return Object.assign({}, r); });
    var stored = readLS(KEY_LOG) || [];
    var seen = {};
    S.log = seed.concat(stored).filter(function (r) {
      if (!r || !r.id || seen[r.id]) return false;
      seen[r.id] = 1;
      return true;
    });
    S.log.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
    persistWork();
    persistLog();
  }
  function persistWork() {
    var o = {};
    S.work.forEach(function (w) {
      o[w.id] = { stage: w.stage, status: w.status, rejectNote: w.rejectNote, rejectBy: w.rejectBy };
    });
    writeLS(KEY_WORK, o);
  }
  function persistLog() { writeLS(KEY_LOG, S.log); }

  /* ---------------- الرسم ---------------- */
  function renderAll() {
    renderPyramid();
    renderLevel(S.sel);
    renderWork();
    renderLog();
    renderIdentity();
    var ver = "v" + (S.data.version || 1);
    $("py-ver").textContent = ver;
    $("py-foot-ver").textContent = ver + " · " + (S.data.updated || "");
    $("py-count-work").textContent = String(S.work.length);
  }

  function renderPyramid() {
    var box = $("py-pyramid");
    var widths = { 1: "100%", 2: "94%", 3: "86%", 4: "74%", 5: "62%" };
    var levels = (S.data.levels || []).slice().sort(function (a, b) { return b.id - a.id; });
    box.innerHTML = levels.map(function (l) {
      var on = l.id === S.sel ? " py-step--on" : "";
      var owner = l.key === "owner" ? " py-step--owner" : "";
      return '<button type="button" class="py-step' + on + owner + '" data-level="' + l.id + '" style="width:' + widths[l.id] + '">' +
        '<span class="py-step__icon">' + iconSvg(l.icon) + "</span>" +
        '<span class="py-step__txt"><span class="py-step__name">' + esc(l.name) + "</span>" +
        '<span class="py-step__sub">' + esc(l.role) + "</span></span>" +
        '<span class="py-step__n">' + l.id + "</span></button>";
    }).join("");
    Array.prototype.forEach.call(box.querySelectorAll("[data-level]"), function (b) {
      b.addEventListener("click", function () {
        S.sel = Number(b.getAttribute("data-level"));
        renderPyramid();
        renderLevel(S.sel);
      });
    });
  }

  function renderLevel(id) {
    var l = levelOf(id);
    if (!l) return;
    $("py-level-name").innerHTML = iconSvg(l.icon) + " " + esc(l.name);
    $("py-level-num").textContent = "مستوى " + l.id;
    $("py-level-role").textContent = l.role;
    $("py-level-does").innerHTML = (l.does || []).map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("");
    $("py-level-limits").innerHTML = (l.limits || []).map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("");
    $("py-level-up").textContent = l.reviewed_by || "—";
    $("py-level-down").textContent = l.reviews || "—";
  }

  function statusBadge(w) {
    if (w.status === "ready") return '<span class="py-badge py-badge--ready">موقّع وجاهز لمستر يوسف</span>';
    if (w.status === "rejected") return '<span class="py-badge py-badge--rejected">مرجوع</span>';
    if (w.status === "review") return '<span class="py-badge py-badge--review">قيد المراجعة — ' + esc(reviewerName(w)) + "</span>";
    return '<span class="py-badge py-badge--draft">مع الوكيل</span>';
  }
  function reviewerLevel(w) { return Math.max(2, Math.min(4, w.stage + 1)); }
  function reviewerName(w) {
    var l = levelOf(w.status === "rejected" ? Math.max(2, w.stage + 2) : reviewerLevel(w));
    return l ? l.name : "—";
  }

  function trackHTML(w) {
    var steps = [
      { n: "الوكيل", on: true },
      { n: "المشرف", on: w.stage >= 2 },
      { n: "المشرف الرئيسي", on: w.stage >= 3 },
      { n: "الإيجنت", on: w.stage >= 4 },
      { n: "مستر يوسف", on: false }
    ];
    return '<div class="py-track">' + steps.map(function (s, i) {
      return (i ? "<i>←</i>" : "") + '<span class="' + (s.on ? "on" : "") + '">' + esc(s.n) + "</span>";
    }).join("") + "</div>";
  }

  function renderWork() {
    var box = $("py-work");
    box.innerHTML = S.work.map(function (w) {
      var html = '<article class="py-item" data-item="' + esc(w.id) + '">' +
        '<div class="py-item__top"><div class="py-item__t">' +
        '<h3 class="py-item__title">' + esc(w.title) + "</h3>" +
        '<p class="py-item__file">' + esc(w.file) + " · وكيله: " + esc(w.worker) + "</p></div>" +
        statusBadge(w) + "</div>" +
        trackHTML(w) +
        (w.note ? '<p class="py-item__note">' + esc(w.note) + "</p>" : "") +
        (w.status === "rejected" && w.rejectNote ? '<p class="py-item__note" style="color:#b3261e"><b>سبب الرجوع:</b> ' + esc(w.rejectNote) + "</p>" : "");

      if (w.status === "draft") {
        html += '<div class="py-tools"><button type="button" class="py-btn py-btn--primary py-btn--sm" data-act="submit" data-id="' + esc(w.id) + '">قدّم للمشرف</button></div>';
      } else if (w.status === "rejected") {
        html += '<div class="py-tools"><button type="button" class="py-btn py-btn--primary py-btn--sm" data-act="resubmit" data-id="' + esc(w.id) + '">رجّعه للمراجعة تاني</button></div>';
      } else if (w.status === "review") {
        var rl = reviewerLevel(w);
        var checks = S.data.checks || [];
        html += '<div class="py-review">' +
          '<p class="py-review__h">مراجعة ' + esc(reviewerName(w)) + " — لازم الفحوص دي تتأكد قبل الاعتماد</p>" +
          '<div class="py-checks">' + checks.map(function (c, i) {
            return '<label class="py-check"><input type="checkbox" data-chk="' + esc(w.id) + '" data-i="' + i + '"><span>' + esc(c) + "</span></label>";
          }).join("") + "</div>" +
          '<input class="py-reason" type="text" data-reason="' + esc(w.id) + '" placeholder="سبب الرجوع (لو هترجّع) أو دليل الاعتماد">' +
          '<div class="py-tools">' +
          '<button type="button" class="py-btn py-btn--primary py-btn--sm" data-act="approve" data-id="' + esc(w.id) + '" disabled>اعتمد وطلّعه فوق</button>' +
          '<button type="button" class="py-btn py-btn--danger py-btn--sm" data-act="reject" data-id="' + esc(w.id) + '">رجّع للوكيل</button>' +
          "</div></div>";
      } else {
        html += '<p class="py-item__note">اتوقّع من الإيجنت — القرار النهائي لمستر يوسف.</p>';
      }
      return html + "</article>";
    }).join("");

    /* الأزرار */
    Array.prototype.forEach.call(box.querySelectorAll("[data-act]"), function (b) {
      b.addEventListener("click", function () {
        var id = b.getAttribute("data-id");
        var act = b.getAttribute("data-act");
        if (act === "submit" || act === "resubmit") { doSubmit(id); }
        else if (act === "approve") { doApprove(id); }
        else if (act === "reject") { doReject(id); }
      });
    });
    /* الشيك بوكس بيفتح الاعتماد */
    Array.prototype.forEach.call(box.querySelectorAll("[data-chk]"), function (c) {
      c.addEventListener("change", function () {
        var id = c.getAttribute("data-chk");
        var all = box.querySelectorAll('[data-chk="' + id + '"]');
        var done = Array.prototype.every.call(all, function (x) { return x.checked; });
        var btn = box.querySelector('[data-act="approve"][data-id="' + id + '"]');
        if (btn) btn.disabled = !done;
      });
    });
  }

  /* ---------------- الحركة ---------------- */
  function doSubmit(id) {
    var w = itemOf(id);
    if (!w) return;
    w.status = "review";
    w.rejectNote = "";
    w.rejectBy = "";
    persistWork();
    renderWork();
  }

  function doApprove(id) {
    var w = itemOf(id);
    if (!w) return;
    var lvl = reviewerLevel(w);
    var reasonEl = document.querySelector('[data-reason="' + id + '"]');
    var note = reasonEl && reasonEl.value ? reasonEl.value.trim() : "";
    var l = levelOf(lvl);
    addReview({
      item: id,
      level: lvl,
      reviewer: l ? l.name : "—",
      verdict: "approved",
      note: note || "اتأكدت الفحوص واعتمدت."
    });
    w.stage = lvl;
    w.status = lvl >= 4 ? "ready" : "review";
    persistWork();
    renderWork();
    renderLog();
  }

  function doReject(id) {
    var w = itemOf(id);
    if (!w) return;
    var reasonEl = document.querySelector('[data-reason="' + id + '"]');
    var note = reasonEl && reasonEl.value ? reasonEl.value.trim() : "";
    if (!note) {
      if (reasonEl) {
        reasonEl.focus();
        reasonEl.style.borderColor = "#b3261e";
        reasonEl.placeholder = "اكتب سبب الرجوع الأول — مفيش رجوع من غير سبب";
      }
      return;
    }
    var lvl = reviewerLevel(w);
    var l = levelOf(lvl);
    addReview({ item: id, level: lvl, reviewer: l ? l.name : "—", verdict: "rejected", note: note });
    w.status = "rejected";
    w.stage = Math.max(0, lvl - 2);
    w.rejectNote = note;
    w.rejectBy = l ? l.name : "";
    persistWork();
    renderWork();
    renderLog();
  }

  function addReview(r) {
    r.id = "r" + Date.now() + "-" + Math.random().toString(36).slice(2, 7);
    r.at = new Date().toISOString();
    S.log.unshift(r);
    S.log.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
    persistLog();
  }

  /* ---------------- السجل ---------------- */
  function renderLog() {
    var body = $("py-log-body");
    var rows = S.log.filter(function (r) {
      return S.filter === "all" ? true : r.verdict === S.filter;
    });
    body.innerHTML = rows.map(function (r, i) {
      var it = itemOf(r.item);
      var ok = r.verdict === "approved";
      return "<tr>" +
        '<td class="n">' + (i + 1) + "</td>" +
        '<td class="t">' + esc(fmtTime(r.at)) + "</td>" +
        "<td>" + esc(it ? it.title : r.item) + "</td>" +
        "<td>" + esc(r.reviewer) + "</td>" +
        '<td><span class="py-v ' + (ok ? "py-v--ok" : "py-v--no") + '">' + (ok ? "معتمد " + iconSvg("check", "py-ico--sm") : "مرجوع " + iconSvg("cross", "py-ico--sm")) + "</span></td>" +
        '<td class="reason">' + esc(r.note) + "</td>" +
        "</tr>";
    }).join("");
    $("py-log-empty").hidden = rows.length > 0;
    $("py-count-log").textContent = String(S.log.length);
  }

  function setFilter(f) {
    S.filter = f;
    ["all", "approved", "rejected"].forEach(function (k) {
      var b = $("py-filter-" + k);
      if (b) b.classList.toggle("py-btn--on", k === f);
    });
    renderLog();
  }

  function exportLog() {
    var payload = {
      exported_at: new Date().toISOString(),
      agent: S.identity ? S.identity.name : "",
      owner: S.identity && S.identity.owner ? S.identity.owner.name : "",
      levels: (S.data.levels || []).map(function (l) { return { id: l.id, name: l.name, reviews: l.reviews, reviewed_by: l.reviewed_by }; }),
      reviews: S.log
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "reviews-" + new Date().toISOString().slice(0, 10) + ".json";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }

  /* ---------------- الهوية ---------------- */
  function renderIdentity() {
    var id = S.identity || {};
    $("py-intro").textContent = id.self_intro || "—";
    $("py-facts").innerHTML = (id.facts_i_can_use || []).map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("");
    $("py-never").innerHTML = (id.never || []).map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("");
    $("py-asked").innerHTML = (id.when_asked || []).map(function (x) {
      return "<li><b>«" + esc(x.q) + "»</b> → " + esc(x.a) + "</li>";
    }).join("");
    $("py-limits").innerHTML = (id.limits || []).map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("");
  }

  function copyIntro() {
    var txt = (S.identity && S.identity.self_intro) || "";
    var done = function () {
      $("py-copy-note").innerHTML = "اتنسخ " + iconSvg("check", "py-ico--sm");
      setTimeout(function () { $("py-copy-note").textContent = ""; }, 2000);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(done, fallbackCopy);
    } else { fallbackCopy(); }
    function fallbackCopy() {
      var t = document.createElement("textarea");
      t.value = txt; t.style.position = "fixed"; t.style.opacity = "0";
      document.body.appendChild(t); t.select();
      try { document.execCommand("copy"); done(); } catch (e) { $("py-copy-note").textContent = "منسخش — انسخه بإيدك"; }
      t.remove();
    }
  }

  /* ---------------- ربط ---------------- */
  function wire() {
    $("py-filter-all").addEventListener("click", function () { setFilter("all"); });
    $("py-filter-approved").addEventListener("click", function () { setFilter("approved"); });
    $("py-filter-rejected").addEventListener("click", function () { setFilter("rejected"); });
    $("py-export").addEventListener("click", exportLog);
    $("py-copy").addEventListener("click", copyIntro);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { wire(); boot(); });
  } else { wire(); boot(); }
})();
