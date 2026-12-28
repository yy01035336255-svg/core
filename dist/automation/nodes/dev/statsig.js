/* الأتمتة — Statsig
   POST 'https://api.statsig.com/v1/check_gate'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'statsig', group: 'برمجة', name: 'Statsig', icon: '○', color: '#1E293B',
  description: 'يفحص gate في Statsig.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'statsigKey' }",
    "{ key: 'gate', label: 'اسم الـgate', type: 'text', required: true, default: '' }",
    "{ key: 'user', label: 'معرّف المستخدم', type: 'text', required: true, default: '' }"
  ],
  subtitle: function (p) { return 'Statsig'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'statsigKey'] || secrets.statsigKey || '';
    if (!key) return fail('مفتاح Statsig غير مضبوط — ضيفه من إعدادات المنصة (statsigKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { gateName: t(p.gate), user: { userID: t(p.user) } };
    var res = await httpCall(ctx, { url: 'https://api.statsig.com/v1/check_gate', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'statsig-api-key': key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Statsig رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
