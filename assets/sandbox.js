/* ============================================================
   صندوق تنفيذ معزول — Web Worker من blob
   ------------------------------------------------------------
   الكود اللي بيتنفذ هنا مش كود اللوحة: بيتحط جوه ملف العامل نفسه (مش eval)،
   والعامل مالوش DOM ولا localStorage ولا document ولا أي وصول لصفحة اللوحة.
   يعني أي كود جاي من المستخدم أو من موديل مابيقدرش يقرا مفاتيح ولا جلسة.
   فيه مهلة، وبعدها العامل بيتقفل بالكامل (terminate).
   ============================================================ */
(function () {
  "use strict";

  function build(userCode) {
    return [
      '"use strict";',
      'var __logs = [];',
      'function __fmt(v) { try { return (v && typeof v === "object") ? JSON.stringify(v) : String(v); } catch (e) { return String(v); } }',
      'var console = {',
      '  log: function () { __logs.push([].slice.call(arguments).map(__fmt).join(" ")); },',
      '  error: function () { __logs.push([].slice.call(arguments).map(__fmt).join(" ")); },',
      '  warn: function () { __logs.push([].slice.call(arguments).map(__fmt).join(" ")); }',
      '};',
      'self.onmessage = function (ev) {',
      '  var d = ev && ev.data ? ev.data : {};',
      '  try {',
      '    var __out = (function (input, vars, params, console) {',
      userCode,
      '    })(d.input, d.vars, d.params, console);',
      '    Promise.resolve(__out).then(function (value) {',
      '      var __json = "";',
      '      try { __json = JSON.stringify(value === undefined ? null : value); } catch (e) { __json = ""; }',
      '      self.postMessage({ ok: true, value: __fmt(value === undefined ? "" : value), json: __json, logs: __logs });',
      '    }, function (error) {',
      '      self.postMessage({ ok: false, error: String((error && error.message) || error), logs: __logs });',
      '    });',
      '  } catch (error) {',
      '    self.postMessage({ ok: false, error: String((error && error.message) || error), logs: __logs });',
      '  }',
      '};'
    ].join("\n");
  }

  var available = (typeof Worker !== "undefined") && (typeof Blob !== "undefined") && !!(window.URL && window.URL.createObjectURL);

  /* run(code, {timeoutMs, input, vars, params}) → Promise<{ok, value, error, logs}> */
  function run(code, options) {
    var opts = options || {};
    var timeoutMs = Math.min(Math.max(Number(opts.timeoutMs) || 3000, 300), 10000);
    if (!available) {
      return Promise.resolve({ ok: false, error: "المتصفح ده مش بيدعم صندوق التنفيذ.", logs: [] });
    }
    return new Promise(function (resolve) {
      var worker = null;
      var url = null;
      var settled = false;
      var timer = null;

      function finish(result) {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        try { if (worker) worker.terminate(); } catch (e) {}
        try { if (url) URL.revokeObjectURL(url); } catch (e) {}
        resolve(result);
      }

      try {
        var blob = new Blob([build(String(code || ""))], { type: "text/javascript" });
        url = URL.createObjectURL(blob);
        worker = new Worker(url);
      } catch (error) {
        return finish({ ok: false, error: "الصندوق مش متاح: " + ((error && error.message) || "خطأ"), logs: [] });
      }

      timer = setTimeout(function () {
        finish({ ok: false, error: "الكود أخد وقت أطول من " + Math.round(timeoutMs / 1000) + " ثانية واتوقف.", logs: [] });
      }, timeoutMs);

      worker.onmessage = function (ev) {
        var data = (ev && ev.data) || {};
        finish({ ok: data.ok === true, value: data.value, error: data.error, logs: data.logs || [] });
      };
      worker.onerror = function (ev) {
        finish({ ok: false, error: String((ev && ev.message) || "خطأ في الكود"), logs: [] });
      };

      try {
        worker.postMessage({ input: opts.input, vars: opts.vars, params: opts.params });
      } catch (error) {
        finish({ ok: false, error: String((error && error.message) || "تعذّر تشغيل الكود"), logs: [] });
      }
    });
  }

  /* فحص صيغة من غير eval: الكود بيتحط جوه دالة مابتتنفذش جوه عامل معزول.
     لو فيه خطأ صيغة، العامل بيفشل في التحميل وبيرجّع خطأ. */
  function check(code, options) {
    var opts = options || {};
    var timeoutMs = Math.min(Math.max(Number(opts.timeoutMs) || 3000, 300), 8000);
    if (!available) return Promise.resolve({ ok: true, skipped: true });
    var source = "function __core_check__() {\n" + String(code || "") + "\n}\nself.postMessage({ ok: true });";
    return new Promise(function (resolve) {
      var worker = null, url = null, settled = false, timer = null;
      function finish(result) {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        try { if (worker) worker.terminate(); } catch (e) {}
        try { if (url) URL.revokeObjectURL(url); } catch (e) {}
        resolve(result);
      }
      try {
        url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
        worker = new Worker(url);
      } catch (error) {
        return finish({ ok: false, error: String((error && error.message) || "تعذّر الفحص") });
      }
      timer = setTimeout(function () { finish({ ok: false, error: "الفحص أخد وقت أطول من المتوقع." }); }, timeoutMs);
      worker.onmessage = function () { finish({ ok: true }); };
      worker.onerror = function (ev) { finish({ ok: false, error: String((ev && ev.message) || "خطأ في الصيغة") }); };
    });
  }

  window.CoreSandbox = { run: run, check: check, available: available };
})();
