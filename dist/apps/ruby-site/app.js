(function () {
  "use strict";
  var out = document.getElementById("out");
  var btn = document.getElementById("go");
  if (btn) {
    btn.addEventListener("click", function () {
      var now = new Date();
      out.textContent = "الوقت دلوقتي: " + now.toLocaleTimeString("ar-EG") + " — الموقع شغال أوفلاين كمان.";
    });
  }
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }
})();
