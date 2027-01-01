/* ============================================================
   المهارات — app.js
   ------------------------------------------------------------
   مصدر واحد: data/skills.json (مولّد بـbuild.mjs).
   الصفحة مجموعات: كل تصنيف كارت واحد بيتفتح ويقفل، فيه عدّاد ومفتاح
   للمجموعة كلها، وتحته مهاراته بمفتاح لكل واحدة.
   مفيش تنفيذ هنا: كل تشغيل بيتبعت لـsandbox.html في iframe معزول.
   ============================================================ */
(function () {
  "use strict";

  var SW_KEY = "skills.switches.v1";
  var GR_KEY = "skills.groups.v1";
  var OPEN_KEY = "skills.open.v1";
  var LEDGER_KEY = "skills.ledger.v1";
  var RUN_TIMEOUT = 11000;

  var $ = function (id) { return document.getElementById(id); };
  var state = { all: [], q: "", cat: "", st: "", sort: "prio", limit: 40 };
  var switches = load(SW_KEY, {});
  var groups = load(GR_KEY, {});
  var open = load(OPEN_KEY, {});
  var ledger = load(LEDGER_KEY, {});
  var sandbox = $("sandbox");
  var pending = null;

  function load(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key) || "null"); return v && typeof v === "object" ? v : fallback; }
    catch (e) { return fallback; }
  }
  function save(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {} }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function groupOn(cat) { return groups[cat] !== false; }
  function isOn(s) { return groupOn(s.cat) && switches[s.id] !== false; }
  function isOpen(cat) { return open[cat] !== false; }

  function whyOf(s) {
    if (s.why) return s.why;
    if (s.status === "شغالة") return "مربوطة، مجانية، من غير مفتاح — آخر فحص نجح.";
    if (s.status === "معطّلة") return "مربوطة بس آخر فحص فشل.";
    if (s.status === "محتاجة ربط") return "محتاجة مفتاح أو تسجيل من حسابك.";
    return "متجمّعة من كتالوج — لسه مش مربوطة.";
  }
  function hrefLabelOf(s) { return s.hrefLabel || (s.run ? "افتح الـAPI" : "افتح"); }

  /* ---------- الترتيب ---------- */
  function score(id) {
    var l = ledger[id];
    if (!l || !l.runs) return -1;
    var succ = l.ok / l.runs;
    var avg = l.msSum / l.runs;
    var speed = 1 / (1 + avg / 1000);
    var use = l.runs / (l.runs + 3);
    return succ * 0.5 + speed * 0.3 + use * 0.2;
  }
  function statsText(id) {
    var l = ledger[id];
    if (!l || !l.runs) return "متشغّلتش من هنا لسه";
    return "تشغيل " + l.runs + " · نجاح " + Math.round((l.ok / l.runs) * 100) + "% · متوسط " + Math.round(l.msSum / l.runs) + "ms";
  }
  function statusClass(s) {
    return s === "شغالة" ? "work" : s === "محتاجة ربط" ? "need" : s === "معطّلة" ? "bad" : "coll";
  }

  /* ---------- كارت المهارة ---------- */
  function card(s) {
    var on = isOn(s);
    var el = document.createElement("article");
    el.className = "card" + (on ? "" : " off");

    var head = document.createElement("div");
    head.className = "card-h";
    head.innerHTML = '<h3>' + esc(s.name) + "</h3>" +
      '<label class="sw" title="تشغيل/إيقاف">' +
        '<input type="checkbox" ' + (switches[s.id] !== false ? "checked" : "") + ' aria-label="تشغيل ' + esc(s.name) + '">' +
        '<span class="track"><span class="knob"></span></span>' +
      "</label>";
    el.appendChild(head);

    var desc = document.createElement("p");
    desc.className = "desc";
    desc.textContent = s.desc || "";
    el.appendChild(desc);

    var tags = document.createElement("div");
    tags.className = "tags";
    tags.innerHTML = '<span class="st ' + statusClass(s.status) + '">' + esc(s.status) + "</span>" +
      '<span class="tag">' + esc(s.layer) + "</span>" +
      (s.auth && !/^(—|none|no)$/i.test(s.auth) ? '<span class="tag">مفتاح</span>' : "");
    el.appendChild(tags);

    var why = document.createElement("p");
    why.className = "why";
    why.textContent = whyOf(s);
    el.appendChild(why);

    var stats = document.createElement("p");
    stats.className = "stats";
    stats.textContent = statsText(s.id);
    el.appendChild(stats);

    var row = document.createElement("div");
    row.className = "row";
    if (!groupOn(s.cat)) {
      var g = document.createElement("span");
      g.className = "stats";
      g.textContent = "المجموعة مقفولة — افتحها الأول.";
      row.appendChild(g);
    } else if (switches[s.id] === false) {
      var off = document.createElement("span");
      off.className = "stats";
      off.textContent = "موقوفة — شغّل المفتاح الأول.";
      row.appendChild(off);
    } else if (s.run && s.run.url) {
      var runBtn = document.createElement("button");
      runBtn.className = "btn";
      runBtn.type = "button";
      runBtn.textContent = "شغّل";
      runBtn.addEventListener("click", function () { runSkill(s); });
      row.appendChild(runBtn);
      row.appendChild(link(s.href, hrefLabelOf(s), true));
    } else {
      row.appendChild(link(s.href, hrefLabelOf(s), false));
    }
    el.appendChild(row);

    head.querySelector("input").addEventListener("change", function (e) {
      switches[s.id] = e.target.checked;
      save(SW_KEY, switches);
      render();
    });
    return el;
  }

  function link(href, label, ghost) {
    var a = document.createElement("a");
    a.className = "btn" + (ghost ? " ghost" : "");
    a.href = href || "#";
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = label;
    return a;
  }

  /* ---------- مجموعة ---------- */
  var GROUP_ORDER = ["المنصة", "البرمجة", "الذكاء الاصطناعي", "البحث", "الأمن السيبراني", "المحتوى", "السوشيال ميديا", "أخرى"];

  function groupBlock(cat, list) {
    var work = list.filter(function (s) { return s.status === "شغالة"; }).length;
    var gOn = groupOn(cat);
    var gOpen = isOpen(cat) || !!state.q || !!state.st;

    var box = document.createElement("section");
    box.className = "group" + (gOn ? "" : " off") + (gOpen ? " open" : "");

    var head = document.createElement("div");
    head.className = "g-head";
    head.innerHTML =
      '<button class="g-toggle" type="button" aria-expanded="' + (gOpen ? "true" : "false") + '">' +
        '<span class="g-arrow">' + (gOpen ? "▾" : "▸") + "</span>" +
        '<span class="g-name">' + esc(cat) + "</span>" +
        '<span class="g-count">' + list.length + "</span>" +
        '<span class="g-work">' + work + " شغالة</span>" +
      "</button>" +
      '<label class="sw" title="تشغيل/إيقاف المجموعة">' +
        '<input type="checkbox" ' + (gOn ? "checked" : "") + ' aria-label="تشغيل مجموعة ' + esc(cat) + '">' +
        '<span class="track"><span class="knob"></span></span>' +
      "</label>";
    box.appendChild(head);

    var body = document.createElement("div");
    body.className = "g-body";
    if (gOpen) {
      var shown = list.slice(0, state.limit);
      shown.forEach(function (s) { body.appendChild(card(s)); });
      if (list.length > shown.length) {
        var more = document.createElement("button");
        more.className = "more";
        more.type = "button";
        more.textContent = "شوف " + Math.min(40, list.length - shown.length) + " كمان (" + (list.length - shown.length) + " فاضل)";
        more.addEventListener("click", function () { state.limit += 40; render(); });
        body.appendChild(more);
      }
    }
    box.appendChild(body);

    head.querySelector(".g-toggle").addEventListener("click", function () {
      open[cat] = !isOpen(cat);
      save(OPEN_KEY, open);
      render();
    });
    head.querySelector("input").addEventListener("change", function (e) {
      groups[cat] = e.target.checked;
      save(GR_KEY, groups);
      render();
    });
    return box;
  }

  /* ---------- الرسم ---------- */
  function render() {
    var filtered = state.all.filter(function (s) {
      if (state.cat && s.cat !== state.cat) return false;
      if (state.st && s.status !== state.st) return false;
      if (state.q) {
        var hay = (s.name + " " + s.desc + " " + s.cat + " " + s.layer + " " + s.status).toLowerCase();
        if (hay.indexOf(state.q) === -1) return false;
      }
      return true;
    });

    var order = { "شغالة": 0, "محتاجة ربط": 1, "متجمّعة": 2, "معطّلة": 3 };
    filtered.sort(function (a, b) {
      if (state.sort === "name") return a.name.localeCompare(b.name, "ar");
      /* الافتراضي: الشغال الأول، وبعده الأقوى، وبعده الاسم */
      var o = (order[a.status] || 9) - (order[b.status] || 9);
      if (o) return o;
      var d = score(b.id) - score(a.id);
      if (Math.abs(d) > 1e-9) return d;
      var pl = a.name.length - b.name.length;
      if (pl) return pl;
      return a.name.localeCompare(b.name, "ar");
    });

    var byCat = {};
    filtered.forEach(function (s) { (byCat[s.cat] = byCat[s.cat] || []).push(s); });

    var wrap = $("grid");
    wrap.innerHTML = "";
    var cats = GROUP_ORDER.filter(function (c) { return byCat[c]; });
    Object.keys(byCat).forEach(function (c) { if (cats.indexOf(c) === -1) cats.push(c); });
    cats.forEach(function (c) { wrap.appendChild(groupBlock(c, byCat[c])); });

    $("empty").hidden = filtered.length > 0;
    $("shown").textContent = filtered.length + " مهارة في " + cats.length + " مجموعة";
  }

  function counters(t) {
    $("c-all").textContent = t.all;
    $("c-work").textContent = t.working;
    $("c-need").textContent = t.needs;
    $("c-coll").textContent = t.collected;
    $("c-bad").textContent = t.broken;
  }

  /* ---------- التنفيذ في صندوق معزول ---------- */
  function nonce() { return "n" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  window.addEventListener("message", function (e) {
    if (!pending || !e.data || e.data.type !== "result" || e.data.nonce !== pending.nonce) return;
    finish(e.data);
  });

  function finish(res) {
    var job = pending;
    if (!job) return;
    pending = null;
    clearTimeout(job.timer);

    var l = ledger[job.id] || { runs: 0, ok: 0, msSum: 0, lastAt: 0 };
    l.runs++; if (res.ok) l.ok++; l.msSum += (res.ms || 0); l.lastAt = Date.now();
    ledger[job.id] = l;
    save(LEDGER_KEY, ledger);

    var out = $("run-out");
    if (res.ok) {
      out.textContent = "نجح · HTTP " + res.code + " · " + res.ms + "ms\n\n" + (res.sample || "");
    } else {
      out.textContent = "فشل · " + (res.code ? "HTTP " + res.code + " · " : "") + res.ms + "ms\n" + (res.error || "");
    }
    $("run-name").textContent = job.name + " — " + (res.ok ? "شغالة" : "فشلت");
    render();
  }

  function runSkill(s) {
    if (!isOn(s)) return;
    if (pending) { clearTimeout(pending.timer); pending = null; }
    var n = nonce();
    $("panel").hidden = false;
    $("run-name").textContent = s.name;
    $("run-out").textContent = "بشتغل في صندوق معزول…";
    var timer = setTimeout(function () {
      if (!pending || pending.nonce !== n) return;
      finish({ ok: false, code: 0, ms: RUN_TIMEOUT, error: "الصندوق مردّش في الوقت المسموح (11 ثانية)." });
    }, RUN_TIMEOUT);
    pending = { id: s.id, name: s.name, nonce: n, timer: timer };
    try {
      sandbox.contentWindow.postMessage({ type: "run", url: s.run.url, nonce: n }, "*");
    } catch (e) {
      finish({ ok: false, code: 0, ms: 0, error: "الصندوق مش جاهز: " + e.message });
    }
  }

  /* ---------- التحميل ---------- */
  function boot(data) {
    state.all = data.skills || [];
    counters(data.totals || { all: 0, working: 0, needs: 0, collected: 0, broken: 0 });

    var catSel = $("cat");
    GROUP_ORDER.forEach(function (name) {
      var n = state.all.filter(function (s) { return s.cat === name; }).length;
      if (!n) return;
      var o = document.createElement("option");
      o.value = name; o.textContent = name + " (" + n + ")";
      catSel.appendChild(o);
    });

    var when = data.generated ? new Date(data.generated) : null;
    var srcs = (data.sources || []).map(function (s) { return s.name + ": " + s.count; }).join(" · ");
    $("meta").textContent = "آخر تحديث للسجل: " + (when ? when.toLocaleString("ar-EG-u-nu-latn") : "—") + (srcs ? " · " + srcs : "") + " · الرقم الكبير إجمالي المسجّل؛ اللي بيشتغل فعلًا هو اللي مكتوب عليه «شغالة».";

    $("q").addEventListener("input", function (e) { state.q = e.target.value.trim().toLowerCase(); render(); });
    catSel.addEventListener("change", function (e) { state.cat = e.target.value; render(); });
    $("st").addEventListener("change", function (e) { state.st = e.target.value; render(); });
    $("sort").addEventListener("change", function (e) { state.sort = e.target.value; render(); });
    $("run-close").addEventListener("click", function () { $("panel").hidden = true; });
    $("open-all").addEventListener("click", function () {
      /* لو فيه أي قسم مفتوح → اقفل الكل، ولو كله مقفول → افتح الكل */
      var anyOpen = GROUP_ORDER.some(function (c) { return open[c] !== false; });
      GROUP_ORDER.forEach(function (c) { open[c] = !anyOpen; });
      save(OPEN_KEY, open);
      render();
    });
    render();
  }

  fetch("data/skills.json?t=" + Date.now(), { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(boot)
    .catch(function (e) {
      $("meta").textContent = "مقدرتش أقرا سجل المهارات (data/skills.json): " + e.message;
      $("empty").hidden = false;
      $("empty").textContent = "السجل مش موجود — شغّل node skills/build.mjs.";
    });
})();
