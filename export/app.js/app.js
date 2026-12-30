(function () {
    /* الأصناف بقت من الصيدلية نفسها (Firestore) — مش لستة تجريبية في المتصفح.
       لو مفيش أصناف في الصيدلية، الصفحة تقول كده، ومتعرضش كفتة وفراخ. */
    var rows = [];
    var body = document.getElementById("ex-rows");
    var status = document.getElementById("ex-status");
    var countEl = document.getElementById("ex-count");
    var totalEl = document.getElementById("ex-total");

    function render() {
      body.innerHTML = "";
      if (!rows.length) {
        var tr = document.createElement("tr");
        tr.innerHTML = '<td colspan="5" class="ex-empty">مفيش أصناف في الصيدلية لسه — ضيف صنف من صفحة الصيدلية وهيظهر هنا على طول.</td>';
        body.appendChild(tr);
      }
      rows.forEach(function (row, index) {
        var tr = document.createElement("tr");
        tr.innerHTML =
          '<td><input class="ex-input" data-k="name" value="' + String(row.name || "").replace(/"/g, "&quot;") + '" readonly></td>' +
          '<td><input class="ex-input ex-num" data-k="qty" type="number" value="' + (row.qty || 0) + '" readonly></td>' +
          '<td><input class="ex-input" data-k="unit" value="' + String(row.unit || "").replace(/"/g, "&quot;") + '" readonly></td>' +
          '<td><input class="ex-input ex-num" data-k="price" type="number" value="' + (row.price || 0) + '" readonly></td>' +
          '<td class="ex-total">' + CoreExport.money((Number(row.qty) || 0) * (Number(row.price) || 0)) + '</td>';
        body.appendChild(tr);
      });
      countEl.textContent = rows.length.toLocaleString("ar-EG") + " صنف";
      totalEl.textContent = "الإجمالي: " + CoreExport.money(CoreExport.grandTotal(rows));
    }

    function setStatus(text) { status.textContent = text || ""; }

    async function reload() {
      setStatus("بقرا أصناف الصيدلية…");
      var result = await CoreExport.loadFromPharmacy();
      if (!result.ok) {
        rows = [];
        render();
        setStatus("مش قادر أقرا أصناف الصيدلية: " + result.error);
        return;
      }
      rows = result.rows;
      render();
      setStatus(rows.length ? "الأصناف جاية من صفحة الصيدلية." : "مفيش أصناف في الصيدلية لسه.");
    }

    /* لستة أداة التصدير القديمة: بنشيل التجريبيين، ولو فيه أصناف كتبها المستخدم بنفسه
       بنعرضله شريط مرة واحدة ينقلهم للصيدلية. */
    function legacyBanner() {
      var leftover = CoreExport.legacyItems();
      if (!leftover.length) { CoreExport.dropLegacy(); return; }
      var box = document.createElement("div");
      box.className = "ex-legacy";
      box.innerHTML = '<span>عندك ' + leftover.length.toLocaleString("ar-EG") + ' صنف قديم في أداة التصدير (من قبل ما نوصلها بالصيدلية).</span>' +
        '<button class="ex-btn ex-btn--primary ex-btn--sm" type="button" id="ex-legacy-move">ضيفهم للصيدلية</button>' +
        '<button class="ex-btn ex-btn--ghost ex-btn--sm" type="button" id="ex-legacy-drop">امسحهم</button>';
      var host = document.querySelector(".ex-wrap");
      if (host) host.insertBefore(box, host.querySelector(".ex-card"));
      box.querySelector("#ex-legacy-drop").addEventListener("click", function () {
        CoreExport.dropLegacy(); box.remove();
      });
      box.querySelector("#ex-legacy-move").addEventListener("click", async function () {
        var btn = box.querySelector("#ex-legacy-move");
        btn.disabled = true; btn.textContent = "بنقل…";
        var result = await CoreExport.moveLegacyToPharmacy();
        if (!result.ok) { btn.disabled = false; btn.textContent = "ضيفهم للصيدلية"; setStatus("النقل فشل: " + result.error); return; }
        box.remove();
        setStatus("اتنقل " + result.moved + " صنف للصيدلية.");
        reload();
      });
    }

    document.getElementById("ex-pdf").addEventListener("click", function () {
      if (!rows.length) { setStatus("مفيش أصناف تصدّرها."); return; }
      setStatus("بيجهّز الـ PDF…");
      CoreExport.exportPDF(rows).then(function (result) {
        setStatus("تم: " + result.pages + " صفحة، " + result.rows + " صنف.");
      }).catch(function (error) {
        setStatus("مشكلة في PDF: " + (error && error.message ? error.message : error));
      });
    });

    document.getElementById("ex-xlsx").addEventListener("click", function () {
      if (!rows.length) { setStatus("مفيش أصناف تصدّرها."); return; }
      setStatus("بيجهّز الـ Excel…");
      try {
        var result = CoreExport.exportExcel(rows);
        setStatus("تم: " + result.rows + " صنف في ملف xlsx.");
      } catch (error) {
        setStatus("مشكلة في Excel: " + (error && error.message ? error.message : error));
      }
    });

    document.getElementById("ex-reset").addEventListener("click", reload);

    render();
    reload().then(legacyBanner);

    // الهوية + الدخول الموحّد    // الهوية + الدخول الموحّد: المحتوى مايظهرش قبل ما الدخول ينجح
    if (window.CoreShell) CoreShell.mount({ name: "التصدير", logo: "../shared/logo.svg", hub: "../hub/" });
  
  /* زيب المنصة: رقم حقيقي من platform.json — بيتحضّر مع كل نشر.
     الملفين دول مش في المستودع، بيتولّدوا وقت النشر، فبنكلم أصل Pages
     مباشرة: اللينك النسبي بيشتغل على github.io وبيفشل على أصل الـworker. */
  var PAGES_ORIGIN = "https://yy01035336255-svg.github.io/core/";
  (function () {
    var meta = document.getElementById("ex-zip-meta");
    var note = document.getElementById("ex-zip-note");
    if (!meta) return;
    fetch(PAGES_ORIGIN + "platform.json?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (j) {
        var mb = (j.bytes / 1048576).toFixed(2);
        meta.textContent = j.files + " ملف · " + mb + " ميجا";
        note.textContent = "آخر تحضير: " + new Date(j.at).toLocaleString("ar-EG") + " · بعد الفك افتح index.html وخلاص.";
        var a = document.getElementById("ex-zip");
        if (a) a.setAttribute("download", "platform-" + j.files + "-files.zip");
      })
      .catch(function () { meta.textContent = "مش جاهز"; });
  })();
})();
