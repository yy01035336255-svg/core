/* ============================================================
   مستر يوسف — بطاقة عمل رقمية (v3.85.0)
   ------------------------------------------------------------
   بياناتك في خانة واحدة، وبتطلع بطاقة .vcf تنزل على الموبايل
   وأي حد يفتحها يتضاف عنده في جهات الاتصال.
   كله على الجهاز: مفيش نت ولا مفتاح.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;

  var FIELDS = [
    ["vc-name", "FN"],
    ["vc-title", "TITLE"],
    ["vc-org", "ORG"],
    ["vc-phone", "TEL"],
    ["vc-email", "EMAIL"],
    ["vc-site", "URL"],
    ["vc-address", "ADR"]
  ];

  function setStatus(text, tone) {
    var el = $("vc-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  function value(id) {
    var el = $(id);
    return el ? String(el.value || "").trim() : "";
  }

  // في vCard لازم نفصل بفاصلة منقوطة ونهرّب الفواصل والأسطر
  function esc(text) {
    return String(text || "")
      .replace(/\\/g, "\\\\")
      .replace(/\n/g, "\\n")
      .replace(/,/g, "\\,")
      .replace(/;/g, "\\;");
  }

  function build() {
    var name = value("vc-name");
    if (!name) return "";
    var lines = ["BEGIN:VCARD", "VERSION:3.0", "N:" + esc(name) + ";;;;", "FN:" + esc(name)];
    var title = value("vc-title");
    if (title) lines.push("TITLE:" + esc(title));
    var org = value("vc-org");
    if (org) lines.push("ORG:" + esc(org));
    var phone = value("vc-phone");
    if (phone) lines.push("TEL;TYPE=CELL:" + esc(phone));
    var email = value("vc-email");
    if (email) lines.push("EMAIL;TYPE=INTERNET:" + esc(email));
    var site = value("vc-site");
    if (site) lines.push("URL:" + esc(site));
    var address = value("vc-address");
    if (address) lines.push("ADR;TYPE=HOME:;;" + esc(address) + ";;;;");
    lines.push("NOTE:بطاقة من لوحة مستر يوسف");
    lines.push("END:VCARD");
    return lines.join("\r\n") + "\r\n";
  }

  function render() {
    var box = $("vc-preview");
    if (!box) return;
    var text = build();
    box.textContent = text || "اكتب اسمك الأول، والباقي اختياري — البطاقة بتتكوّن لوحدها هنا.";
    var down = $("vc-download");
    if (down) down.disabled = !text;
    var copy = $("vc-copy");
    if (copy) copy.disabled = !text;
  }

  function fileName() {
    var name = value("vc-name").replace(/[\\/:*?"<>|]/g, "").replace(/\s+/g, "-");
    return (name || "card") + ".vcf";
  }

  function download() {
    var text = build();
    if (!text) { setStatus("اكتب اسمك الأول.", "bad"); return; }
    try {
      var blob = new Blob([text], { type: "text/vcard;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = fileName();
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      setStatus("البطاقة نزلت: " + fileName(), "ok");
    } catch (error) {
      setStatus("المتصفح مش سامح بالتنزيل — استخدم «انسخ» بدلها.", "bad");
    }
  }

  function copy() {
    var text = build();
    if (!text) { setStatus("اكتب اسمك الأول.", "bad"); return; }
    var done = function () { setStatus("نص البطاقة اتنسخ ✓", "ok"); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { setStatus("المتصفح مش سامح بالنسخ.", "bad"); });
        return;
      }
      var temp = document.createElement("textarea");
      temp.value = text;
      document.body.appendChild(temp);
      temp.select();
      document.execCommand("copy");
      document.body.removeChild(temp);
      done();
    } catch (error) { setStatus("المتصفح مش سامح بالنسخ.", "bad"); }
  }

  function init() {
    var buildBtn = $("vc-build");
    if (!buildBtn) return;
    if (!buildBtn.dataset.bound) {
      buildBtn.dataset.bound = "1";
      buildBtn.addEventListener("click", function () {
        render();
        if (!value("vc-name")) { setStatus("اكتب اسمك الأول.", "bad"); return; }
        setStatus("البطاقة جاهزة — نزّلها أو انسخها.", "ok");
      });
      FIELDS.forEach(function (pair) {
        var el = $(pair[0]);
        if (el) el.addEventListener("input", render);
      });
      var down = $("vc-download");
      if (down) down.addEventListener("click", download);
      var cp = $("vc-copy");
      if (cp) cp.addEventListener("click", copy);
    }
    render();
  }

  window.CoreVCard = { init: init, build: build, esc: esc, fileName: fileName };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else setTimeout(init, 0);
})();
