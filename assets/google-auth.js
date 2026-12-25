/* ---- الدخول بحساب Google ----
   بيضيف زرار «الدخول بجوجل» في قسم الحساب والمزامنة (٧)، وبيفتح شاشة جوجل
   عن طريق Supabase. سوبابيز بترجّع الجلسة في عنوان الصفحة، وaccount.js
   بياخدها من الـhash ويحفظها — فمفيش أي خطوة تانية مطلوبة من المستخدم. */
(function () {
  "use strict";

  var DEFAULT_URL = "https://jbmhwoxrvcokvsaerlla.supabase.co";

  function sbUrl() {
    try {
      var saved = localStorage.getItem("core.sb.url");
      if (saved) return String(saved).replace(/\/+$/, "");
      var field = document.getElementById("sb-url");
      if (field && field.value) return String(field.value).replace(/\/+$/, "");
    } catch (error) {}
    return DEFAULT_URL;
  }

  function start() {
    var back = location.origin + location.pathname;
    location.href = sbUrl() + "/auth/v1/authorize?provider=google&redirect_to=" + encodeURIComponent(back);
  }

  function mount() {
    try {
      var signin = document.getElementById("sb-signin");
      if (!signin || document.getElementById("sb-google")) return;
      var button = document.createElement("button");
      button.type = "button";
      button.id = "sb-google";
      button.className = "ghost";
      button.textContent = "الدخول بجوجل";
      button.addEventListener("click", start);
      signin.parentNode.insertBefore(button, signin.nextSibling);
    } catch (error) {}
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
  document.addEventListener("core:section", mount);
})();
