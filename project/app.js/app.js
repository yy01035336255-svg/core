(function () {
    var list = document.getElementById("pj-list");
    var editor = document.getElementById("pj-editor");
    var log = document.getElementById("pj-log");
    var saveBtn = document.getElementById("pj-save");
    var current = null;

    function fmtBytes(n) {
      if (n < 1024) return n + " بايت";
      if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " كيلو";
      return (n / 1024 / 1024).toFixed(2) + " ميجا";
    }

    function refresh() {
      var stats = CoreProject.stats();
      document.getElementById("pj-stats").textContent = stats.name ? (stats.name + " · " + fmtBytes(stats.bytes)) : "مفيش مشروع";
      document.getElementById("pj-count").textContent = stats.files.toLocaleString("ar-EG");
      var items = CoreProject.files();
      list.innerHTML = "";
      items.forEach(function (item) {
        var row = document.createElement("button");
        row.type = "button";
        row.className = "pj-file" + (item.path === current ? " pj-file--on" : "");
        row.innerHTML = '<span class="pj-file__name">' + String(item.path).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;") + '</span><span class="pj-file__size">' + fmtBytes(item.size) + '</span>';
        row.addEventListener("click", function () { openFile(item.path); });
        list.appendChild(row);
      });
      if (!items.length) list.innerHTML = '<p class="pj-hint">مفيش ملفات — ارفع ملف zip الأول.</p>';
    }

    function openFile(path) {
      current = path;
      var text = CoreProject.read(path);
      editor.value = text == null ? "" : text;
      editor.disabled = text == null;
      saveBtn.disabled = text == null;
      document.getElementById("pj-open-name").textContent = path;
      refresh();
    }

    document.getElementById("pj-file").addEventListener("change", function (event) {
      var file = event.target.files && event.target.files[0];
      if (!file) return;
      log.textContent = "بيفك الضغط…";
      CoreProject.open(file).then(function (result) {
        if (!result.ok) {
          if (result.reason === "too-big") log.textContent = "الملف أكبر من ٢٠ ميجا (" + fmtBytes(result.size) + ").";
          else if (result.reason === "not-zip") log.textContent = "الملف مش zip.";
          else log.textContent = "مش عارف أفتح الملف: " + (result.reason || "خطأ");
          return;
        }
        log.textContent = "تم: " + result.files + " ملف نصي (" + fmtBytes(result.bytes) + ")، واتجاهل " + result.skipped + " ملف.";
        current = null;
        editor.value = "";
        editor.disabled = true;
        saveBtn.disabled = true;
        refresh();
      }).catch(function (error) {
        log.textContent = "الملف مش zip سليم: " + (error && error.message ? error.message : error);
      });
    });

    saveBtn.addEventListener("click", function () {
      if (!current) return;
      CoreProject.write(current, editor.value);
      log.textContent = "اتحفظ: " + current + " (في المتصفح).";
      refresh();
    });

    document.getElementById("pj-export").addEventListener("click", function () {
      CoreProject.exportZip().then(function (result) {
        log.textContent = result.ok ? ("اتنزّل zip فيه " + result.files + " ملف (" + fmtBytes(result.bytes) + ").") : "التنزيل محتاج مكتبة الضغط.";
      });
    });

    document.getElementById("pj-clear").addEventListener("click", function () {
      CoreProject.clear();
      current = null;
      editor.value = "";
      editor.disabled = true;
      saveBtn.disabled = true;
      log.textContent = "اتمسح.";
      refresh();
    });

    refresh();
  })();

if (window.CoreShell) CoreShell.mount({ name: "مشروع ZIP", logo: "../shared/logo.svg", hub: "../hub/" });
