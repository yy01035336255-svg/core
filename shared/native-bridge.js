/* جسر أندرويد — بيشتغل بس جوه تطبيق APK، وفي المتصفح مابيعملش حاجة.
   بيحوّل الطبع لطبع النظام، وتنزيل الملفات لحفظ في مجلد التطبيق. */
(function () {
  "use strict";
  if (!window.AndroidBridge) return;
  var AB = window.AndroidBridge;

  var origPrint = window.print ? window.print.bind(window) : function () {};
  window.print = function () {
    try {
      if (AB.printPage) { AB.printPage(); return; }
    } catch (e) {}
    origPrint();
  };

  if (!AB.saveBase64) return;
  var proto = window.HTMLAnchorElement && HTMLAnchorElement.prototype;
  if (!proto || !proto.click) return;
  var origClick = proto.click;

  proto.click = function () {
    var self = this;
    var href = self.href || "";
    var name = self.getAttribute("download") || "file";
    if (href.indexOf("blob:") === 0 || href.indexOf("data:") === 0) {
      try {
        fetch(href).then(function (r) { return r.blob(); }).then(function (b) {
          var fr = new FileReader();
          fr.onload = function () {
            var s = String(fr.result);
            var i = s.indexOf(",");
            AB.saveBase64(name, i > -1 ? s.slice(i + 1) : s);
          };
          fr.readAsDataURL(b);
        }).catch(function () { origClick.call(self); });
      } catch (e) { origClick.call(self); }
      return;
    }
    return origClick.call(self);
  };
})();
