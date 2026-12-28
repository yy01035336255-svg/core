/* الأتمتة — DeepL
   host + '/v2/translate' — مفتاح: deeplKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'deepl', group: 'إنتاجية', name: 'DeepL', icon: '🌐', color: '#0F2B46',
  description: 'يترجم نص عبر DeepL.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'deeplKey' }",
    "{ key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'target', label: 'اللغة الهدف', type: 'text', required: true, default: 'AR' }",
    "{ key: 'source', label: 'اللغة المصدر (اختياري)', type: 'text', required: false, default: '' }",
    "{ key: 'free', label: 'نسخة مجانية (api-free)', type: 'checkbox', required: false, default: true }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'deeplKey'] || secrets.deeplKey || '';
    if (!key) return fail('مفتاح DeepL غير مضبوط — ضيفه من إعدادات المنصة (deeplKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var host = (p.free === false) ? 'https://api.deepl.com' : 'https://api-free.deepl.com';
    var body = { text: [t(p.text || '{{input}}')], target_lang: t(p.target || 'AR') };
    if (p.source) body.source_lang = t(p.source);
    var res = await httpCall(ctx, { url: host + '/v2/translate', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'DeepL-Auth-Key ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('DeepL رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { translations: (out && out.translations) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
