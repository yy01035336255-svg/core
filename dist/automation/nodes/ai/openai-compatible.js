/* الأتمتة — OpenAI-compatible
   t(p.baseUrl).replace(/\/$/, '') + '/chat/completions' — مفتاح: compatKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'openai-compatible', group: 'ذكاء اصطناعي', name: 'OpenAI-compatible', icon: '🔌', color: '#10A37F',
  description: 'أي مزوّد متوافق مع OpenAI: انت تحدد الرابط والموديل.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'compatKey' }",
    "{ key: 'baseUrl', label: 'الرابط الأساسي', type: 'text', required: true, default: 'https://api.example.com/v1' }",
    "{ key: 'model', label: 'الموديل', type: 'text', required: true, default: '' }",
    "{ key: 'prompt', label: 'الرسالة', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'noKey', label: 'من غير مفتاح', type: 'checkbox', required: false, default: false }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'compatKey'] || secrets.compatKey || '';
    if (!key) return fail('مفتاح OpenAI-compatible غير مضبوط — ضيفه من إعدادات المنصة (compatKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    if (!p.baseUrl) return fail('الرابط الأساسي مطلوب');
    var body = { model: t(p.model), messages: [{ role: 'user', content: t(p.prompt || '{{input}}') }] };
    var res = await httpCall(ctx, { url: t(p.baseUrl).replace(/\/$/, '') + '/chat/completions', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('OpenAI-compatible رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: (out && out.choices && out.choices[0] && out.choices[0].message && out.choices[0].message.content) || out, keyMasked: maskSecret(key) });
  }
};
export default node;
