/* ---- الدخول بحساب Google ----
   ١) بيلقط توكن الجلسة اللي سوبابيز بترجّعه في عنوان الصفحة قبل أي كود تاني
      (الراوتر بيمسح الـhash)، وبيحفظه في نفس مكان account.js.
   ٢) بيضيف زرار «الدخول بجوجل» في قسم الحساب والمزامنة (٧). */
(function () {
  "use strict";

  var PENDING = "core.oauth.pending";
  var SESSION = "core.sb.session";
  var DEFAULT_URL = "https://jbmhwoxrvcokvsaerlla.supabase.co";

  function capture() {
    try {
      var raw = String(location.hash || "").replace(/^#/, "");
      if (raw && raw.indexOf("access_token=") !== -1) sessionStorage.setItem(PENDING, raw);
    } catch (error) {}
  }

  function apply() {
    var raw = "";
    try { raw = sessionStorage.getItem(PENDING) || ""; } catch (error) {}
    if (!raw) return;
    try { sessionStorage.removeItem(PENDING); } catch (error) {}
    var params;
    try { params = new URLSearchParams(raw); } catch (error) { return; }
    var token = params.get("access_token");
    if (!token) return;
    var expiresIn = Number(params.get("expires_in") || 3600);
    var session = {
      access_token: token,
      refresh_token: params.get("refresh_token") || "",
      expires_at: Date.now() + (expiresIn - 60) * 1000,
      user: null
    };
    try { localStorage.setItem(SESSION, JSON.stringify(session)); } catch (error) { return; }
    try { history.replaceState(null, "", location.pathname); } catch (error) { location.hash = ""; }
    document.dispatchEvent(new CustomEvent("core:auth-changed"));
  }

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
    var go = function () {
      var back = location.origin + location.pathname;
      location.href = sbUrl() + "/auth/v1/authorize?provider=google&redirect_to=" + encodeURIComponent(back);
    };
    /* ضغطة واحدة: Firebase الأول (لو متاح) وبعدها Supabase — فشل Firebase مبيوقفش الدخول */
    if (window.YC && window.YC.fb && window.YC.fb.linkQuietly) {
      window.YC.fb.linkQuietly().then(go, go);
      return;
    }
    go();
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

  capture();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { apply(); mount(); });
  } else {
    apply();
    mount();
  }
  document.addEventListener("core:section", mount);
})();
