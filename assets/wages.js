/* ============================================================
   مستر يوسف — حاسبة الأجور (v3.93.0)
   ------------------------------------------------------------
   أجر الساعة والساعات والإضافي والخصومات، وبيطلع الصافي
   اللي المفروض يتدفع، مع نص جاهز للنسخ.
   كله على الجهاز: مفيش نت ولا مفتاح.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;
  var EXTRA_RATE = 1.5;

  function fmt(value) {
    var n = Number(value) || 0;
    try { return n.toLocaleString("ar-EG-u-nu-latn", { maximumFractionDigits: 2 }); }
    catch (error) { return String(n); }
  }

  function money(value) { return fmt(value) + " ج.م"; }

  function setStatus(text, tone) {
    var el = $("wg-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  function val(id) { var el = $(id); return el ? String(el.value || "").trim() : ""; }

  function calc(rate, hours, extra, deduct) {
    var r = Number(rate) || 0;
    var h = Number(hours) || 0;
    var e = Number(extra) || 0;
    var d = Number(deduct) || 0;
    var base = Math.round(r * h * 100) / 100;
    var extraPay = Math.round(r * EXTRA_RATE * e * 100) / 100;
    var gross = Math.round((base + extraPay) * 100) / 100;
    var net = Math.round((gross - d) * 100) / 100;
    return { rate: r, hours: h, extra: e, base: base, extraPay: extraPay, gross: gross, deduct: d, net: net };
  }

  function payText(p, name) {
    return "*" + (name || "الأجر") + "*\n• الساعات: " + fmt(p.hours) + " × " + money(p.rate) + " = " + money(p.base) +
      (p.extra ? "\n• إضافي: " + fmt(p.extra) + " ساعة × " + fmt(EXTRA_RATE) + " = " + money(p.extraPay) : "") +
      "\n• الإجمالي: " + money(p.gross) +
      (p.deduct ? "\n• خصومات: " + money(p.deduct) : "") +
      "\n• الصافي: " + money(p.net);
  }

  function render() {
    var box = $("wg-result");
    if (!box) return;
    var rate = parseFloat(val("wg-rate"));
    if (!isFinite(rate) || rate <= 0) { box.hidden = true; box.innerHTML = ""; return; }
    var p = calc(rate, val("wg-hours"), val("wg-extra"), val("wg-deduct"));
    box.hidden = false;
    box.innerHTML = "";
    var line = document.createElement("p");
    line.className = "st-low-title";
    line.textContent = "الصافي: " + money(p.net);
    box.appendChild(line);
    var hint = document.createElement("p");
    hint.className = "hint";
    hint.textContent = "أساسي " + money(p.base) + (p.extra ? " + إضافي " + money(p.extraPay) : "") + " = " + money(p.gross) + (p.deduct ? " − خصومات " + money(p.deduct) : "") + ".";
    box.appendChild(hint);
  }

  function init() {
    var btn = $("wg-calc");
    if (!btn) return;
    if (!btn.dataset.bound) {
      btn.dataset.bound = "1";
      btn.addEventListener("click", function () {
        var rate = parseFloat(val("wg-rate"));
        if (!isFinite(rate) || rate <= 0) { setStatus("اكتب أجر الساعة الأول.", "bad"); return; }
        render();
        var p = calc(rate, val("wg-hours"), val("wg-extra"), val("wg-deduct"));
        setStatus("الصافي " + money(p.net) + ".", "ok");
      });
      ["wg-rate", "wg-hours", "wg-extra", "wg-deduct"].forEach(function (id) {
        var el = $(id);
        if (el) el.addEventListener("input", render);
      });
      var copy = $("wg-copy");
      if (copy) copy.addEventListener("click", function () {
        var rate = parseFloat(val("wg-rate"));
        if (!isFinite(rate) || rate <= 0) { setStatus("احسب الأول.", "bad"); return; }
        var body = payText(calc(rate, val("wg-hours"), val("wg-extra"), val("wg-deduct")), val("wg-name"));
        var done = function () { setStatus("كشف الأجر اتنسخ ✓", "ok"); };
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(body).then(done, function () { setStatus("المتصفح مش سامح بالنسخ.", "bad"); });
            return;
          }
          var temp = document.createElement("textarea");
          temp.value = body;
          document.body.appendChild(temp);
          temp.select();
          document.execCommand("copy");
          document.body.removeChild(temp);
          done();
        } catch (error) { setStatus("المتصفح مش سامح بالنسخ.", "bad"); }
      });
    }
    render();
  }

  window.CoreWages = { init: init, calc: calc, payText: payText };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else setTimeout(init, 0);
})();
