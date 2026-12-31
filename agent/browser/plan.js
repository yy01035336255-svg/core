/* ============================================================
   محلّل أوامر المتصفح — عربي → خطوات
   ------------------------------------------------------------
   ملف مشترك بين صفحة المتصفح (/agent/browser/) وتاب الأوركستراتور
   (/agent/)، فمفيش نسختين من نفس المنطق.
   الاستخدام: window.CoreBrowserPlan.plan("افتح … ودوس على …")
   ============================================================ */
(function () {
  "use strict";

  var MAX_STEPS = 25;

  var VERBS = {
    open: /^(?:افتح|روح\s+على|روح\s+ل|ادخل\s+على|ادخل|خش\s+على|خش|زور|open|go\s+to)\s+(.+)$/i,
    click: /^(?:دوس|اضغط|كليك|click)\s+(?:على\s+)?(.+)$/i,
    typeIn: /^(?:اكتب|املا|املاّ|fill)\s+["«]?(.+?)["»]?\s+(?:في|فى|in)\s+["«]?(.+?)["»]?$/i,
    typeFieldFirst: /^(?:اكتب|املا)\s+(?:في|فى)\s+["«]?(.+?)["»]?\s*[::]\s*(.+)$/i,
    read: /^(?:اقرا|اقرأ|هات|قولي|ايه|read)\s*(.*)$/i,
    shot: /^(?:صور|سكرينة|سكرين|screenshot|صورة)$/i,
    scrollDown: /^(?:انزل|اسكرول|scroll)\s*(?:لتحت|تحت|down)?$/i,
    scrollUp: /^(?:اطلع|اسكرول)\s*(?:لفوق|فوق|up)$/i,
    wait: /^(?:استنى|انتظر|wait)\s*([0-9٠-٩]+)?/i,
    back: /^(?:ارجع|رجوع|back)$/i,
    extract: /^(?:هات\s+كل|استخرج|extract)\s+(.+)$/i,
    select: /^(?:اختار|select)\s+(.+?)\s+(?:من|from)\s+(.+)$/i,
    press: /^(?:دوس|اضغط)\s+(?:على\s+)?(?:زرار\s+)?(?:enter|انتر|إدخال)$/i
  };

  function digits(text) {
    return String(text || "").replace(/[٠-٩]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩".indexOf(d); });
  }

  function looksUrl(text) {
    var s = String(text || "").trim();
    if (/^https?:\/\//i.test(s)) return true;
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/[^\s]*)?$/i.test(s.replace(/^www\./i, ""));
  }

  function stripQuotes(text) {
    return String(text || "").trim().replace(/^["«]/, "").replace(/["»]$/, "").trim();
  }

  function plan(raw) {
    var text = String(raw || "").trim();
    var steps = [];
    var unknown = [];
    if (!text) return { steps: steps, unknown: unknown };

    if (text.charAt(0) === "{" || text.charAt(0) === "[") {
      try {
        var parsed = JSON.parse(text);
        var list = Array.isArray(parsed) ? parsed : parsed.steps;
        if (Array.isArray(list)) {
          list.forEach(function (s) { if (s && s.type) steps.push(s); });
          return { steps: steps.slice(0, MAX_STEPS), unknown: [] };
        }
      } catch (e) { /* مش JSON — كمّل كلام عادي */ }
    }

    var clauses = digits(text)
      .split(/\n|،|؛|ثم|وبعدين|بعد\s+كده|\s+\+\s+|\s+و(?=(?:افتح|روح|ادخل|خش|دوس|اضغط|اكتب|اقرا|هات|انزل|ارجع|استنى|اختار|صور))/)
      .map(function (s) { return stripQuotes(s.replace(/^\s*(?:و|ثم)\s+/, "")); })
      .filter(function (s) { return s.length > 1; });

    clauses.forEach(function (clause) {
      var m;
      if ((m = clause.match(VERBS.open))) {
        var target = stripQuotes(m[1]).replace(/[.،]$/, "");
        if (looksUrl(target)) steps.push({ type: "goto", url: target });
        else steps.push({ type: "goto", url: "https://duckduckgo.com/html/?q=" + encodeURIComponent(target) });
        return;
      }
      if ((m = clause.match(VERBS.typeIn))) {
        steps.push({ type: "type", value: stripQuotes(m[1]), text: stripQuotes(m[2]), submit: true });
        return;
      }
      if ((m = clause.match(VERBS.typeFieldFirst))) {
        steps.push({ type: "type", text: stripQuotes(m[1]), value: stripQuotes(m[2]), submit: true });
        return;
      }
      if ((m = clause.match(VERBS.click))) {
        var label = stripQuotes(m[1]).replace(/[.،]$/, "");
        if (/^(enter|انتر|إدخال)$/i.test(label)) steps.push({ type: "press", key: "Enter" });
        else steps.push({ type: "click", text: label });
        return;
      }
      if ((m = clause.match(VERBS.extract))) { steps.push({ type: "extract", selector: stripQuotes(m[1]) }); return; }
      if ((m = clause.match(VERBS.select))) { steps.push({ type: "select", value: stripQuotes(m[1]), text: stripQuotes(m[2]) }); return; }
      if ((m = clause.match(VERBS.read))) {
        var what = stripQuotes(m[1] || "");
        steps.push(what && /^[.#\[]/.test(what) ? { type: "read", selector: what } : { type: "read" });
        return;
      }
      if (VERBS.shot.test(clause)) { steps.push({ type: "shot" }); return; }
      if (VERBS.scrollUp.test(clause)) { steps.push({ type: "scroll", dir: "up" }); return; }
      if (VERBS.scrollDown.test(clause)) { steps.push({ type: "scroll", dir: "down" }); return; }
      if ((m = clause.match(VERBS.wait))) { steps.push({ type: "wait", ms: (Number(m[1]) || 2) * 1000 }); return; }
      if (VERBS.back.test(clause)) { steps.push({ type: "back" }); return; }
      if (looksUrl(clause)) { steps.push({ type: "goto", url: clause }); return; }
      unknown.push(clause);
    });

    return { steps: steps.slice(0, MAX_STEPS), unknown: unknown };
  }

  function label(step) {
    var t = step.type;
    if (t === "goto") return "افتح " + String(step.url || "").slice(0, 70);
    if (t === "click") return "دوس على «" + String(step.text || step.selector || "") + "»";
    if (t === "type") return "اكتب «" + String(step.value || "").slice(0, 40) + "» في «" + String(step.text || "أول خانة") + "»";
    if (t === "read") return "اقرا " + (step.selector || "الصفحة");
    if (t === "extract") return "هات كل " + String(step.selector || "");
    if (t === "scroll") return step.dir === "up" ? "اطلع لفوق" : "انزل لتحت";
    if (t === "wait") return "استنى " + Math.round((Number(step.ms) || 0) / 1000) + " ثانية";
    if (t === "select") return "اختار «" + String(step.value || "") + "»";
    if (t === "back") return "ارجع";
    if (t === "shot") return "صورة";
    if (t === "press") return "دوس " + String(step.key || "Enter");
    if (t === "upload") return "ارفع ملف في «" + String(step.text || "خانة الملف") + "»";
    return t;
  }


  window.CoreBrowserPlan = { plan: plan, label: label };
})();
