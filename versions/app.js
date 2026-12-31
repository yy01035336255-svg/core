(function () {
  var REPO = "yy01035336255-svg/core";
  var box = document.getElementById("list");
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  fetch("../versions.json?v=" + Date.now(), { cache: "no-store" })
    .then(function (r) { return r.json(); })
    .then(function (data) {
      box.innerHTML = "";
      var items = (data && data.items) || [];
      if (!items.length) { box.appendChild(el("p", "empty", "مفيش نسخ مسجّلة لسه.")); return; }

      /* نسخ البناء التلقائي ضجيج: نوتها ثابتة ومفيش ليها كوميت ولا أرشيف.
         بتتخفي من العرض بس — الداتا في versions.json زي ما هي، وفيه زرار يرجّعها. */
      var AUTO = /تحديث تلقائي مع البناء/;
      function isAuto(it) {
        var notes = it.notes || [];
        return notes.length > 0 && notes.every(function (n) { return AUTO.test(n); });
      }
      /* رقم مستحيل: ٤.٢٠٢٦١٢٣١.٩٩٩٩ اتحط من بناء محلي غلط، وعمره ما اتنشر.
         بنخفي صفوفه الفاضية، ولو فيه نوت حقيقية بنعرض الصف بالكوميت بدل الرقم (٣١/١٢/٢٠٢٦). */
      function bogus(it) {
        var m = String(it.version || "").match(/^\d+\.\d+\.(\d+)$/);
        return !!m && parseInt(m[1], 10) >= 9000;
      }
      var hiddenCount = 0;
      var showAll = false;

      function render() {
      box.innerHTML = "";
      hiddenCount = 0;
      items.forEach(function (it, i) {
        var auto = isAuto(it) && i > 0;
        var bad = bogus(it) && i > 0;
        if (bad && auto) { hiddenCount++; if (!showAll) return; }
        var row = el("div", "row" + (i === 0 ? " cur" : ""));
        var hd = el("div", "hd");
        var shownVersion = (bad && it.commit) ? ("كوميت " + String(it.commit).slice(0, 7)) : ("v" + it.version);
        hd.appendChild(el("span", "v", shownVersion));
        if (bad) { var wrong = el("span", "tag tag--warn", "رقم غلط"); wrong.title = "الرقم " + it.version + " اتكتب من بناء محلي بالغلط وعمره ما اتنشر — الكوميت " + String(it.commit || "").slice(0, 7) + " حقيقي"; hd.appendChild(wrong); }
        if (i === 0) hd.appendChild(el("span", "tag", "الحالية"));
        hd.appendChild(el("span", "at", it.at || ""));
        row.appendChild(hd);
        var ul = el("ul");
        (it.notes || []).forEach(function (n) { ul.appendChild(el("li", "", n)); });
        row.appendChild(ul);
        var acts = el("div", "acts");
        /* زرار التحميل بيظهر بس لو فيه لينك حقيقي للنسخة دي (zip أو كوميت).
           قبل كده كل الأزرار كانت بتروح لـarchive/main.zip — وعد مش حقيقي. */
        if (it.zip || it.commit) {
          var zip = el("a", "dl", "تحميل النسخة (ZIP)");
          zip.href = it.zip || ("https://github.com/" + REPO + "/archive/" + it.commit + ".zip");
          zip.target = "_blank"; zip.rel = "noopener";
          acts.appendChild(zip);
        } else {
          var noZip = el("span", "dl dl--off", "أرشيف النسخة دي مش متاح");
          acts.appendChild(noZip);
        }
        if (it.commit) {
          var cm = el("a", "", "الكوميت " + String(it.commit).slice(0, 7));
          cm.href = "https://github.com/" + REPO + "/commit/" + it.commit;
          cm.target = "_blank"; cm.rel = "noopener";
          acts.appendChild(cm);
        }
        row.appendChild(acts);
        box.appendChild(row);
      });

      if (hiddenCount) {
        var foot = el("div", "autofoot");
        foot.appendChild(el("span", "", hiddenCount + " نسخة بناء تلقائي مخفية (مش نسخ حقيقية)"));
        var tgl = el("button", "autotgl", showAll ? "إخفاء التلقائي" : "إظهار الكل");
        tgl.type = "button";
        tgl.addEventListener("click", function () { showAll = !showAll; render(); });
        foot.appendChild(tgl);
        box.appendChild(foot);
      }
      }
      render();
    })
    .catch(function () { box.innerHTML = ""; box.appendChild(el("p", "empty", "تعذّر تحميل قائمة النسخ. جرّب تحديث الصفحة.")); });
})();
