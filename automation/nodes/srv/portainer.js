/* الأتمتة — Portainer
   GET t(p.url).replace(/\/$/, '') + '/api/endpoints'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'portainer', group: 'سيرفرات', name: 'Portainer', icon: '▦', color: '#13BEF9',
  description: 'يسرد بيئات Portainer.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'portainerKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://portainer.example.com' }"
  ],
  subtitle: function (p) { return 'Portainer'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'portainerKey'] || secrets.portainerKey || '';
    if (!key) return fail('مفتاح Portainer غير مضبوط — ضيفه من إعدادات المنصة (portainerKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/api/endpoints', method: 'GET',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Portainer رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { endpoints: out }, keyMasked: maskSecret(key) });
  }
};
export default node;
