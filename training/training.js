/* مختبر التدريب — بيقرأ status.json اللي بيطلع من التشغيل. مفيش أرقام وهمية. */
(function () {
  "use strict";
  var grid = document.getElementById("tr-grid");
  var stamp = document.getElementById("tr-stamp");
  var note = document.getElementById("tr-note");

  function v(x) { return (x === null || x === undefined || x === "") ? "—" : x; }
  function n(x) { return (typeof x === "number") ? x.toLocaleString("en-US") : v(x); }

  function card(title, ok, rows) {
    var body = rows.map(function (r) {
      return '<div class="tr-row"><span>' + r[0] + "</span><b>" + r[1] + "</b></div>";
    }).join("");
    var tag = ok
      ? '<span class="tr-tag tr-tag--ok">شغال</span>'
      : '<span class="tr-tag">مفيش بيانات</span>';
    return '<section class="tr-card"><h3><span>' + title + "</span>" + tag + "</h3>" + body + "</section>";
  }

  function render(s) {
    var sc = s.scratch || {}, lo = s.lora || {}, ev = s.eval || {}, mem = s.memory || {};
    var kinds = mem.by_kind || {};
    stamp.innerHTML = "آخر تشغيل: <span dir=\"ltr\">" + String(s.generated_at || "").replace("T", " ").slice(0, 16) + "</span>";
    grid.innerHTML = [
      card("١. تدريب من الصفر", !!sc.steps, [
        ["خطوات", n(sc.steps)],
        ["بارامترات", n(sc.params)],
        ["خسارة التحقق", v(sc.val_loss)],
        ["حيرة", v(sc.val_perplexity)],
        ["زمن", sc.seconds ? sc.seconds + " ثانية" : "—"]
      ]),
      card("٢. تعديل موديل مفتوح المصدر", !!lo.model, [
        ["الموديل", v(lo.model)],
        ["أوزان قابلة للتدريب", lo.trainable_pct != null ? lo.trainable_pct + "%" : "—"],
        ["خسارة الإجابة قبل (محجوزة)", v(ev.base_answer_loss)],
        ["خسارة الإجابة بعد (محجوزة)", v(ev.tuned_answer_loss)],
        ["التحسن", ev.improvement_pct != null ? ev.improvement_pct + "%" : "—"],
        ["خسارة التدريب", (lo.train_loss_first != null && lo.train_loss_final != null) ? (lo.train_loss_first + " ← " + lo.train_loss_final) : "—"]
      ]),
      card("٣. الذاكرة", (mem.total || 0) > 0, [
        ["ملاحظات", n(mem.total)],
        ["قرارات", n(kinds.decision)],
        ["قواعد", n(kinds.rule)],
        ["دروس", n(kinds.lesson)]
      ]),
      card("٤. التطوير الذاتي", ev.score != null, [
        ["مؤشر التقدم", v(ev.score)],
        ["دقة الكلمات المفتاحية", v(ev.keyword_accuracy)],
        ["السجل", "selfdev.jsonl"],
        ["الجدولة", "كل يوم"]
      ])
    ].join("");
    note.hidden = false;
    note.innerHTML = "الأرقام دي من تشغيل حقيقي على المعالج (بدون كرت رسومي). النموذج الصغير مش للاستخدام — هو إثبات إن المسار كامل شغال. دقة التوليد لسه صفر لأن التدريب قصير، والرقم بيتحسن بزيادة الخطوات والبيانات.";
  }

  fetch("status.json", { cache: "no-store" })
    .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error("no status")); })
    .then(render)
    .catch(function () {
      stamp.textContent = "مفيش تشغيل مسجل";
      grid.innerHTML = '<div class="tr-empty">لسه مفيش تشغيل. من مجلد <code dir="ltr">ml/</code> شغّل <code dir="ltr">bash run.sh</code> وحدّث الصفحة.</div>';
    });
})();
