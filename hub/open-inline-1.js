(function () {
  "use strict";
  var id = new URLSearchParams(location.search).get("t") || "";
  var frame = document.getElementById("app");
  var note = document.getElementById("note");
  var nameEl = document.getElementById("n");
  var emojiEl = document.getElementById("e");

  // اسم الأداة وإيموجيها من نفس الملف اللي بيغذّي الصفحة
  fetch("tools.json", { cache: "no-cache" }).then(function (r) { return r.json(); }).then(function (data) {
    var tool = (data.tools || []).filter(function (t) { return t.id === id; })[0];
    if (!tool) return;
    nameEl.textContent = tool.name;
    emojiEl.textContent = tool.emoji || "▦";
    document.title = tool.name + " — مستر يوسف";
  }).catch(function () {});

  // التطبيق مالوش لينكات جوه الصفحة، فبندوس على الأداة جواه بعد ما يحمّل
  function openTool() {
    if (!id) return;
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      var target = null;
      try {
        var doc = frame.contentDocument;
        if (doc) target = doc.querySelector('[data-open="' + id.replace(/"/g, '\\"') + '"]');
      } catch (e) { target = null; }

      if (target) {
        clearInterval(timer);
        try { target.click(); } catch (e) {}
        note.hidden = true;
      } else if (tries > 60) {
        clearInterval(timer);
        note.hidden = false;
      }
    }, 150);
  }

  frame.addEventListener("load", openTool);
  if (frame.contentDocument && frame.contentDocument.readyState === "complete") openTool();
})();
