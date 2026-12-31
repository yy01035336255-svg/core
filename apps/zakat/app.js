/* حاسبة الزكاة */
(function () {
  "use strict";
  var KEY = "zakat.v1";
  var $ = function (id) { return document.getElementById(id); };
  var FIELDS = ["cash", "bank", "goldG", "goldP", "silverG", "silverP", "invest", "stock", "owed", "debt"];

  function num(v) { var n = parseFloat(String(v).replace(/[^\d.\-]/g, "")); return isFinite(n) ? n : 0; }
  function money(n) {
    return (Math.round(n * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 }) + " ج.م";
  }
  function toast(m) {
    var t = $("toast"); t.textContent = m; t.hidden = false;
    clearTimeout(t._t); t._t = setTimeout(function () { t.hidden = true; }, 2300);
  }

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY) || "null") || {}; } catch (e) { return {}; }
  }
  function save() {
    var o = { basis: $("basis").value };
    FIELDS.forEach(function (f) { o[f] = $("f_" + f) ? $("f_" + f).value : $(f).value; });
    try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {}
  }

  function calc() {
    var gold = num($("goldG").value) * num($("goldP").value);
    var silver = num($("silverG").value) * num($("silverP").value);
    var assets = num($("cash").value) + num($("bank").value) + gold + silver +
      num($("invest").value) + num($("stock").value) + num($("owed").value);
    var net = Math.max(0, assets - num($("debt").value));
    var basis = $("basis").value;
    var nisab = basis === "gold" ? 85 * num($("goldP").value) : 595 * num($("silverP").value);
    var due = net >= nisab && nisab > 0;
    return { gold: gold, silver: silver, assets: assets, net: net, nisab: nisab, due: due, zakat: due ? net * 0.025 : 0 };
  }

  function render() {
    var r = calc();
    $("tGold").textContent = money(r.gold);
    $("tSilver").textContent = money(r.silver);
    $("tAssets").textContent = money(r.assets);
    $("tNet").textContent = money(r.net);
    $("tNisab").textContent = money(r.nisab);
    $("tZakat").textContent = money(r.zakat);
    $("tZakat").style.color = r.due ? "#0f7b3f" : "#6b6b6b";
    $("nisabHint").textContent = $("basis").value === "gold"
      ? "النصاب = 85 جرام ذهب × سعر الجرام = " + money(r.nisab)
      : "النصاب = 595 جرام فضة × سعر الجرام = " + money(r.nisab);
    $("tNote").textContent = r.due
      ? "مالك بلغ النصاب — الزكاة " + money(r.zakat) + " لو عدّى عليه حول."
      : "مالك لسه أقل من النصاب (" + money(r.nisab) + ") — مفيش زكاة على المال في الحالة دي.";
    save();
  }

  function copyResult() {
    var r = calc();
    var txt = "حساب الزكاة\n" +
      "إجمالي الأصول: " + money(r.assets) + "\n" +
      "بعد خصم اللي عليّ: " + money(r.net) + "\n" +
      "النصاب: " + money(r.nisab) + "\n" +
      "الزكاة المستحقة (2.5%): " + money(r.zakat) +
      (r.due ? "" : "\n(المال أقل من النصاب)");
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () { toast("اتنقلت النتيجة"); }, function () { fb(txt); });
    } else fb(txt);
  }
  function fb(txt) {
    var ta = document.createElement("textarea");
    ta.value = txt; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); toast("اتنقلت"); } catch (e) { toast("انسخها بإيدك"); }
    ta.remove();
  }

  document.addEventListener("DOMContentLoaded", function () {
    var saved = load();
    if (saved.basis) $("basis").value = saved.basis;
    FIELDS.forEach(function (f) {
      if (saved[f] != null && saved[f] !== "") $(f).value = saved[f];
      $(f).addEventListener("input", render);
    });
    $("basis").addEventListener("change", render);
    $("btnCopy").addEventListener("click", copyResult);
    render();
  });
})();
