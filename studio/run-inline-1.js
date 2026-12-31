(function () {
  "use strict";
  var PKEY = "studio.projects.v1";
  var params = new URLSearchParams(location.search);
  var id = params.get("p") || "";

  function slug(name) {
    return String(name || "program").trim().replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, "-").slice(0, 60) || "program";
  }

  var projects = [];
  try {
    var raw = localStorage.getItem(PKEY);
    if (raw) {
      var arr = JSON.parse(raw);
      if (Array.isArray(arr)) projects = arr;
    }
  } catch (e) { projects = []; }

  var project = projects.filter(function (p) { return p && p.id === id; })[0];
  if (!project) project = projects[0];

  var btn = document.getElementById("dl");
  var hint = document.getElementById("hint");

  if (!project || !project.code) {
    hint.textContent = "مفيش برنامج محفوظ على الجهاز ده — ارجع للاستوديو وابنيه الأول.";
    return;
  }

  document.getElementById("title").textContent = project.name || "نزّل البرنامج";

  btn.hidden = false;
  btn.addEventListener("click", function () {
    var blob = new Blob([project.code], { type: "text/html;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = slug(project.name) + ".html";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
    hint.textContent = "نزل الملف — افتحه من ملفات جهازك عشان يشتغل.";
  });
})();
