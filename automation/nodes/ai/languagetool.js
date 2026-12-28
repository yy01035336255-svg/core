/* الأتمتة — LanguageTool
   'https://api.languagetoolplus.com/v2/check' — مفتاح: languagetoolKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'languagetool', group: 'إنتاجية', name: 'LanguageTool', icon: '📝', color: '#2563EB',
  description: 'يفحص النص لغويًا عبر LanguageTool.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'languagetoolKey' }",
    "{ key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'language', label: 'اللغة', type: 'text', required: false, default: 'ar' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'languagetoolKey'] || secrets.languagetoolKey || '';
    if (!key) return fail('مفتاح LanguageTool غير مضبوط — ضيفه من إعدادات المنصة (languagetoolKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { text: t(p.text || '{{input}}'), language: t(p.language || 'ar'), apiKey: key };
    var res = await httpCall(ctx, { url: 'https://api.languagetoolplus.com/v2/check', method: 'POST',
      headers: "{ 'Content-Type': 'application/json' }", body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('LanguageTool رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { matches: (out && out.matches) || [], language: (out && out.language) || null }, keyMasked: maskSecret(key) });
  }
};
export default node;
