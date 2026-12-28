/* الأتمتة — Fastly
   GET 'https://api.fastly.com/service'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'fastly', group: 'سيرفرات', name: 'Fastly', icon: '△', color: '#FF282D',
  description: 'يسرد خدمات Fastly.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'fastlyKey' }"
  ],
  subtitle: function (p) { return 'Fastly'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'fastlyKey'] || secrets.fastlyKey || '';
    if (!key) return fail('مفتاح Fastly غير مضبوط — ضيفه من إعدادات المنصة (fastlyKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://api.fastly.com/service', method: 'GET',
      headers: { 'Content-Type': 'application/json', 'Fastly-Key': key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Fastly رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { services: out }, keyMasked: maskSecret(key) });
  }
};
export default node;
