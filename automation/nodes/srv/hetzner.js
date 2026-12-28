/* الأتمتة — Hetzner Cloud
   GET 'https://api.hetzner.cloud/v1/servers'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'hetzner', group: 'سيرفرات', name: 'Hetzner Cloud', icon: '▫', color: '#D50C2D',
  description: 'يسرد سيرفرات Hetzner.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'hetznerKey' }"
  ],
  subtitle: function (p) { return 'Hetzner Cloud'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'hetznerKey'] || secrets.hetznerKey || '';
    if (!key) return fail('مفتاح Hetzner Cloud غير مضبوط — ضيفه من إعدادات المنصة (hetznerKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://api.hetzner.cloud/v1/servers', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Hetzner Cloud رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { servers: (out && out.servers) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
