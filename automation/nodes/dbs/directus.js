/* الأتمتة — Directus
   GET t(p.url).replace(/\/$/, '') + '/items/' + encodeURIComponent(t(p.collection)) + '?limit=' + encodeURIComponent(String(p.limit || 25))
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'directus', group: 'قواعد بيانات', name: 'Directus', icon: '▲', color: '#263238',
  description: 'يسرد عناصر مجموعة في Directus.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'directusKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://xxx.directus.app' }",
    "{ key: 'collection', label: 'المجموعة', type: 'text', required: true, default: '' }",
    "{ key: 'limit', label: 'عدد العناصر', type: 'number', required: false, default: 25 }"
  ],
  subtitle: function (p) { return 'Directus'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'directusKey'] || secrets.directusKey || '';
    if (!key) return fail('مفتاح Directus غير مضبوط — ضيفه من إعدادات المنصة (directusKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/items/' + encodeURIComponent(t(p.collection)) + '?limit=' + encodeURIComponent(String(p.limit || 25)), method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Directus رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { items: (out && out.data) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
