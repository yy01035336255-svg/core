/* ============================================================
   بوت الويب — سكربت واحد بيتحط في أي موقع.
   ------------------------------------------------------------
   الاستخدام (اللي صفحة الأدوات بتطلّعه جاهز):
     <script src="https://yy01035336255-svg.github.io/core/bots/widget.js?v=1"
             data-bot="الإعدادات-المشفّرة"></script>

   بيشتغل كله جوّه المتصفح: مفيش سيرفر، مفيش مفتاح، مفيش طلبات برّه.
   الإعدادات بتيجي مشفّرة جوه الوسم نفسه، والبوت بيجاوب من قايمة الأسئلة.
   ============================================================ */
(function () {
  "use strict";
  if (window.BOTWIDGET) return;

  /* ---------- فك الإعدادات ---------- */
  function fromB64Url(text) {
    var s = String(text || "").replace(/-/g, "+").replace(/_/g, "/");
    var pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
    var bin = atob(s + pad);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function decode(code) {
    try {
      var cfg = JSON.parse(fromB64Url(code));
      if (!cfg || !Array.isArray(cfg.entries)) return null;
      return cfg;
    } catch (e) { return null; }
  }

  /* ---------- تطبيع ومطابقة (نسخة مستقلة عشان السكربت يشتغل لوحده) ---------- */
  var STOP = ["من", "في", "على", "عن", "الى", "إلى", "هو", "هي", "انا", "انت", "ازاي", "إزاي", "ايه", "إيه", "هل", "لو", "مع", "عايز", "عاوز", "ممكن", "يا", "ده", "دي"];
  function norm(t) {
    return String(t == null ? "" : t).toLowerCase()
      .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
      .replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
  }
  function toks(t) { return norm(t).split(" ").filter(function (w) { return w.length > 1; }); }
  function scoreKey(qn, qt, key) {
    var k = norm(key);
    if (!k) return 0;
    if (qn === k) return 3;
    if (k.length >= 3 && qn.indexOf(k) > -1) return 2 + k.length / 50;
    if (qn.length >= 4 && k.indexOf(qn) > -1) return 1.6;
    var kt = toks(k).filter(function (w) { return STOP.indexOf(w) === -1; });
    if (!kt.length) return 0;
    var hit = kt.filter(function (w) { return qt.indexOf(w) > -1; }).length;
    return (hit / kt.length) * 1.5;
  }
  function answer(cfg, question) {
    var qn = norm(question);
    if (!qn) return cfg.fallback || "اكتب سؤالك الأول.";
    var qt = toks(question).filter(function (w) { return STOP.indexOf(w) === -1; });
    var best = "", bestScore = 0;
    (cfg.entries || []).forEach(function (e) {
      if (!e || !e.a) return;
      var keys = (e.keys && e.keys.length) ? e.keys : [e.q];
      var s = 0;
      keys.forEach(function (k) { s = Math.max(s, scoreKey(qn, qt, k)); });
      if (s > bestScore) { bestScore = s; best = e.a; }
    });
    return bestScore >= 1.2 ? best : (cfg.fallback || "مش عندي إجابة للسؤال ده.");
  }

  /* ---------- الرسم ---------- */
  var CSS = ""
    + ".bw-wrap{position:fixed;left:16px;right:auto;bottom:16px;z-index:2147483000;font-family:'Noto Kufi Arabic','Segoe UI',Tahoma,system-ui,sans-serif;direction:rtl}"
    + ".bw-bubble{width:56px;height:56px;border-radius:50%;border:0;background:#111;color:var(--accent, #111);font-size:22px;cursor:pointer;box-shadow:0 10px 24px rgba(0,0,0,.22);display:grid;place-items:center}"
    + ".bw-panel{position:fixed;left:16px;right:auto;bottom:84px;width:min(340px,calc(100vw - 32px));max-height:min(520px,70vh);background:#fffdf7;border:1px solid #f0e9d8;border-radius:18px;box-shadow:0 18px 44px rgba(0,0,0,.18);display:flex;flex-direction:column;overflow:hidden;z-index:2147483000}"
    + ".bw-panel[hidden]{display:none}"
    + ".bw-head{display:flex;align-items:center;gap:8px;padding:10px 12px;background:#111;color:#fff}"
    + ".bw-head b{font-size:.86rem;font-weight:800}"
    + ".bw-head .bw-x{margin-inline-start:auto;background:transparent;border:0;color:#fff;font-size:18px;cursor:pointer;width:36px;height:36px;border-radius:9px}"
    + ".bw-body{padding:10px;overflow:auto;display:flex;flex-direction:column;gap:8px;background:#fffdf7;flex:1 1 auto}"
    + ".bw-msg{max-width:85%;padding:8px 11px;border-radius:14px;font-size:.82rem;line-height:1.6;white-space:pre-wrap;word-break:break-word}"
    + ".bw-bot{align-self:flex-start;background:#fff;border:1px solid #f0e9d8;color:var(--ink, #1c1c1c);border-radius:14px 14px 14px 4px}"
    + ".bw-me{align-self:flex-end;background:#111;color:#fff;border-radius:14px 14px 4px 14px}"
    + ".bw-chips{display:flex;flex-wrap:wrap;gap:6px;padding:0 10px 8px}"
    + ".bw-chip{min-height:36px;padding:6px 10px;border-radius:999px;border:1px solid #f0e9d8;background:#fff;font-size:.74rem;font-weight:700;color:var(--ink, #1c1c1c);cursor:pointer}"
    + ".bw-form{display:flex;gap:6px;padding:8px 10px;border-top:1px solid #f0e9d8;background:#fff}"
    + ".bw-form input{flex:1 1 auto;min-height:44px;padding:8px 11px;border:1px solid #f0e9d8;border-radius:11px;font:inherit;font-size:.84rem;background:#fffdf7;color:var(--ink, #1c1c1c)}"
    + ".bw-form button{min-width:52px;min-height:44px;border-radius:11px;border:0;background:#111;color:var(--ink, #1c1c1c);font-weight:900;cursor:pointer}"
    + ".bw-foot{font-size:.62rem;color:var(--muted, #5a5850);text-align:center;padding:0 0 7px;background:#fff}";

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  var state = { cfg: null, mounted: false };

  function mount(cfg, opts) {
    if (!cfg || !Array.isArray(cfg.entries)) return null;
    if (state.mounted) return state.ui;
    var style = document.createElement("style");
    style.textContent = CSS;
    document.head.appendChild(style);

    var wrap = el("div", "bw-wrap");
    var bubble = el("button", "bw-bubble");
    bubble.type = "button";
    bubble.setAttribute("aria-label", "افتح " + (cfg.name || "بوت المساعدة"));
    bubble.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 5.5a2.5 2.5 0 012.5-2.5h10a2.5 2.5 0 012.5 2.5v7a2.5 2.5 0 01-2.5 2.5H9.8l-5.3 4z"/><circle cx="9" cy="9" r=".9" fill="currentColor" stroke="none"/><circle cx="12.4" cy="9" r=".9" fill="currentColor" stroke="none"/><circle cx="15.8" cy="9" r=".9" fill="currentColor" stroke="none"/></svg>';

    var panel = el("div", "bw-panel");
    panel.hidden = true;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", cfg.name || "بوت المساعدة");

    var head = el("div", "bw-head");
    head.appendChild(el("b", "", cfg.name || "بوت المساعدة"));
    var x = el("button", "bw-x", "×");
    x.type = "button";
    x.setAttribute("aria-label", "اقفل");
    head.appendChild(x);

    var body = el("div", "bw-body");
    var chips = el("div", "bw-chips");
    var form = el("form", "bw-form");
    var input = document.createElement("input");
    input.type = "text";
    input.placeholder = "اكتب سؤالك…";
    input.setAttribute("aria-label", "سؤالك");
    var send = el("button", "", "ابعت");
    send.type = "submit";
    form.appendChild(input);
    form.appendChild(send);
    var foot = el("div", "bw-foot", "بوت ويب · بيشتغل على جهازك");

    panel.appendChild(head);
    panel.appendChild(body);
    panel.appendChild(chips);
    panel.appendChild(form);
    panel.appendChild(foot);
    wrap.appendChild(bubble);
    document.body.appendChild(wrap);
    document.body.appendChild(panel);

    var greeted = false;
    function add(text, mine) {
      var m = el("div", "bw-msg " + (mine ? "bw-me" : "bw-bot"), text);
      body.appendChild(m);
      body.scrollTop = body.scrollHeight;
      return m;
    }
    function ask(q) {
      if (!String(q || "").trim()) return;
      add(q, true);
      var a = answer(cfg, q);
      setTimeout(function () { add(a, false); }, 220);
      input.value = "";
    }
    (cfg.entries || []).slice(0, 3).forEach(function (e) {
      if (!e.q) return;
      var c = el("button", "bw-chip", e.q);
      c.type = "button";
      c.addEventListener("click", function () { ask(e.q); });
      chips.appendChild(c);
    });
    function open() {
      panel.hidden = false;
      bubble.setAttribute("aria-expanded", "true");
      if (!greeted) { add(cfg.greeting || "أهلاً بيك! اسأل وأنا أجاوب.", false); greeted = true; }
      input.focus();
    }
    function close() { panel.hidden = true; bubble.setAttribute("aria-expanded", "false"); }
    bubble.addEventListener("click", function () { panel.hidden ? open() : close(); });
    x.addEventListener("click", close);
    form.addEventListener("submit", function (ev) { ev.preventDefault(); ask(input.value); });

    state.cfg = cfg;
    state.mounted = true;
    state.ui = { open: open, close: close, ask: ask, answer: function (q) { return answer(cfg, q); } };
    if (opts && opts.open) open();
    return state.ui;
  }

  function auto() {
    /* معاينة من صفحة الأدوات: الإعدادات بتيجي من window.BOT_DEMO_CONFIG */
    var pre = window.BOT_DEMO_CONFIG;
    if (pre && Array.isArray(pre.entries)) {
      if (document.body) mount(pre);
      else document.addEventListener("DOMContentLoaded", function () { mount(pre); });
      return;
    }
    var s = document.currentScript || (function () {
      var all = document.getElementsByTagName("script");
      return all[all.length - 1];
    })();
    var code = s && s.getAttribute ? s.getAttribute("data-bot") : "";
    if (!code) return;
    var cfg = decode(code);
    if (!cfg) {
      if (window.console) console.warn("bots/widget.js: الإعدادات في data-bot مش صالحة");
      return;
    }
    if (document.body) mount(cfg);
    else document.addEventListener("DOMContentLoaded", function () { mount(cfg); });
  }

  window.BOTWIDGET = { mount: mount, decode: decode, answer: answer };
  auto();
})();
