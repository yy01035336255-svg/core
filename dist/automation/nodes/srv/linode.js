/* الأتمتة — Linode / Akamai
   GET 'https://api.linode.com/v4/linode/instances?page_size=' + encodeURIComponent(String(p.pageSize || 25))
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'linode', group: 'سيرفرات', name: 'Linode / Akamai', icon: '◒', color: '#2563EB',
  description: 'يسرد سيرفرات Linode.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'linodeKey' }",
    "{ key: 'pageSize', label: 'حجم الصفحة', type: 'number', required: false, default: 25 }"
  ],
  subtitle: function (p) { return 'Linode / Akamai'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'linodeKey'] || secrets.linodeKey || '';
    if (!key) return fail('مفتاح Linode / Akamai غير مضبوط — ضيفه من إعدادات المنصة (linodeKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: 'https://api.linode.com/v4/linode/instances?page_size=' + encodeURIComponent(String(p.pageSize || 25)), method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Linode / Akamai رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { data: (out && out.data) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
