/* ============================================================
   مستر يوسف — حاسبة الخصومات (v3.88.0)
   ------------------------------------------------------------
   السعر الأصلي والخصم (نسبة أو مبلغ)، وبيطلع السعر بعد الخصم
   والتوفير، وكمان نص عرض جاهز تبعته للعميل.
   كله على الجهاز: مفيش نت ولا مفتاح.
   ============================================================ */
(function () {
  "use strict";

  var B = window.CoreBridge;
  if (!B) return;

  var $ = B.$;

  function fmt(value) {
    var n = Number(value) || 0;
    try { return n.toLocaleString("ar-EG-u-nu-latn", { maximumFractionDigits: 2 }); }
    catch (error) { return String(n); }
  }

  function money(value) { return fmt(value) + " ج.م"; }

  function setStatus(text, tone) {
    var el = $("dc-status");
    if (!el) return;
    el.textContent = text || "";
    el.className = "status" + (tone ? " " + tone : "");
  }

  function val(id) { var el = $(id); return el ? String(el.value || "").trim() : ""; }

  function calc(price, mode, value) {
    var p = Number(price) || 0;
    var v = Number(value) || 0;
    var save = mode === "amount" ? v : p * v / 100;
    if (save < 0) save = 0;
    if (save > p) save = p;
    var final = Math.round((p - save) * 100) / 100;
    return { price: p, save: Math.round(save * 100) / 100, final: final, percent: p > 0 ? Math.round(save / p * 100) : 0 };
  }

  function offerText(r, name) {
    return "*" + (name || "عرض") + "*\n• السعر قبل: " + money(r.price) +
      "\n• الخصم: " + money(r.save) + (r.percent ? " (" + fmt(r.percent) + "%)" : "") +
      "\n• السعر بعد الخصم: " + money(r.final);
  }

  function render() {
    var box = $("dc-result");
    if (!box) return;
    var price = parseFloat(val("dc-price"));
    if (!isFinite(price) || price <= 0) { box.hidden = true; box.innerHTML = ""; return; }
    var mode = val("dc-mode") === "amount" ? "amount" : "percent";
    var r = calc(price, mode, val("dc-value"));
    box.hidden = false;
    box.innerHTML = "";
    var line = document.createElement("p");
    line.className = "st-low-title";
    line.textContent = "السعر بعد الخصم: " + money(r.final) + " · بتوفير " + money(r.save);
    box.appendChild(line);
    var hint = document.createElement("p");
    hint.className = "hint";
    hint.textContent = r.percent ? "ده خصم " + fmt(r.percent) + "% من " + money(r.price) + "." : "مفيش خصم متطبّق لسه.";
    box.appendChild(hint);
  }

  function init() {
    var btn = $("dc-calc");
    if (!btn) return;
    if (!btn.dataset.bound) {
      btn.dataset.bound = "1";
      btn.addEventListener("click", function () {
        var price = parseFloat(val("dc-price"));
        if (!isFinite(price) || price <= 0) { setStatus("اكتب السعر الأصلي الأول.", "bad"); return; }
        render();
        var r = calc(price, val("dc-mode") === "amount" ? "amount" : "percent", val("dc-value"));
        setStatus("السعر بعد الخصم " + money(r.final) + ".", "ok");
      });
      ["dc-price", "dc-value", "dc-mode"].forEach(function (id) {
        var el = $(id);
        if (el) { el.addEventListener("input", render); el.addEventListener("change", render); }
      });
      var copy = $("dc-copy");
      if (copy) copy.addEventListener("click", function () {
        var price = parseFloat(val("dc-price"));
        if (!isFinite(price) || price <= 0) { setStatus("احسب الأول.", "bad"); return; }
        var r = calc(price, val("dc-mode") === "amount" ? "amount" : "percent", val("dc-value"));
        var text = offerText(r, val("dc-name"));
        var done = function () { setStatus("نص العرض اتنسخ ✓", "ok"); };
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
      });
    }
    render();
  }

  window.CoreDiscount = { init: init, calc: calc, offerText: offerText };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else setTimeout(init, 0);
})();
