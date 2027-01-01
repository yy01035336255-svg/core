/* شريط المنصة — بيتحط فوق أي برنامج من العشرة.
   بياخد اسم البرنامج ولونه من registry.js، وبيوصل البرنامج بالمنصة وبالـAPI.
   المسارات نسبية من مكان الملف نفسه، فشغال على /core/suite/ وعلى أي نسخة محلية. */
(function () {
  var me = document.currentScript;
  var base = me ? me.src.replace(/[^/]*$/, "") : "/suite/";
  var slug = (location.pathname.match(/suite\/([^/]+)\//) || [])[1] || "";
  var list = window.SUITE || [];
  var prog = null;
  for (var i = 0; i < list.length; i++) if (list[i].slug === slug) prog = list[i];

  var name = prog ? prog.name : (document.title.split("—")[0] || "").trim();
  var accent = prog ? prog.accent : "#111111";
  var planName = prog ? prog.plan.name : "";

  document.documentElement.style.setProperty("--accent", accent);
  document.documentElement.style.setProperty("--accent-soft", accent + "14");

  function a(href, text, cls) {
    var el = document.createElement("a");
    el.href = href; el.textContent = text; el.className = cls || "sb-link";
    return el;
  }

  var bar = document.createElement("div");
  bar.className = "suite-bar";
  bar.setAttribute("role", "navigation");
  bar.setAttribute("aria-label", "المنصة");

  var home = a(base + "../", "المنصة", "sb-home");
  bar.appendChild(home);

  var sep = document.createElement("span"); sep.className = "sb-sep"; bar.appendChild(sep);

  var p = document.createElement("span"); p.className = "sb-prog";
  var dot = document.createElement("span"); dot.className = "sb-dot"; p.appendChild(dot);
  var nm = document.createElement("span"); nm.className = "sb-name"; nm.textContent = name; p.appendChild(nm);
  if (planName) { var pl = document.createElement("span"); pl.className = "sb-plan"; pl.textContent = "· " + planName; p.appendChild(pl); }
  bar.appendChild(p);

  var grow = document.createElement("span"); grow.className = "sb-grow"; bar.appendChild(grow);
  bar.appendChild(a(base, "كل البرامج"));
  bar.appendChild(a(base + "api/#" + slug, "الـAPI"));
  bar.appendChild(a(base + "../", "اللوحة", "sb-link dark"));


  /* لافتة «ابدأ فاضي» — بتظهر بس لما البرنامج ميكونش فيه أي سجل،
     وبتختفي نهائي أول ما المستخدم يدخل أول بيانات. */
  function dataIsEmpty() {
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i) || "";
      if (!/\.v1$/.test(k)) continue;
      try {
        var v = JSON.parse(localStorage.getItem(k)) || {};
        for (var p in v) if (Array.isArray(v[p]) && v[p].length && typeof v[p][0] === "object") return false;
      } catch (e) {}
    }
    return true;
  }
  function emptyHint() {
    if (!dataIsEmpty()) return;
    var b = document.createElement("div");
    b.id = "emptyHint";
    b.style.cssText = "position:fixed;bottom:16px;right:50%;transform:translateX(50%);background:#fff;color:#111;border:1px solid #d1d5db;border-radius:12px;padding:10px 14px;font-size:13px;z-index:9998;box-shadow:0 6px 18px rgba(0,0,0,.08);display:flex;gap:10px;align-items:center;max-width:92vw";
    var t = document.createElement("span");
    t.textContent = "البرنامج فاضي — ابدأ فاضي: ضيف أول سجل من زرار الإضافة فوق.";
    var x = document.createElement("button");
    x.textContent = "تمام";
    x.style.cssText = "border:1px solid #d1d5db;background:#111;color:#fff;border-radius:8px;padding:4px 10px;font:inherit;font-size:12px;cursor:pointer";
    x.onclick = function () { b.remove(); };
    b.appendChild(t); b.appendChild(x);
    document.body.appendChild(b);
  }

  function mount() {
    document.body.insertBefore(bar, document.body.firstChild);
    document.body.classList.add("suite-host");
    setTimeout(emptyHint, 400);
  }
  if (document.body) mount(); else document.addEventListener("DOMContentLoaded", mount);
})();
