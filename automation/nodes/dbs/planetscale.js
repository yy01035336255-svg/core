/* الأتمتة — PlanetScale
   GET t(p.org) ? 'https://api.planetscale.com/v1/organizations/' + encodeURIComponent(t(p.org)) + '/databases' : 'https://api.planetscale.com/v1/organizations'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'planetscale', group: 'قواعد بيانات', name: 'PlanetScale', icon: '▤', color: '#111827',
  description: 'يسرد قواعد PlanetScale.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'planetscaleKey' }",
    "{ key: 'org', label: 'المنظمة', type: 'text', required: true, default: '' }"
  ],
  subtitle: function (p) { return 'PlanetScale'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'planetscaleKey'] || secrets.planetscaleKey || '';
    if (!key) return fail('مفتاح PlanetScale غير مضبوط — ضيفه من إعدادات المنصة (planetscaleKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: t(p.org) ? 'https://api.planetscale.com/v1/organizations/' + encodeURIComponent(t(p.org)) + '/databases' : 'https://api.planetscale.com/v1/organizations', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('PlanetScale رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { databases: (out && out.data) || out }, keyMasked: maskSecret(key) });
  }
};
export default node;
