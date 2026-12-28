/* الأتمتة — Strapi
   GET t(p.url).replace(/\/$/, '') + '/api/' + encodeURIComponent(t(p.collection)) + '?pagination[pageSize]=25'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'strapi', group: 'قواعد بيانات', name: 'Strapi', icon: '◈', color: '#4945FF',
  description: 'يسرد محتوى في Strapi.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'strapiKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://xxx.strapiapp.com' }",
    "{ key: 'collection', label: 'المجموعة', type: 'text', required: true, default: '' }"
  ],
  subtitle: function (p) { return 'Strapi'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'strapiKey'] || secrets.strapiKey || '';
    if (!key) return fail('مفتاح Strapi غير مضبوط — ضيفه من إعدادات المنصة (strapiKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/api/' + encodeURIComponent(t(p.collection)) + '?pagination[pageSize]=25', method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Strapi رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { items: (out && out.data) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
