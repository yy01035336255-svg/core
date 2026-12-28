/* ============================================================
   أرقام الواجهة لاتينية — قاعدة المستر يوسف رقم ٤
   (1234 مش ١٢٣٤)
   ------------------------------------------------------------
   بيحوّل أي رقم عربي-هندي ظاهر في نص الصفحة لرقم لاتيني، من غير
   ما يلمس قيم الحقول اللي بيكتبها المستخدم ولا محتوى script/style.
   بيشتغل مرة عند التحميل ومرة مع أي تغيير في الصفحة.
   ============================================================ */
(function () {
  "use strict";
  if (window.__latinDigits) return;
  window.__latinDigits = true;

  var MAP = { "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9" };
  var RE = /[٠-٩]/g;
  var HAS = /[٠-٩]/; /* اختبار من غير /g — الـ/g بيخلي lastIndex يتحرك */
  var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, INPUT: 1, CODE: 1, PRE: 1 };

  function fixText(text) {
    return text.replace(RE, function (d) { return MAP[d] || d; });
  }

  function walk(node) {
    if (!node) return;
    if (node.nodeType === 3) {
      var v = node.nodeValue;
      if (v && HAS.test(v)) node.nodeValue = fixText(v);
      return;
    }
    if (node.nodeType !== 1) return;
    if (SKIP[node.tagName]) return;
    if (node.isContentEditable) return;
    var children = node.childNodes;
    for (var i = 0; i < children.length; i++) walk(children[i]);
    var attrs = node.attributes;
    if (attrs) {
      for (var j = 0; j < attrs.length; j++) {
        var a = attrs[j];
        if (a && a.value && HAS.test(a.value) && /^(placeholder|title|aria-label|alt|value)$/i.test(a.name)) {
          a.value = fixText(a.value);
        }
      }
    }
  }

  function run() {
    try { walk(document.body); } catch (e) {}
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", run);
  } else {
    run();
  }
  try {
    var pending = false;
    var observer = new MutationObserver(function () {
      if (pending) return;
      pending = true;
      setTimeout(function () { pending = false; run(); }, 120);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  } catch (e) {}
})();
