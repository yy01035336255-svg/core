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

  var fit = document.createElement("style");
  fit.textContent = "@media (max-width:560px){.sb-wide-only{display:none!important}.suite-bar .sb-name{max-width:150px;overflow:hidden;text-overflow:ellipsis}.suite-bar .sb-link{padding:4px 8px;font-size:12px}}";
  document.head.appendChild(fit);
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
  var allLink = a(base, "كل البرامج");
  allLink.className += " sb-wide-only";
  bar.appendChild(allLink);
  bar.appendChild(a(base + "api/#" + slug, "الـAPI"));
  var dash = a(base + "../", "اللوحة", "sb-link dark");
  dash.className += " sb-wide-only";
  bar.appendChild(dash);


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


  /* ---------- الدخول بحساب المنصة ----------
     حساب واحد للمنصة كلها (Firebase)، والجلسة بتتحفظ في المتصفح.
     لو الحساب مالوش دور على المنصة، بنقولها بالعربي الواضح. */
  var AUTH_KEY = "suite.auth";
  var FB = { apiKey: "AIzaSyBJ4mcGtnn1SLZWrbsxbB4KkJ05vHYNR0c", project: "youssef-core" };
  var ORIGIN = "https://core.yy01035336255.workers.dev";

  function authGet() { try { return JSON.parse(localStorage.getItem(AUTH_KEY) || "null"); } catch (e) { return null; } }
  function authSet(v) { try { if (v) localStorage.setItem(AUTH_KEY, JSON.stringify(v)); else localStorage.removeItem(AUTH_KEY); } catch (e) {} }

  function loginButton() {
    var b = document.createElement("button");
    b.id = "suiteAuthBtn";
    b.className = "sb-link";
    b.style.cssText = "border:1px solid #d1d5db;background:#fff;border-radius:8px;padding:5px 10px;font:inherit;font-size:13px;font-weight:600;cursor:pointer";
    var s = authGet();
    var nm = s && s.email ? s.email.split("@")[0] : "";
    if (nm && window.innerWidth < 560 && nm.length > 10) nm = nm.slice(0, 10) + "…";
    b.textContent = nm || "دخول";
    b.onclick = function () { panel(); };
    return b;
  }

  function panel() {
    var old = document.getElementById("suiteAuthPanel");
    if (old) { old.remove(); return; }
    var s = authGet();
    var box = document.createElement("div");
    box.id = "suiteAuthPanel";
    box.style.cssText = "position:fixed;top:52px;left:50%;transform:translateX(-50%);background:#fff;border:1px solid #d1d5db;border-radius:14px;padding:16px;z-index:9999;width:min(360px,94vw);box-shadow:0 12px 30px rgba(0,0,0,.12);font-size:14px";

    var h = document.createElement("div");
    h.style.cssText = "font-weight:700;margin-bottom:10px";
    h.textContent = s && s.email ? "حسابك على المنصة" : "الدخول بحساب المنصة";
    box.appendChild(h);

    if (s && s.email) {
      var p1 = document.createElement("div");
      p1.style.cssText = "margin-bottom:8px;color:#374151";
      p1.textContent = s.email;
      box.appendChild(p1);
      var st = document.createElement("div");
      st.id = "suiteAuthStatus";
      st.style.cssText = "font-size:13px;color:#6b7280;margin-bottom:10px";
      st.textContent = "بنتأكد من صلاحيتك على المنصة…";
      box.appendChild(st);
      var out = document.createElement("button");
      out.textContent = "خروج";
      out.style.cssText = "border:1px solid #d1d5db;background:#fff;border-radius:8px;padding:7px 12px;font:inherit;cursor:pointer";
      out.onclick = function () { authSet(null); box.remove(); refresh(); };
      box.appendChild(out);
      document.body.appendChild(box);
      checkRole(s, st);
      return;
    }

    var e = document.createElement("input");
    e.type = "email"; e.placeholder = "بريد حساب المنصة"; e.dir = "ltr";
    e.style.cssText = "width:100%;padding:9px 11px;border:1px solid #d1d5db;border-radius:9px;font:inherit;margin-bottom:8px";
    var p = document.createElement("input");
    p.type = "password"; p.placeholder = "كلمة السر"; p.dir = "ltr";
    p.style.cssText = "width:100%;padding:9px 11px;border:1px solid #d1d5db;border-radius:9px;font:inherit;margin-bottom:10px";
    var msg = document.createElement("div");
    msg.id = "suiteAuthStatus";
    msg.style.cssText = "font-size:13px;color:#6b7280;margin-bottom:10px;min-height:18px";
    var go = document.createElement("button");
    go.textContent = "دخول";
    go.style.cssText = "border:1px solid #111;background:#111;color:#fff;border-radius:8px;padding:8px 14px;font:inherit;font-weight:700;cursor:pointer";
    go.onclick = function () {
      var email = e.value.trim(), pass = p.value;
      if (!email || !pass) { msg.textContent = "اكتب البريد وكلمة السر."; return; }
      msg.textContent = "بندخل…";
      fetch("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=" + FB.apiKey, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email, password: pass, returnSecureToken: true })
      }).then(function (r) { return r.json(); }).then(function (j) {
        if (!j.idToken) {
          msg.textContent = "البريد أو كلمة السر مش صح.";
          return;
        }
        authSet({ email: j.email, idToken: j.idToken, at: Date.now() });
        box.remove(); refresh();
        setTimeout(panel, 60);
      }).catch(function () { msg.textContent = "مش قادر أوصل للمنصة. جرّب تاني."; });
    };
    box.appendChild(e); box.appendChild(p); box.appendChild(msg); box.appendChild(go);
    document.body.appendChild(box);
    e.focus();
  }

  function checkRole(session, el) {
    fetch(ORIGIN + "/api/tokens/state", { headers: { "Authorization": "Bearer " + session.idToken } })
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
      .then(function (res) {
        if (res.status === 200) { el.textContent = "داخل على المنصة، وحسابك شغال."; el.style.color = "#15803d"; return; }
        if (res.body && res.body.error === "no_role") {
          el.textContent = "دخلت كـ" + session.email + ". حسابك على المنصة لسه مالوش صلاحية — محتاج صاحب المنصة يديك دور «مستخدم» من صفحة الصلاحيات.";
          el.style.color = "#b45309";
          return;
        }
        el.textContent = "دخلت كـ" + session.email + ". المنصة ردت: " + ((res.body && (res.body.message || res.body.error)) || res.status);
        el.style.color = "#6b7280";
      })
      .catch(function () { el.textContent = "دخلت كـ" + session.email + ". مش قادر أتأكد من صلاحيتك دلوقتي."; });
  }

  function refresh() {
    var host = document.querySelector(".suite-bar");
    if (!host) return;
    var old = document.getElementById("suiteAuthBtn");
    if (old) old.remove();
    host.appendChild(loginButton());
  }

  function mount() {
    document.body.insertBefore(bar, document.body.firstChild);
    document.body.classList.add("suite-host");
    refresh();
    setTimeout(emptyHint, 400);
  }
  if (document.body) mount(); else document.addEventListener("DOMContentLoaded", mount);
})();
