/* تمهيد اللوحة — كان سكربت مضمّن في index.html */

  (function () {
    try {
      var h = String(location.href || "");
      if (/(apiKey=|authType=|__\/auth)/.test(h)) sessionStorage.setItem("core.fb.ret", h);
    } catch (e) {}
  })();
  

  (function () {
    var d = document.documentElement;
    d.classList.add("core-locked");
    try {
      var s = JSON.parse(localStorage.getItem("core.auth.session") || "null");
      if (!s || !s.token || s.mode === "device") localStorage.removeItem("core.auth.session");
    } catch (e) {}
  })();
  