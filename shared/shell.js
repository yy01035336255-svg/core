/* ============================================================
   هيكل التطبيق الموحّد — مستر يوسف
   ------------------------------------------------------------
   أي أداة مستقلة بتستدعي:
     CoreShell.mount({ name: "التصدير", logo: "../shared/logo.svg" })
   فبيحصل الآتي:
   ١) هيدر فيه الشعار واسم الأداة («‹الأداة› مستر يوسف») وحالة الدخول ولينك المركز.
   ٢) بوابة الدخول الموحّد — والمحتوى مايظهرش قبل ما الدخول ينجح.
   ============================================================ */
(function (root) {
  "use strict";

  function brandName(name) {
    var clean = String(name || "").trim();
    if (!clean) return "مستر يوسف";
    return /مستر يوسف/.test(clean) ? clean : clean + " مستر يوسف";
  }

  function mount(options) {
    options = options || {};
    var doc = root.document;
    var fullName = brandName(options.name);
    var logo = options.logo || "../shared/logo.svg";
    var hub = options.hub || "../hub/";

    doc.documentElement.classList.add("my-pending");
    try { doc.title = fullName; } catch (e) {}

    var header = doc.createElement("header");
    header.className = "my-shell";
    header.innerHTML = [
      '<div class="my-shell__brand">',
      '<img class="my-shell__logo" src="' + logo + '" alt="">',
      '<h1 class="my-shell__name">' + fullName + '</h1>',
      '</div>',
      '<div class="my-shell__side">',
      '<span class="my-shell__who" id="my-who"></span>',
      '<a class="my-shell__link" href="' + hub + '">المركز</a>',
      '<button class="my-shell__link" type="button" id="my-out" style="background:transparent;cursor:pointer">خروج</button>',
      '</div>'
    ].join("");
    doc.body.insertBefore(header, doc.body.firstChild);

    doc.getElementById("my-out").addEventListener("click", function () {
      root.CoreAuth.signOut();
      root.location.reload();
    });

    var ready = root.CoreAuth.gate({ appName: fullName, logo: logo });
    ready.then(function (user) {
      // المستخدم اللي داخل بالفعل: البوابة مش بتترسم، فلازم نشيل حجب المحتوى هنا
      doc.documentElement.classList.remove("my-pending");
      var who = doc.getElementById("my-who");
      if (!who) return;
      who.textContent = user && user.email ? user.email : "جهاز موثوق";
      if (options.onReady) options.onReady(user);
    });
    return ready;
  }

  /* ---------- طبقة القدرات (Skills) ----------
     أي أداة جديدة بتسجّل نفسها من غير ما نلمس أي ملف تاني:
       CoreSkills.register({ id:"pdf", name:"PDF", icon:"📄", href:"../export/", group:"محتوى" })
     والمركز (hub) بيقرا القايمة دي ويعرضها.
  --------------------------------------------- */
  var registry = [];
  function register(skill) {
    if (!skill || !skill.id) return false;
    var existing = registry.findIndex(function (item) { return item.id === skill.id; });
    if (existing >= 0) registry[existing] = skill; else registry.push(skill);
    return true;
  }
  function list(group) {
    return registry.filter(function (item) { return !group || item.group === group; });
  }
  root.CoreSkills = { register: register, list: list, all: function () { return registry.slice(); } };

  root.CoreShell = { version: "1.0.0", mount: mount, brandName: brandName, skills: root.CoreSkills };
})(typeof window !== "undefined" ? window : globalThis);
