/* الأتمتة — LangSmith
   'https://api.smith.langchain.com/runs' — مفتاح: langsmithKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'langsmith', group: 'ذكاء اصطناعي', name: 'LangSmith', icon: '🧪', color: '#1C3C3C',
  description: 'يسجّل تشغيل/تتبّع في LangSmith.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'langsmithKey' }",
    "{ key: 'name', label: 'اسم التشغيل', type: 'text', required: true, default: 'automation-run' }",
    "{ key: 'runType', label: 'النوع', type: 'text', required: false, default: 'chain' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'langsmithKey'] || secrets.langsmithKey || '';
    if (!key) return fail('مفتاح LangSmith غير مضبوط — ضيفه من إعدادات المنصة (langsmithKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var now = new Date().toISOString();
    var body = { id: 'run-' + Date.now(), name: t(p.name || 'automation-run'), run_type: t(p.runType || 'chain'),
      start_time: now, inputs: ctx.input || {}, session_name: 'automation' };
    var res = await httpCall(ctx, { url: 'https://api.smith.langchain.com/runs', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('LangSmith رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
