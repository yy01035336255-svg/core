/* أرقام الواجهة لاتينية: ٠١٢٣٤٥٦٧٨٩ ← 0123456789
   التحويل بيحصل على اللي بيتعرض على الشاشة بس. الأرقام اللي بتتحفظ في البيانات
   أو بتتبعت في رسالة (زي نص فاتورة الواتساب) مبنلمسهاش، عشان مفيش حاجة قديمة تتلخبط. */
(function () {
  "use strict";
  if (window.__ycLatinDigits) return;
  window.__ycLatinDigits = true;

  var AR = "\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669";
  var FA = "\u06F0\u06F1\u06F2\u06F3\u06F4\u06F5\u06F6\u06F7\u06F8\u06F9";
  var RE = /[\u0660-\u0669\u06F0-\u06F9]/;
  var SKIP = /^(INPUT|TEXTAREA|SCRIPT|STYLE|SELECT|OPTION)$/;

  function fix(text) {
    var out = "";
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      var ar = AR.indexOf(ch), fa = FA.indexOf(ch);
      out += ar > -1 ? String(ar) : (fa > -1 ? String(fa) : ch);
    }
    return out;
  }

  function walk(node) {
    if (!node) return;
    if (node.nodeType === 3) {
      var value = node.nodeValue;
      if (value && RE.test(value)) node.nodeValue = fix(value);
      return;
    }
    if (node.nodeType !== 1 || SKIP.test(node.tagName)) return;
    var kids = node.childNodes;
    for (var i = 0; i < kids.length; i++) walk(kids[i]);
  }

  function start() {
    walk(document.body);
    var queued = false, batch = [];
    var obs = new MutationObserver(function (list) {
      batch = batch.concat(Array.prototype.slice.call(list));
      if (queued) return;
      queued = true;
      var run = function () {
        queued = false;
        var items = batch; batch = [];
        for (var i = 0; i < items.length; i++) {
          var m = items[i];
          if (m.type === "characterData") {
            var t = m.target;
            if (t.nodeValue && RE.test(t.nodeValue)) t.nodeValue = fix(t.nodeValue);
          } else {
            for (var j = 0; j < m.addedNodes.length; j++) walk(m.addedNodes[j]);
          }
        }
      };
      if (window.requestAnimationFrame) window.requestAnimationFrame(run); else setTimeout(run, 16);
    });
    obs.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start);
})();
