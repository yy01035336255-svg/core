/* الأتمتة — Readwise
   'https://readwise.io/api/v3/list/?page_size=' + encodeURIComponent(String(p.limit || 20)) — مفتاح: readwiseToken.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'readwise', group: 'إنتاجية', name: 'Readwise', icon: '📚', color: '#1F2937',
  description: 'يجيب مقالات/اقتباسات من Readwise.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'readwiseToken' }",
    "{ key: 'limit', label: 'عدد العناصر', type: 'number', required: false, default: 20 }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'readwiseToken'] || secrets.readwiseToken || '';
    if (!key) return fail('مفتاح Readwise غير مضبوط — ضيفه من إعدادات المنصة (readwiseToken)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://readwise.io/api/v3/list/?page_size=' + encodeURIComponent(String(p.limit || 20)), method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Token ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Readwise رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { count: (out && out.count) || 0, results: (out && out.results) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
