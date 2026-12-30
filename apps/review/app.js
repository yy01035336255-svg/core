/* الجدول بيتأكد لحظة فتح الصفحة: كل ملف بيتطلب بطلب HEAD ويتقاس حجمه الحقيقي.
   لو ملف مش موجود أو الشبكة مش راجعة، الصفحة بتقول كده بدل ما تعرض رقم قديم. */
(function () {
  "use strict";
  var DIST = "https://github.com/yy01035336255-svg/core/releases/download/apps-2026-12-31/";
  var APPS = [
    ["مساعد إمكانية الوصول", "شاشة واحدة وزرار واحد «شغّل الوصولية»، بيفتح إعدادات النظام ويشغّل الخدمة، ومعاه قناة أوامر آمنة.", "APK", "../../apps/a11y/app-a11y.apk", "الإصدار 2.2 — بيكلّم الـworker مش سوبابيس", "ok", "a11y/"],
    ["ضمان · جواز الجهاز", "لمحلات صيانة الموبايل: يصدر «جواز ضمان» السجل بتاعه جوه كود QR، يشتغل أوفلاين، وأي تعديل على الكود بيتكشف. النسخة 1.2 فيها إصلاح الانهيار اللي كان في 1.1، بس محدش جرّبها على موبايل حقيقي لسه.", "APK", "../../apps/daman/app-daman.apk", "الإصدار 1.2 منشور — لسه متجرّبش على موبايل حقيقي", "neutral", "daman/"],
    ["نور الإسلام", "المصحف والأذكار ومواقيت الصلاة. الملف كبير فمكانه صفحة الإصدار، مش مجلد الملفات.", "APK", "https://github.com/yy01035336255-svg/core/releases/latest/download/app-noor.apk", "نسخة 1.3 · التشغيل لسه مااتأكدش", "wait", "https://github.com/yy01035336255-svg/core/releases/latest"],
    ["تطبيق اللوحة (ويب)", "بيفتح لوحتك جوه التطبيق، ومعاه صفحة بديل لو مفيش نت وزرار «حاول تاني».", "APK", "app-web.apk", "جاهز للتنزيل", "ok", ""],
    ["عُهدة · إيصال تسليم", "إيصال بيتوقّع من الجهازين وجه لوجه بكودين قصيرين، من غير نت ولا حساب.", "APK", "app-ohda.apk", "جاهز للتنزيل", "ok", ""],
    ["Kotlin + واجهة ويب", "تطبيق أندرويد أصلي بواجهة ويب، وفيه جسر بين الواجهة وKotlin.", "APK", "app-kotlin.apk", "جاهز للتنزيل", "ok", ""],
    ["Java + واجهة ويب", "تطبيق أندرويد أصلي بلغة Java، والواجهة HTML/JS جوه WebView، وفيه جسر بين الواجهة وJava.", "APK", "app-java.apk", "جاهز للتنزيل", "ok", ""],
    ["Kotlin + Python", "منطق التطبيق ببايثون جواه، والواجهة Kotlin. شغال من غير نت.", "APK", "app-pycha.apk", "جاهز للتنزيل", "ok", ""],
    ["Go (fyne)", "تطبيق Go أصلي بيتبني بـfyne، ونفس المسار بيطلع ملف أندرويد.", "APK", "app-go.apk", "جاهز للتنزيل", "ok", ""],
    ["C# (dotnet)", "تطبيق C# أصلي بيتبني بـ.NET for Android، ونفس المسار بيطلع ملف أندرويد.", "APK", "app-csharp.apk", "جاهز للتنزيل", "ok", ""],
    ["PHP", "PHP مالوش رَن تايم على أندرويد، فالمولّد بيطلّع API جاهز للنشر، ودي طبيعة اللغة مش عيب.", "API", "php-api.zip", "جاهز للتنزيل", "ok", "https://github.com/yy01035336255-svg/core/actions/runs/52002538442"],
    ["Ruby", "Ruby مالوش رَن تايم على أندرويد، فالمولّد بيطلّع موقع/PWA جاهز للنشر، ودي طبيعة اللغة مش عيب.", "موقع", "ruby-site.zip", "جاهز للتنزيل", "ok", "ruby-site/"]
  ];

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function size(n) {
    if (!n && n !== 0) return "—";
    if (n >= 1048576) return (n / 1048576).toFixed(1) + " ميجا";
    if (n >= 1024) return Math.round(n / 1024) + " كيلو";
    return n + " بايت";
  }
  function url(f) {
    if (/^https?:/i.test(f)) return f;
    if (/^[.\/]/.test(f)) return new URL(f, location.href).href;
    return DIST + f;
  }
  function pageHref(p) { return /^https?:/i.test(p) ? p : "../" + p; }

  /* الحجم من GitHub API مش من الملف نفسه: جيت هاب مش بيسمح للمتصفح يقرا
     هيدرز ملفات الإصدارات (CORS)، فالـHEAD كان بيرجع «مش مقروء» لكل ملف
     والجدول يطلع كله «—». الـAPI بيسمح بالقراءة من المتصفح وبيدّي الحجم. */
  var API_RELEASES = "https://api.github.com/repos/yy01035336255-svg/core/releases?per_page=20";
  var assetsPromise = null;
  function loadAssets() {
    if (assetsPromise) return assetsPromise;
    assetsPromise = fetch(API_RELEASES, { cache: "no-store", headers: { Accept: "application/vnd.github+json" } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (list) {
        var m = {};
        (list || []).forEach(function (rel) {
          (rel.assets || []).forEach(function (a) { if (a && a.name && !(a.name in m)) m[a.name] = a.size; });
        });
        return m;
      })
      .catch(function () { return null; });
    return assetsPromise;
  }

  function headProbe(href) {
    var ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, 12000) : 0;
    return fetch(href, { method: "HEAD", cache: "no-store", signal: ctl ? ctl.signal : undefined })
      .then(function (r) {
        if (timer) clearTimeout(timer);
        if (!r.ok) return { state: "missing", code: r.status };
        var len = r.headers.get("content-length");
        return { state: "ok", size: len ? Number(len) : null };
      })
      .catch(function () { if (timer) clearTimeout(timer); return { state: "unknown" }; });
  }

  function probe(href) {
    var name = href.split("?")[0].split("/").pop();
    if (!/^https:\/\/github\.com\/[^/]+\/[^/]+\/releases\//.test(href)) return headProbe(href);
    return loadAssets().then(function (m) {
      if (m && name in m) return { state: "ok", size: m[name] };
      if (m) return { state: "missing" };
      return headProbe(href);
    });
  }

  function row(a, res) {
    var name = a[0], desc = a[1], kind = a[2], file = a[3], status = a[4], state = a[5], page = a[6];
    var tr = document.createElement("tr");
    var pill = res.state === "ok" ? '<span class="pill avail">متاح</span>'
      : res.state === "missing" ? '<span class="pill bad">الملف مش موجود</span>' : "";
    var dl = res.state === "missing"
      ? '<span class="sm">اللينك مكسور</span>'
      : '<a class="dl" href="' + esc(url(file)) + '" download>تنزيل</a>';
    var link = page ? '<div class="sm"><a class="plain" href="' + esc(pageHref(page)) + '">' + (/^https?:/i.test(page) ? "دليل التجربة" : "صفحة التطبيق") + "</a></div>" : "";
    tr.innerHTML =
      '<td class="c-name"><div class="app">' + esc(name) + '</div><div class="sm">' + esc(desc) + "</div>" + link + "</td>" +
      '<td class="c-kind">' + esc(kind) + "</td>" +
      '<td class="c-size num">' + (res.state === "ok" ? size(res.size) : "—") + "</td>" +
      '<td class="c-state"><div class="pills"><span class="pill ' + esc(state === "ok" ? "" : state === "bad" ? "bad" : state === "neutral" ? "neutral" : "wait") + '">' + esc(status) + "</span>" + pill + "</div></td>" +
      '<td class="c-dl">' + dl + "</td>";
    return tr;
  }

  function stamp() {
    var d = new Date();
    var days = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
    var months = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
    function two(n) { return (n < 10 ? "0" : "") + n; }
    return days[d.getDay()] + " " + d.getDate() + " " + months[d.getMonth()] + " " + d.getFullYear() + " · " + two(d.getHours()) + ":" + two(d.getMinutes());
  }

  var body = $("rows");
  body.innerHTML = "";
  var results = [];
  var totalBytes = 0, okCount = 0, missCount = 0;

  Promise.all(APPS.map(function (a) { return probe(url(a[3])).then(function (r) { return r; }); }))
    .then(function (list) {
      results = list;
      APPS.forEach(function (a, i) {
        var r = list[i];
        if (r.state === "ok") { okCount++; if (r.size) totalBytes += r.size; }
        if (r.state === "missing") missCount++;
        body.appendChild(row(a, r));
      });
      var parts = [APPS.length + " تطبيق", okCount + " ملف متاح"];
      if (missCount) parts.push(missCount + " ملف مكسور");
      var unknown = APPS.length - okCount - missCount;
      if (unknown) parts.push(unknown + " مش مقروء من المتصفح");
      if (totalBytes) parts.push(size(totalBytes) + " إجمالي");
      $("stat").innerHTML = parts.map(function (p) { return "<span>" + esc(p) + "</span>"; }).join("");
      $("verif").textContent = "آخر تحقق: " + stamp() + " · " + okCount + " ملف من " + APPS.length + " رجعوا بنجاح" +
        (missCount ? "، و" + missCount + " مش موجود" : "") +
        (unknown ? "، و" + unknown + " لينك شغال بس الحجم مش مقروء من المتصفح" : "") + ".";
      $("foot").textContent = "آخر تحديث للصفحة: " + stamp() + " · الأرقام فوق مقروءة من الملفات نفسها وقت فتح الصفحة.";
    })
    .catch(function () {
      APPS.forEach(function (a) { body.appendChild(row(a, { state: "unknown" })); });
      $("stat").innerHTML = "<span>" + APPS.length + " تطبيق</span><span>الحالة مش مقروءة</span>";
      $("verif").textContent = "آخر تحقق: مش ممكن من المتصفح ده دلوقتي. جرّب تحديث الصفحة.";
    });
})();
