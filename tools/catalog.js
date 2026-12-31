/* كتالوج الأدوات — بيقرا catalog.json ويرسمه. مفيش أداة وهمية:
   زرار «افتح» بيروح للصفحة أو للشاشة، وزرار «جرّب» بينادي المسار فعلًا ويورّي الرد. */
(function () {
  "use strict";

  var SITE = "https://yy01035336255-svg.github.io/core/";
  var WORKER = "https://core.yy01035336255.workers.dev";
  var data = null;
  var filter = "all";
  var query = "";

  var $ = function (id) { return document.getElementById(id); };
  var num = function (n) { return Number(n || 0).toLocaleString("en-US"); };
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };

  function badgeClass(status) {
    if (status.indexOf("تسجيل دخول") !== -1) return "gate";
    if (status.indexOf("شغال") === 0) return "ok";
    if (status === "محتاج مفتاح") return "key";
    if (status === "مش جاهز" || status === "مش متوصّل" || status === "فيه مشكلة") return "no";
    return "";
  }

  function cards() {
    var c = data.counts;
    var items = [
      { k: "إجمالي الأدوات", v: c.total, n: num(c.screens) + " شاشة · " + num(c.pages) + " صفحة · " + num(c.apis) + " API" },
      { k: "شغال", v: c.working, n: "منهم " + num(c.gated) + " بيسألوا تسجيل دخول" },
      { k: "مش جاهز", v: c.not_ready, n: "مفيش مسار أو مفتاح" },
      { k: "موقوف", v: c.switched_off, n: "خدمة مقفولة من الإعدادات" },
      { k: "مكرر اتدمج", v: c.duplicates, n: "أداة كانت في مكانين" },
      { k: "مسارات من غير سياسة", v: (data.checks.routes_without_policy || []).length, n: "بتمشي على الافتراضي: مشرف" }
    ];
    $("cards").innerHTML = items.map(function (i) {
      return '<div class="card"><div class="k">' + esc(i.k) + '</div><div class="v">' + num(i.v) + '</div><div class="n">' + esc(i.n) + "</div></div>";
    }).join("");
  }

  function chips() {
    var c = data.counts;
    var list = [
      ["all", "الكل", c.total],
      ["working", "شغال", c.working],
      ["not_ready", "مش جاهز", c.not_ready],
      ["screen", "شاشات", c.screens],
      ["page", "صفحات", c.pages],
      ["api", "API", c.apis]
    ];
    $("chips").innerHTML = list.map(function (x) {
      return '<button class="chip" type="button" data-f="' + x[0] + '" aria-pressed="' + (filter === x[0]) + '">' +
        esc(x[1]) + " " + num(x[2]) + "</button>";
    }).join("");
  }

  function matches(t) {
    if (filter === "working" && t.status.indexOf("شغال") !== 0) return false;
    if (filter === "not_ready" && !(t.status === "مش جاهز" || t.status === "مش متوصّل" || t.status === "فيه مشكلة" || t.status === "محتاج مفتاح")) return false;
    if (filter === "screen" && t.kind.indexOf("شاشة") === -1) return false;
    if (filter === "page" && t.kind.indexOf("صفحة") === -1) return false;
    if (filter === "api" && t.kind.indexOf("API") === -1) return false;
    if (!query) return true;
    var hay = [t.name, t.desc, t.group, t.where, t.roles, t.status].join(" ").toLowerCase();
    return hay.indexOf(query) !== -1;
  }

  function actionFor(t) {
    var out = (t.hrefs || []).map(function (h) {
      if (h.try) return '<button class="btn" type="button" data-try="' + esc(h.try) + '">جرّب</button>';
      return '<a class="btn" href="' + esc(h.href) + '" target="_blank" rel="noopener">' + esc(h.label) + "</a>";
    }).join(" ");
    return out || '<span class="out">مفيش مكان يتفتح</span>';
  }

  function render() {
    var rows = data.tools.filter(matches);
    $("rows").innerHTML = rows.map(function (t) {
      var b = badgeClass(t.status);
      return "<tr>" +
        '<td data-th="الاسم"><div class="name">' + esc(t.name) + "<small>" + esc(t.kind + " · " + t.group) + "</small></div></td>" +
        '<td data-th="بيعمل إيه"><div class="desc">' + esc(t.desc) + "</div></td>" +
        '<td data-th="شغال ولا لأ"><span class="badge ' + b + '">' + esc(t.status) + '</span><div class="out">' + esc(t.why) + "</div></td>" +
        '<td data-th="مين مسموح له"><div class="role">' + esc(t.roles.split(" — ")[0]) + "<small>" + esc(t.roles.split(" — ").slice(1).join(" ")) + "</small></div></td>" +
        '<td data-th="المكان"><div class="desc">' + esc((t.places || [t.where]).join(" + ")) + "</div>" + actionFor(t) + '<div class="out" data-out="' + esc(t.where) + '"></div></td>' +
        "</tr>";
    }).join("");
    $("empty").hidden = rows.length > 0;
  }

  /* الفحص الحقيقي: بننادي المسار وبنكتب اللي رجع، حتى لو رفض */
  document.addEventListener("click", function (e) {
    var chip = e.target.closest("[data-f]");
    if (chip) { filter = chip.getAttribute("data-f"); chips(); render(); return; }

    var btn = e.target.closest("[data-try]");
    if (!btn) return;
    var path = btn.getAttribute("data-try");
    var box = document.querySelector('[data-out="' + path.replace(/"/g, '\\"') + '"]');
    btn.disabled = true;
    if (box) { box.className = "out"; box.textContent = "بينادي " + path + " …"; }
    var started = Date.now();
    fetch(WORKER + path, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(12000) })
      .then(function (res) {
        return res.text().then(function (text) {
          var ms = Date.now() - started;
          var shown = text.length > 160 ? text.slice(0, 160) + "…" : text;
          if (box) {
            box.className = "out" + (res.ok ? "" : " err");
            box.innerHTML = "<b>HTTP " + res.status + "</b> · " + ms + " مللي · " + esc(shown || "رد فاضي");
          }
        });
      })
      .catch(function (error) {
        if (box) { box.className = "out err"; box.textContent = "الطلب ماقدرش يكمل: " + (error && error.message || error); }
      })
      .then(function () { btn.disabled = false; });
  });

  $("q").addEventListener("input", function (e) { query = e.target.value.trim().toLowerCase(); render(); });

  fetch("catalog.json", { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(function (d) {
      data = d;
      $("stamp").textContent = (d.generated_at || "").replace("T", " ").slice(0, 16) + " UTC";
      cards(); chips(); render();
    })
    .catch(function (error) {
      $("cards").innerHTML = '<div class="card"><div class="k">الملف ماقرأش</div><div class="v">!</div><div class="n">' + esc(error.message) + "</div></div>";
    });
})();
