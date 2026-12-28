/* الأتمتة — TextRazor
   'https://api.textrazor.com/' — مفتاح: textrazorKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'textrazor', group: 'إنتاجية', name: 'TextRazor', icon: '🔬', color: '#111827',
  description: 'تحليل نصي (كيانات، تصنيف) عبر TextRazor.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'textrazorKey' }",
    "{ key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'extractors', label: 'المستخرجات', type: 'text', required: false, default: 'entities,topics' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'textrazorKey'] || secrets.textrazorKey || '';
    if (!key) return fail('مفتاح TextRazor غير مضبوط — ضيفه من إعدادات المنصة (textrazorKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { text: t(p.text || '{{input}}'), extractors: t(p.extractors || 'entities,topics') };
    var res = await httpCall(ctx, { url: 'https://api.textrazor.com/', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-TextRazor-Key': key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('TextRazor رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out && out.response ? out.response : out, keyMasked: maskSecret(key) });
  }
};
export default node;
