/* الأتمتة — عقدة ٤: كود JS
   كود بسيط معزول (Web Worker) — بياخد input/vars/params ويرجّع قيمة.
   مخرج: {ok, data, error} — data = {result, logs} */
import { ok, fail, parseJson, scrub } from './_util.js';

var node = {
  id: 'code',
  group: 'logic',
  name: 'كود JS',
  icon: '🧩',
  color: '#0ea5e9',
  description: 'تشغيل كود JavaScript قصير في بيئة معزولة (بدون DOM) وترجيع الناتج.',
  inputs: 1,
  outputs: [{ id: 'main', label: 'الناتج' }],
  fields: [
    { key: 'code', label: 'الكود', type: 'code', required: true, language: 'javascript',
      default: 'return { total: (input.items || []).length };',
      help: 'المتاح: input، vars، params، console.log. لازم تستخدم return للناتج.' },
    { key: 'outputMode', label: 'نوع الناتج', type: 'select', required: false, default: 'auto',
      options: [{ value: 'auto', label: 'تلقائي' }, { value: 'json', label: 'JSON' }, { value: 'text', label: 'نص' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 5000 }
  ],

  subtitle: function () { return 'كود مخصص'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var code = String(p.code == null ? '' : p.code);
    if (!code.trim()) return fail('الكود فاضي');

    var scope = { input: ctx.input == null ? null : ctx.input, vars: ctx.vars || {}, params: p };
    var timeoutMs = Math.max(200, Number(p.timeoutMs) || 5000);
    var run = null;

    if (ctx && typeof ctx.runIsolated === 'function') {
      run = await ctx.runIsolated(code, scope, timeoutMs);
    } else {
      run = await runInWorker(code, scope, timeoutMs);
    }
    if (run.error) return fail(run.error);

    var out = run.result;
    var mode = p.outputMode || 'auto';
    if (mode === 'json' && typeof out === 'string') {
      var parsed = parseJson(out);
      if (!parsed.ok) return fail('الناتج مش JSON صالح');
      out = parsed.value;
    } else if (mode === 'text') {
      out = typeof out === 'object' ? JSON.stringify(out) : String(out == null ? '' : out);
    }
    return ok({ result: out === undefined ? null : out, logs: scrub((run.logs || []).join('\n'), ctx && ctx.secrets) });
  }
};

function runInWorker(code, scope, timeoutMs) {
  return new Promise(function (resolve) {
    if (typeof Worker !== 'function' || typeof Blob !== 'function') {
      return resolve(runInline(code, scope));
    }
    var src = [
      'self.onmessage = async function (e) {',
      '  var logs = [];',
      '  var clog = console.log;',
      '  console.log = function () { logs.push(Array.prototype.map.call(arguments, function (a) {',
      '    try { return typeof a === "object" ? JSON.stringify(a) : String(a); } catch (x) { return String(a); } }).join(" ")); };',
      '  try {',
      '    var fn = new Function("input", "vars", "params", "console",',
      '      "return (async function () {" + e.data.code + "})();");',
      '    var out = await fn(e.data.scope.input, e.data.scope.vars, e.data.scope.params, console);',
      '    self.postMessage({ ok: true, result: out === undefined ? null : out, logs: logs });',
      '  } catch (err) {',
      '    self.postMessage({ ok: false, error: String((err && err.message) || err), logs: logs });',
      '  }',
      '};'
    ].join('\n');
    var url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    var worker;
    var done = false;
    var timer = setTimeout(function () {
      if (done) return;
      done = true;
      try { worker.terminate(); } catch (e) {}
      URL.revokeObjectURL(url);
      resolve({ error: 'الكود أخد وقت أطول من ' + timeoutMs + ' مللي واتوقف' });
    }, timeoutMs);
    try {
      worker = new Worker(url);
    } catch (e) {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      return resolve(runInline(code, scope));
    }
    worker.onmessage = function (ev) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { worker.terminate(); } catch (e) {}
      URL.revokeObjectURL(url);
      var d = ev.data || {};
      resolve(d.ok ? { result: safeClone(d.result), logs: d.logs || [] } : { error: d.error, logs: d.logs || [] });
    };
    worker.onerror = function (ev) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { worker.terminate(); } catch (e) {}
      URL.revokeObjectURL(url);
      resolve({ error: (ev && ev.message) || 'خطأ في تنفيذ الكود' });
    };
    worker.postMessage({ code: code, scope: scope });
  });
}

/* بديل لو Workers مش متاحة — بدون مهلة زمنية */
async function runInline(code, scope) {
  var logs = [];
  var fakeConsole = { log: function () { logs.push(Array.prototype.slice.call(arguments).map(String).join(' ')); } };
  try {
    var fn = new Function('input', 'vars', 'params', 'console', 'return (async function () {\n' + code + '\n})();');
    var out = await fn(scope.input, scope.vars, scope.params, fakeConsole);
    return { result: out === undefined ? null : out, logs: logs };
  } catch (e) {
    return { error: String((e && e.message) || e), logs: logs };
  }
}

function safeClone(v) {
  try { return JSON.parse(JSON.stringify(v)); } catch (e) { return null; }
}

export default node;
