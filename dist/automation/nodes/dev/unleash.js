/* الأتمتة — Unleash
   GET t(p.url).replace(/\/$/, '') + '/api/admin/projects'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'unleash', group: 'برمجة', name: 'Unleash', icon: '⬢', color: '#1A4049',
  description: 'يسرد مشاريع Unleash.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'unleashKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://unleash.example.com' }"
  ],
  subtitle: function (p) { return 'Unleash'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'unleashKey'] || secrets.unleashKey || '';
    if (!key) return fail('مفتاح Unleash غير مضبوط — ضيفه من إعدادات المنصة (unleashKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/api/admin/projects', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Unleash رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { projects: (out && out.projects) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
