/* المفاتيح الناقصة — بيقرا كتالوج الأدوات نفسه (tools/catalog.json) ومش بيكتب أي بيانات بإيده:
   اللي بيتعرض هو نفس اللي الكتالوج بيقوله، عشان مفيش أداة «محتاجة مفتاح» تظهر غلط. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function card(t, later) {
    return '<article class="card"><h3>' + esc(t.name) + "</h3>" +
      '<p>' + esc(t.desc || "") + "</p>" +
      '<p>' + esc(t.where || "") + "</p>" +
      '<span class="tag ' + (later ? "later" : "key") + '">' +
      (later ? "محتاج مسار على السيرفر الأول" : "مستني مفتاحك") + "</span></article>";
  }
  fetch("../tools/catalog.json", { cache: "no-store" })
    .then(function (r) { return r.json(); })
    .then(function (data) {
      var tools = (data && data.tools) || [];
      var waiting = tools.filter(function (t) {
        return String(t.status || "") === "مش جاهز" && String(t.why || "").indexOf("مفتاح") > -1;
      });
      var ready = waiting.filter(function (t) { return t.api && t.api.runtime === "worker"; });
      var later = waiting.filter(function (t) { return !(t.api && t.api.runtime === "worker"); });
      $("ready").innerHTML = ready.map(function (t) { return card(t, false); }).join("") ||
        '<article class="card"><p>مفيش حاجة في القسم ده دلوقتي.</p></article>';
      $("later").innerHTML = later.map(function (t) { return card(t, true); }).join("") ||
        '<article class="card"><p>مفيش حاجة في القسم ده دلوقتي.</p></article>';
      $("kpis").innerHTML = "<span>" + waiting.length + " أداة واقفة على مفتاح</span>" +
        "<span>" + ready.length + " جاهزة بمفتاحك بس</span>" +
        "<span>" + later.length + " محتاجة مسار الأول</span>";
    })
    .catch(function () {
      $("kpis").innerHTML = "<span>مش قادر أقرا الكتالوج</span>";
    });
})();
