/* الأتمتة — Scaleway
   GET 'https://api.scaleway.com/instance/v1/zones/' + encodeURIComponent(t(p.zone || 'fr-par-1')) + '/servers'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'scaleway', group: 'سيرفرات', name: 'Scaleway', icon: '◑', color: '#4F0599',
  description: 'يسرد سيرفرات Scaleway.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'scalewayKey' }",
    "{ key: 'zone', label: 'المنطقة', type: 'text', required: false, default: 'fr-par-1' }"
  ],
  subtitle: function (p) { return 'Scaleway'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'scalewayKey'] || secrets.scalewayKey || '';
    if (!key) return fail('مفتاح Scaleway غير مضبوط — ضيفه من إعدادات المنصة (scalewayKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://api.scaleway.com/instance/v1/zones/' + encodeURIComponent(t(p.zone || 'fr-par-1')) + '/servers', method: 'GET',
      headers: { 'Content-Type': 'application/json', 'X-Auth-Token': key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Scaleway رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { servers: (out && out.servers) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
