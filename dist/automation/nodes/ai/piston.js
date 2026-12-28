/* الأتمتة — Piston
   POST 'https://emkc.org/api/v2/piston/execute' — مفتاح: pistonKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'piston', group: 'برمجة', name: 'Piston', icon: '⚙️', color: '#334155',
  description: 'ينفّذ كود في بيئة معزولة (Piston).', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: false,
  fields: [
    { key: 'language', label: 'اللغة', type: 'text', required: true, default: 'python' },
    { key: 'version', label: 'الإصدار', type: 'text', required: false, default: '3.10.0' },
    { key: 'code', label: 'الكود', type: 'code', required: true, default: 'print("hello")' }
  ],
  subtitle: function (p) { return 'Piston'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = '';
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { language: t(p.language || 'python'), version: t(p.version || '3.10.0'),
      files: [{ name: 'main', content: t(p.code || '') }] };
    var res = await httpCall(ctx, { url: 'https://emkc.org/api/v2/piston/execute', method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Piston رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out && out.run ? out.run : out });
  }
};
export default node;
