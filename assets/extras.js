/* إضافات الصفحة — كانت سكربتات مضمّنة في index.html */

/* ===== الدخول الموحّد بجوجل =====
   نفس جلسة shared/auth.js اللي كل الأقسام بتستخدمها، وبتتحوّل كمان لجلسة
   الحساب والمزامنة (core.sb.session) — بالمعرّف (uid) والإيميل، عشان المزامنة
   تشتغل على طول بعد الرجوع من جوجل من غير ما تستنى تحديث التوكن. */
(function () {
  var A = window.CoreAuth;
  if (!A) return;
  function bridge() {
    try {
      var s = A.session && A.session();
      if (!s || !s.token) return false;
      var cur = JSON.parse(localStorage.getItem("core.sb.session") || "null");
      if (cur && cur.access_token === s.token && cur.user && cur.user.id) return false;
      localStorage.setItem("core.sb.session", JSON.stringify({
        access_token: s.token,
        refresh_token: s.refresh || "",
        expires_at: Date.now() + 3500 * 1000,
        user: { id: s.uid || "", email: s.email || "" }
      }));
      document.dispatchEvent(new CustomEvent("core:auth-changed"));
      return true;
    } catch (e) { return false; }
  }
  /* المساعد فوق زرار الإرسال دائمًا */
  try { document.body.classList.add("va-fab-up"); } catch (e) {}
  try {
    if (A.absorbRedirect() && A.hydrate) {
      A.hydrate().then(bridge).catch(function () {});
    }
  } catch (e) {}
  bridge();
  /* بوابة الدخول: مفيش أي محتوى قبل جلسة متأكدة من السيرفر */
  function unlock() {
    try { document.documentElement.classList.remove("core-locked"); } catch (e) {}
  }
  /* شاشة «النت واقف»: الصفحة تفضل مقفولة زي ما هي، بس نقول السبب الحقيقي
     بدل شاشة الدخول — عشان المستخدم ميفتكرش إن جلسته راحت ويعيد الدخول من غير داعي. */
  function showNetDown() {
    try {
      if (document.querySelector(".my-gate__net")) return;
      var host = document.createElement("div");
      host.className = "my-gate my-gate--net";
      host.style.cssText = "position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;padding:18px;background:#fffdf7;visibility:visible;direction:rtl";
      var box = document.createElement("div");
      box.className = "my-gate__box";
      box.style.cssText = "width:100%;max-width:380px;box-sizing:border-box;background:#fff;border:1px solid #e2e6e3;border-radius:16px;padding:22px 18px;text-align:center;direction:rtl;font-family:inherit;line-height:1.9";
      var h = document.createElement("h1");
      h.className = "my-gate__title";
      h.style.cssText = "margin:0 0 8px;font-size:1.1rem;font-weight:800;text-align:center";
      h.textContent = "مفيش اتصال";
      var p1 = document.createElement("p");
      p1.className = "my-gate__msg my-gate__msg--bad my-gate__net";
      p1.style.cssText = "margin:0 0 14px;font-size:.9rem;color:var(--muted, #5a5850);text-align:center";
      p1.textContent = "مفيش اتصال بالنت — مقدرناش نتأكد من جلستك، وجلستك زي ما هي. اتأكد من الشبكة وجرّب تاني.";
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "my-gate__btn";
      btn.style.cssText = "font:inherit;font-weight:800;border:0;border-radius:10px;padding:10px 18px;background:#111111;color:#fff;cursor:pointer";
      btn.textContent = "جرّب تاني";
      btn.addEventListener("click", function () { location.reload(); });
      box.appendChild(h); box.appendChild(p1); box.appendChild(btn);
      host.appendChild(box);
      document.body.appendChild(host);
    } catch (e) {}
  }
  function gateNow(networkDown) {
    if (networkDown) { showNetDown(); return; }
    A.wall({ appName: "لوحة التحكم" }).then(bridge);
  }
  try {
    if (!A.isSignedIn()) {
      gateNow();
    } else {
      A.verify().then(function (ok) {
        if (ok) { bridge(); unlock(); }
        else {
          /* الفرق مهم: «الجلسة مرفوضة» مش زي «النت واقف».
             لو النت هو اللي واقف، منمسحش الجلسة ومنقولش للمستخدم إنه خرج —
             بنقوله السبب الحقيقي. بنتأكد بطلب صغير على نفس الموقع. */
          fetch("version.json?probe=" + Date.now(), { cache: "no-store" }).then(function (r) {
            if (r && r.ok) { try { A.signOut(); } catch (e) {} gateNow(); }
            else { gateNow(true); }
          }).catch(function () { gateNow(true); });
        }
      }).catch(function () { gateNow(true); });
    }
  } catch (e) { gateNow(); }
})();


/* تظبيط تمييز القسم بعد ترتيب أدوات الشغل / الذكاء الاصطناعي (٢٥/١٢/٢٠٢٦) */
document.addEventListener("core:section", function (event) {
  var name = event && event.detail && event.detail.name;
  if (!name) return;
  var group = null;
  var groups = ["group-work", "group-code", "group-content", "group-auto"];
  for (var i = 0; i < groups.length; i++) {
    var section = document.querySelector('[data-section="' + groups[i] + '"]');
    if (section && section.querySelector('.section-item[data-open="' + name + '"]')) { group = groups[i]; break; }
  }
  if (!group) return;
  var tabs = document.querySelectorAll(".tab[data-open]");
  for (var j = 0; j < tabs.length; j++) {
    tabs[j].classList.toggle("active", tabs[j].getAttribute("data-open") === group);
  }
});


/* المساعدة جوه المساعد: نفس المحتوى للزرار وللأمر الصوتي «بتعرف تعمل إيه» */
(function () {
  function sheet() { return document.getElementById("va-help-sheet"); }
  function show() {
    var box = sheet();
    if (!box) return false;
    box.hidden = false;
    if (box.scrollIntoView) { try { box.scrollIntoView({ block: "nearest" }); } catch (e) {} }
    return true;
  }
  function hide() { var box = sheet(); if (box) box.hidden = true; }
  function toggle() { var box = sheet(); if (!box) return; if (box.hidden) { show(); } else { hide(); } }
  window.CoreVAHelp = { show: show, hide: hide, toggle: toggle };
  document.addEventListener("click", function (event) {
    var target = event.target;
    if (!target || !target.closest) return;
    if (target.closest("#va-help")) { event.preventDefault(); show(); return; }
    if (target.closest("#va-help-close")) { event.preventDefault(); hide(); }
  });
})();
