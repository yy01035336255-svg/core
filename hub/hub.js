/* ============================================================
   مركز البرامج — مستر يوسف
   صفحة واحدة بتتغذّى من tools.json. تثبيت المفضّلة ووضع ليلي
   بيتحفظوا على الجهاز. كل كارت لينك حقيقي بيفتح في تاب لوحده.
   ============================================================ */

(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };

  var PINS = "hub.pins.v1";
  var THEME = "hub.theme.v1";

  var data = null;
  var pins = [];
  var activeGroup = "all";
  var query = "";

  /* ---------- أدوات ---------- */

  function lsGet(k) {
    try { return localStorage.getItem(k); } catch (e) { return null; }
  }
  function lsSet(k, v) {
    try { localStorage.setItem(k, v); return true; } catch (e) { return false; }
  }

  function norm(s) {
    return String(s == null ? "" : s).toLowerCase()
      .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/ة/g, "ه")
      .replace(/ؤ/g, "و")
      .replace(/ئ/g, "ي")
      .replace(/\s+/g, " ")
      .trim();
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  var toastTimer = null;
  function toast(text) {
    var t = $("toast");
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2200);
  }

  /* ---------- الثيم ---------- */

  function applyTheme(theme) {
    if (theme === "dark") document.documentElement.setAttribute("data-theme", "dark");
    else if (theme === "light") document.documentElement.setAttribute("data-theme", "light");
    else document.documentElement.removeAttribute("data-theme");

    var dark = theme === "dark" || (theme === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    $("theme-btn").textContent = dark ? "☀️" : "🌙";
    $("theme-btn").title = dark ? "الوضع النهاري" : "الوضع الليلي";
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#0a0f16" : "#f5f5f2");
  }

  function initTheme() {
    var saved = lsGet(THEME);
    applyTheme(saved === "dark" || saved === "light" ? saved : "auto");
    $("theme-btn").addEventListener("click", function () {
      var dark = document.documentElement.getAttribute("data-theme") === "dark" ||
        (!document.documentElement.getAttribute("data-theme") &&
          window.matchMedia("(prefers-color-scheme: dark)").matches);
      var next = dark ? "light" : "dark";
      lsSet(THEME, next);
      applyTheme(next);
    });
  }

  /* ---------- التثبيت ---------- */

  function initInstall() {
    var btn = $("install-btn");
    var promptEvent = null;
    window.addEventListener("beforeinstallprompt", function (e) {
      e.preventDefault();
      promptEvent = e;
      btn.hidden = false;
    });
    btn.addEventListener("click", function () {
      if (!promptEvent) { btn.hidden = true; return; }
      promptEvent.prompt();
      promptEvent = null;
      btn.hidden = true;
    });
    window.addEventListener("appinstalled", function () { btn.hidden = true; });
  }

  /* ---------- الكروت ---------- */

  function card(tool) {
    var pinned = pins.indexOf(tool.id) !== -1;
    return '<article class="card" style="--c:' + esc(tool.color) + '" data-id="' + esc(tool.id) + '">' +
      '<a class="clink" href="' + esc(tool.url || ("open.html?t=" + encodeURIComponent(tool.id))) + '" target="_blank" rel="noopener">' +
      '<span class="tile" aria-hidden="true">' + esc(tool.emoji) + "</span>" +
      '<span class="cname">' + esc(tool.name) + "</span>" +
      '<span class="cdesc">' + esc(tool.desc) + "</span>" +
      (tool.login ? '<span class="lock">محتاجة دخول</span>' : "") +
      "</a>" +
      '<button class="pin" type="button" data-pin="' + esc(tool.id) + '" aria-pressed="' + (pinned ? "true" : "false") +
      '" aria-label="تثبيت ' + esc(tool.name) + '" title="ثبّت الأداة فوق">' + (pinned ? "★" : "☆") + "</button>" +
      "</article>";
  }

  function matches(tool, group) {
    if (activeGroup !== "all" && tool.g !== activeGroup) return false;
    if (!query) return true;
    var hay = norm([tool.name, tool.desc, tool.id, group ? group.name : ""].join(" "));
    var words = norm(query).split(" ").filter(Boolean);
    for (var i = 0; i < words.length; i++) {
      if (hay.indexOf(words[i]) === -1) return false;
    }
    return true;
  }

  function render() {
    if (!data) return;
    var groups = data.groups || [];
    var tools = data.tools || [];
    var byGroup = {};
    groups.forEach(function (g) { byGroup[g.id] = []; });

    var shown = 0;
    tools.forEach(function (t) {
      var g = groups.filter(function (x) { return x.id === t.g; })[0];
      if (!g) return;
      if (matches(t, g)) { byGroup[t.g].push(t); shown++; }
    });

    // المثبّتة
    var pinnedTools = pins.map(function (id) {
      return tools.filter(function (t) { return t.id === id; })[0];
    }).filter(function (t) { return t && matches(t, groups.filter(function (g) { return g.id === t.g; })[0]); });

    var psec = $("pinned-sec");
    if (pinnedTools.length && query === "") {
      psec.hidden = false;
      $("pinned-count").textContent = String(pinnedTools.length);
      $("pinned-grid").innerHTML = pinnedTools.map(card).join("");
    } else {
      psec.hidden = true;
      $("pinned-grid").innerHTML = "";
    }

    // المجموعات
    var html = groups.map(function (g) {
      var list = byGroup[g.id] || [];
      if (!list.length) return "";
      return '<section class="group" id="g-' + esc(g.id) + '" style="--g:' + esc(g.color) + '">' +
        '<div class="group-head">' +
        '<span class="group-emoji" aria-hidden="true">' + esc(g.emoji) + "</span>" +
        "<h2>" + esc(g.name) + "</h2>" +
        '<span class="group-sub">' + esc(g.desc || "") + "</span>" +
        '<span class="group-count">' + list.length + "</span>" +
        "</div>" +
        '<div class="grid">' + list.map(card).join("") + "</div>" +
        "</section>";
    }).join("");

    $("groups").innerHTML = html;
    $("empty").hidden = !(shown === 0 && query !== "");
    $("brand-sub").textContent = "مركز البرامج · " + tools.length + " أداة";
    $("ver").textContent = "v" + (data.version || "1.0");
  }

  /* ---------- الشرائح ---------- */

  function renderChips() {
    if (!data) return;
    var items = [{ id: "all", name: "الكل", emoji: "▦" }].concat(data.groups || []);
    $("chips").innerHTML = items.map(function (g) {
      return '<button class="chip' + (activeGroup === g.id ? " on" : "") + '" type="button" data-group="' +
        esc(g.id) + '">' + esc(g.emoji) + " " + esc(g.name) + "</button>";
    }).join("");
  }

  /* ---------- التثبيت في الأعلى ---------- */

  function togglePin(id) {
    var i = pins.indexOf(id);
    if (i === -1) {
      pins.unshift(id);
      toast("اتثبّتت فوق");
    } else {
      pins.splice(i, 1);
      toast("اتشالت من المثبّتة");
    }
    lsSet(PINS, JSON.stringify(pins));
    render();
  }

  /* ---------- التشغيل ---------- */

  function load() {
    $("error").hidden = true;
    fetch("tools.json", { cache: "no-cache" })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (json) {
        data = json;
        renderChips();
        render();
      })
      .catch(function () {
        $("error").hidden = false;
        $("groups").innerHTML = "";
      });
  }

  function bind() {
    var q = $("q");

    q.addEventListener("input", function () {
      query = q.value.trim();
      $("clear").hidden = !query;
      render();
    });

    q.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { q.value = ""; query = ""; $("clear").hidden = true; render(); q.blur(); }
    });

    $("clear").addEventListener("click", function () {
      q.value = "";
      query = "";
      $("clear").hidden = true;
      render();
      q.focus();
    });

    $("empty-clear").addEventListener("click", function () {
      q.value = "";
      query = "";
      $("clear").hidden = true;
      render();
    });

    $("retry").addEventListener("click", load);

    $("chips").addEventListener("click", function (e) {
      var chip = e.target.closest("[data-group]");
      if (!chip) return;
      activeGroup = chip.getAttribute("data-group");
      renderChips();
      render();
      var target = activeGroup === "all" ? document.body : document.getElementById("g-" + activeGroup);
      if (target && target !== document.body) target.scrollIntoView({ behavior: "smooth", block: "start" });
      else window.scrollTo({ top: 0, behavior: "smooth" });
    });

    document.addEventListener("click", function (e) {
      var pin = e.target.closest("[data-pin]");
      if (!pin) return;
      e.preventDefault();
      e.stopPropagation();
      togglePin(pin.getAttribute("data-pin"));
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "/" && document.activeElement !== q) {
        e.preventDefault();
        q.focus();
        q.select();
      }
    });

    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function () {
      var saved = lsGet(THEME);
      if (!saved) applyTheme("auto");
    });
  }

  function boot() {
    var raw = lsGet(PINS);
    if (raw) {
      try {
        var arr = JSON.parse(raw);
        if (Array.isArray(arr)) pins = arr.filter(function (x) { return typeof x === "string"; });
      } catch (e) { pins = []; }
    }
    initTheme();
    initInstall();
    bind();
    load();
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(function () {});
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
