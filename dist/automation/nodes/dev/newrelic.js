/* الأتمتة — New Relic
   GET 'https://api.newrelic.com/v2/applications.json'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'newrelic', group: 'برمجة', name: 'New Relic', icon: '◈', color: '#7C3AED',
  description: 'يسرد تطبيقات New Relic.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'newrelicKey' }"
  ],
  subtitle: function (p) { return 'New Relic'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'newrelicKey'] || secrets.newrelicKey || '';
    if (!key) return fail('مفتاح New Relic غير مضبوط — ضيفه من إعدادات المنصة (newrelicKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://api.newrelic.com/v2/applications.json', method: 'GET',
      headers: { 'Content-Type': 'application/json', 'X-Api-Key': key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('New Relic رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { applications: (out && out.applications) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
