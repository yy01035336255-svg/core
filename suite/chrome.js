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

  function mount() {
    document.body.insertBefore(bar, document.body.firstChild);
    document.body.classList.add("suite-host");
  }
  if (document.body) mount(); else document.addEventListener("DOMContentLoaded", mount);
})();
