(function () {
  "use strict";
  var WA = "{{WA_NUMBER}}";
  var NAME = "{{NAME}}";
  function status(text, tone) {
    var el = document.getElementById("status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }
  function digits(v) { return String(v || "").replace(/[^\d]/g, ""); }
  var form = document.getElementById("order");
  if (form) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var name = String(form.name.value || "").trim();
      var phone = String(form.phone.value || "").trim();
      var item = String(form.service.value || "").trim();
      var note = String(form.note.value || "").trim();
      if (name.length < 2) { status("اكتب اسمك الأول.", "bad"); form.name.focus(); return; }
      var d = digits(phone);
      if (d.length < 8) { status("رقم الموبايل مش مظبوط.", "bad"); form.phone.focus(); return; }
      var lines = ["حجز جديد — " + NAME, "الاسم: " + name, "الموبايل: " + phone];
      if (item) lines.push("الخدمة: " + item);
            if (form.when && form.when.value) lines.push("الميعاد: " + form.when.value);
      if (note) lines.push("ملاحظات: " + note);
      var url = "https://wa.me/" + WA + "?text=" + encodeURIComponent(lines.join("\n"));
      status("بنفتح واتساب…", "ok");
      try { window.open(url, "_blank", "noopener"); status("لو واتساب مافتحش، اضغط: " + url, "ok"); }
      catch (error) { status("المتصفح منع الفتح — ابعت على " + WA, "bad"); }
    });
  }
  document.querySelectorAll('a[href^="#"]').forEach(function (link) {
    link.addEventListener("click", function (event) {
      var target = document.querySelector(link.getAttribute("href"));
      if (!target) return;
      event.preventDefault();
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
})();
