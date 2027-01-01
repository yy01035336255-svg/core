/* أدوات المطوّر — الواجهة. المنطق كله في tools.js (window.DEVTOOLS). */
(function () {
  "use strict";
  var D = window.DEVTOOLS;
  var $ = function (id) { return document.getElementById(id); };
  var TOOLS = ["json", "regex", "hash", "b64", "jwt", "ids", "time", "sql", "cron"];

  /* ---------- تنقّل ---------- */
  function show(name) {
    TOOLS.forEach(function (t) {
      var sec = $("tool-" + t);
      if (sec) sec.hidden = t !== name;
    });
    var grid = $("grid"), hero = document.querySelector(".hero"), note = $("note");
    var isHome = !name;
    if (grid) grid.hidden = !isHome;
    if (hero) hero.hidden = !isHome;
    if (note) note.hidden = !isHome;
    if (name) window.scrollTo(0, 0);
    document.title = (isHome ? "أدوات المطوّر" : ($("tool-" + name).querySelector("h2").textContent)) + " — مستر يوسف";
  }
  function fromHash() {
    var h = String(location.hash || "").replace(/^#/, "");
    show(TOOLS.indexOf(h) > -1 ? h : "");
  }
  window.addEventListener("hashchange", fromHash);

  document.querySelectorAll("[data-open]").forEach(function (b) {
    b.addEventListener("click", function () {
      var t = b.getAttribute("data-open");
      if (location.hash !== "#" + t) location.hash = "#" + t; else show(t);
    });
  });
  document.querySelectorAll("[data-close]").forEach(function (b) {
    b.addEventListener("click", function () {
      history.replaceState(null, "", location.pathname);
      show("");
      window.scrollTo(0, 0);
    });
  });
  document.querySelectorAll("[data-clear]").forEach(function (b) {
    b.addEventListener("click", function () {
      var el = $(b.getAttribute("data-clear"));
      if (el) { el.value = ""; el.focus(); }
    });
  });

  /* ---------- نسخ ---------- */
  var toast = document.createElement("div");
  toast.className = "toast";
  document.body.appendChild(toast);
  function say(msg) {
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(say.t);
    say.t = setTimeout(function () { toast.classList.remove("show"); }, 1400);
  }
  function copyText(text) {
    if (!text) { say("مفيش حاجة تتنسخ"); return Promise.resolve(false); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { say("اتنسخ ✓"); return true; },
        function () { return legacy(); });
    }
    return Promise.resolve(legacy());
    function legacy() {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand("copy");
        document.body.removeChild(ta);
        say(ok ? "اتنسخ ✓" : "مش قادر أنسخ — حدّد وانسخ بإيدك");
        return ok;
      } catch (e) { say("مش قادر أنسخ — حدّد وانسخ بإيدك"); return false; }
    }
  }
  document.querySelectorAll("[data-copy]").forEach(function (b) {
    b.addEventListener("click", function () {
      var el = $(b.getAttribute("data-copy"));
      copyText(el ? el.value || el.textContent : "");
    });
  });

  function err(id, msg) { var e = $(id); if (e) e.textContent = msg || ""; }
  function res(k, v, rtl) {
    return '<div class="res"><span class="k">' + esc(k) + '</span><span class="v' + (rtl ? " rtl" : "") + '">' + esc(v) + "</span></div>";
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ---------- 1) JSON ---------- */
  function runJson(mode) {
    err("jsonErr", "");
    var r = D.formatJson($("jsonIn").value, mode);
    if (!r.ok) {
      $("jsonOut").value = "";
      $("jsonMeta").textContent = "";
      err("jsonErr", r.error);
      return r;
    }
    $("jsonOut").value = r.out;
    $("jsonMeta").textContent = r.nodes + " عنصر · " + r.bytes + " بايت · النوع: " + r.type;
    return r;
  }
  $("jsonPretty").addEventListener("click", function () { runJson("pretty"); });
  $("jsonMin").addEventListener("click", function () { runJson("min"); });
  $("jsonSort").addEventListener("click", function () { runJson("sort"); });

  /* ---------- 2) Regex ---------- */
  function runRegex() {
    err("reErr", "");
    var r = D.testRegex($("rePattern").value, $("reFlags").value, $("reText").value);
    var out = $("reOut");
    if (!r.ok) { out.innerHTML = ""; err("reErr", r.error); return r; }
    var html = '<div class="res"><span class="k">النتيجة</span><span class="v rtl">' +
      r.count + " مطابقة" + (r.truncated ? " (بيتعرض أول ٢٠٠)" : "") + "</span></div>";
    html += '<div class="hitline">' + r.highlighted.map(function (p) {
      return p.hit ? '<span class="hl">' + esc(p.t) + "</span>" : esc(p.t);
    }).join("") + "</div>";
    r.matches.slice(0, 20).forEach(function (m, i) {
      var g = m.groups && m.groups.length ? " · مجموعات: " + m.groups.map(function (x) { return x === undefined ? "—" : x; }).join(" | ") : "";
      html += res("#" + (i + 1) + " عند " + m.index, m.value + g);
    });
    out.innerHTML = html;
    return r;
  }
  $("reRun").addEventListener("click", runRegex);

  /* ---------- 3) Hash ---------- */
  async function runHash() {
    err("hashErr", "");
    var out = $("hashOut");
    var text = $("hashIn").value;
    var algos = ["sha256", "sha1", "sha512"];
    var html = "";
    for (var i = 0; i < algos.length; i++) {
      var r = await D.hashHex(algos[i], text);
      if (!r.ok) { err("hashErr", r.error); return r; }
      html += '<div class="res"><span class="k">' + r.algo + " · " + r.bytes + " بايت</span>" +
        '<span class="v">' + esc(r.hex) + "</span></div>";
    }
    out.innerHTML = html;
    return { ok: true, html: html };
  }
  $("hashRun").addEventListener("click", runHash);

  /* ---------- 4) Base64 / URL ---------- */
  function runB64(fn) {
    err("b64Err", "");
    var input = $("b64In").value;
    var r = D[fn](input);
    /* «فك» والنص اللي في الخانة مش Base64 (زي ما المستخدم ساب النص الأصلي):
       بنفكّ الناتج اللي فوق بدل ما نقوله «مش صالح». */
    if (!r.ok && fn === "b64Decode" && $("b64Out").value) {
      var fromOut = D.b64Decode($("b64Out").value);
      if (fromOut.ok) {
        $("b64In").value = $("b64Out").value;
        $("b64Out").value = fromOut.out;
        say("فكّيت الناتج");
        return fromOut;
      }
    }
    $("b64Out").value = r.ok ? r.out : "";
    if (!r.ok) err("b64Err", r.error);
    return r;
  }
  $("b64Enc").addEventListener("click", function () { runB64("b64Encode"); });
  $("b64Dec").addEventListener("click", function () { runB64("b64Decode"); });
  $("urlEnc").addEventListener("click", function () { runB64("urlEncode"); });
  $("urlDec").addEventListener("click", function () { runB64("urlDecode"); });

  /* ---------- 5) JWT ---------- */
  function runJwt() {
    err("jwtErr", "");
    var out = $("jwtOut");
    var r = D.decodeJwt($("jwtIn").value);
    if (!r.ok) { out.innerHTML = ""; err("jwtErr", r.error); return r; }
    var badge = r.state === "صالح" ? '<span class="badge ok">صالح</span>' :
      (r.state === "منتهي" ? '<span class="badge bad">منتهي</span>' : '<span class="badge">' + esc(r.state) + "</span>");
    var html = '<div class="res"><span class="k">الحالة</span><span class="v rtl">' + esc(r.state) + badge + "</span></div>";
    html += res("الخوارزمية", r.alg + (r.signed ? " · موقّع (٣ أجزاء)" : " · جزئين بس — مش موقّع"));
    if (r.exp) html += res("ينتهي في", new Date(r.exp * 1000).toISOString() + " · " + D.fromUnix(r.exp).cairo + " (القاهرة)", true);
    if (r.iat) html += res("اتعمل في", new Date(r.iat * 1000).toISOString(), true);
    html += res("Header", JSON.stringify(r.header, null, 2));
    html += res("Payload", JSON.stringify(r.payload, null, 2));
    out.innerHTML = html;
    return r;
  }
  $("jwtRun").addEventListener("click", runJwt);

  /* ---------- 6) UUID / password ---------- */
  $("uuidRun").addEventListener("click", function () {
    var n = Math.max(1, Math.min(20, Number($("uuidCount").value) || 1));
    var html = "";
    for (var i = 0; i < n; i++) html += res("UUID v4 #" + (i + 1), D.uuid4());
    $("uuidOut").innerHTML = html;
  });
  $("pwRun").addEventListener("click", function () {
    var r = D.password(Number($("pwLen").value) || 16, { symbols: $("pwSymbols").checked });
    $("pwOut").innerHTML = res("كلمة سر بطول " + r.length + " (من " + r.pool + " حرف)", r.out);
  });

  /* ---------- 7) Time ---------- */
  function showTime(r) {
    var html = res("Unix (ثواني)", String(r.unix));
    html += res("ISO / UTC", r.iso);
    html += res("بتوقيت القاهرة", r.cairo + " · " + r.dayName, true);
    $("timeOut").innerHTML = html;
  }
  function runTime() {
    err("timeErr", "");
    var raw = $("timeIn").value.trim();
    if (!raw) { $("timeOut").innerHTML = ""; err("timeErr", "اكتب رقم أو تاريخ الأول."); return { ok: false }; }
    var r = /^-?\d+$/.test(raw) ? D.fromUnix(raw) : D.fromDate(raw);
    if (!r.ok) { $("timeOut").innerHTML = ""; err("timeErr", r.error); return r; }
    showTime(r);
    return r;
  }
  $("timeRun").addEventListener("click", runTime);
  $("timeNow").addEventListener("click", function () {
    $("timeIn").value = String(Math.floor(Date.now() / 1000));
    runTime();
  });

  /* ---------- 8) SQL ---------- */
  $("sqlRun").addEventListener("click", function () {
    err("sqlErr", "");
    var r = D.formatSql($("sqlIn").value);
    $("sqlOut").value = r.ok ? r.out : "";
    $("sqlMeta").textContent = r.ok ? r.lines + " سطر" : "";
    if (!r.ok) err("sqlErr", r.error);
    return r;
  });

  /* ---------- 9) Cron ---------- */
  $("cronRun").addEventListener("click", function () {
    err("cronErr", "");
    var r = D.explainCron($("cronIn").value);
    if (!r.ok) { $("cronOut").innerHTML = ""; err("cronErr", r.error); return r; }
    $("cronOut").innerHTML = res("المعنى", r.text, true) +
      res("الحقول", r.fields.join("  |  ")) +
      res("عدد التشغيلات في اليوم", String(r.minutes * r.hours));
    return r;
  });

  /* ---------- التشغيل ---------- */
  fromHash();
  /* أوّل تشغيل تلقائي للأدوات اللي ليها مثال جاهز */
  if (location.hash === "#json") runJson("pretty");
  if (location.hash === "#regex") runRegex();
  if (location.hash === "#hash") runHash();
  if (location.hash === "#cron") $("cronRun").click();
  if (location.hash === "#sql") $("sqlRun").click();
})();
