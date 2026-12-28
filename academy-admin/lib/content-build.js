/* ============================================================
   مولّد ملفات المحتوى — نسخة المتصفح من academy/tools/build-content.mjs
   ------------------------------------------------------------
   نفس المدخل (content/paths.json + exams.json) ونفس المخرج بايت ببايت:
     content/index.json
     content/paths/<id>.json
   الاختبار academy-admin/tests/parity.mjs بيتأكد إن المخرج مطابق للملفات
   اللي في الريبو، فأي تعديل هنا لازم يفضل متطابق مع السكربت الأصلي.
   ============================================================ */
(function (root) {
  "use strict";

  var V = 1;

  function build(full, exams) {
    exams = exams || { paths: {} };
    var updated = full.updated || new Date().toISOString().slice(0, 10);

    var index = {
      v: V,
      updated: updated,
      note: "فهرس خفيف: عناوين المسارات والدروس وأرقامها. تفاصيل الدرس في content/paths/<id>.json",
      paths: full.paths.map(function (p) {
        var ex = (exams.paths && exams.paths[p.id]) || {};
        var bank = (ex.questions && ex.questions.length) || (p.exam && p.exam.length) || 0;
        var mins = p.lessons.reduce(function (a, l) { return a + (Number(l.mins) || 0); }, 0);
        return {
          id: p.id,
          icon: p.icon || "",
          title: p.title,
          desc: p.desc,
          mins: mins,
          lessons: p.lessons.map(function (l) {
            return { id: l.id, title: l.title, mins: Number(l.mins) || 0, qc: (l.quiz && l.quiz.length) || 0 };
          }),
          exam: { date: ex.date || null, pass: ex.pass || 70, size: ex.size || 10, bank: bank }
        };
      })
    };

    var out = { "index.json": JSON.stringify(index) };
    full.paths.forEach(function (p) {
      out["paths/" + p.id + ".json"] = JSON.stringify({
        v: V, updated: updated, id: p.id, icon: p.icon || "",
        title: p.title, desc: p.desc, lessons: p.lessons, exam: p.exam || null
      });
    });
    return out;
  }

  var api = { build: build, V: V };
  root.ContentBuild = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
