/* الأتمتة — Flagsmith
   GET t(p.url || 'https://api.flagsmith.com').replace(/\/$/, '') + '/api/v1/projects/'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'flagsmith', group: 'برمجة', name: 'Flagsmith', icon: '⬢', color: '#9D5BD2',
  description: 'يسرد المشاريع في Flagsmith.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'flagsmithKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: false, default: 'https://api.flagsmith.com' }"
  ],
  subtitle: function (p) { return 'Flagsmith'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'flagsmithKey'] || secrets.flagsmithKey || '';
    if (!key) return fail('مفتاح Flagsmith غير مضبوط — ضيفه من إعدادات المنصة (flagsmithKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: t(p.url || 'https://api.flagsmith.com').replace(/\/$/, '') + '/api/v1/projects/', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Token ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Flagsmith رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
