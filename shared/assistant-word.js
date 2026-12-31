/* ============================================================
   كلمة المساعد — مستر يوسف
   ------------------------------------------------------------
   الكلمة اللي بتنادي بيها المساعد بتتحفظ في إعداداته على الجهاز،
   وكل زرار مكتوب عليه [data-assistant-word] بياخد الكلمة دي.
   مفيش شبكة ومفيش حساب: التخزين محلي زي باقي الإعدادات.
   ============================================================ */
(function (root) {
  "use strict";
  var KEY = "core.assistant.word.v1";
  var DEFAULT = "المساعد";

  function word() {
    try {
      var saved = String(root.localStorage.getItem(KEY) || "").trim();
      return saved || DEFAULT;
    } catch (error) { return DEFAULT; }
  }

  function apply(doc) {
    var d = doc || root.document;
    if (!d) return 0;
    var nodes = d.querySelectorAll("[data-assistant-word]");
    for (var i = 0; i < nodes.length; i++) nodes[i].textContent = word();
    return nodes.length;
  }

  function set(value) {
    var clean = String(value == null ? "" : value).trim().slice(0, 24) || DEFAULT;
    try { root.localStorage.setItem(KEY, clean); } catch (error) {}
    apply();
    return clean;
  }

  root.CoreAssistantWord = { KEY: KEY, DEFAULT: DEFAULT, word: word, set: set, apply: apply };

  if (root.document) {
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", function () { apply(); });
    else apply();
  }
})(window);
