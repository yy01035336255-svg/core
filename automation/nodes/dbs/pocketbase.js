/* الأتمتة — PocketBase
   GET t(p.url).replace(/\/$/, '') + '/api/collections/' + encodeURIComponent(t(p.collection)) + '/records?perPage=25' + (p.filter ? '&filter=' + encodeURIComponent(t(p.filter)) : '')
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'pocketbase', group: 'قواعد بيانات', name: 'PocketBase', icon: '◒', color: '#B8DBE4',
  description: 'يسرد سجلات مجموعة في PocketBase.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'pocketbaseToken' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://xxx.pockethost.io' }",
    "{ key: 'collection', label: 'المجموعة', type: 'text', required: true, default: '' }",
    "{ key: 'filter', label: 'الفلتر', type: 'text', required: false, default: '' }"
  ],
  subtitle: function (p) { return 'PocketBase'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'pocketbaseToken'] || secrets.pocketbaseToken || '';
    if (!key) return fail('مفتاح PocketBase غير مضبوط — ضيفه من إعدادات المنصة (pocketbaseToken)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/api/collections/' + encodeURIComponent(t(p.collection)) + '/records?perPage=25' + (p.filter ? '&filter=' + encodeURIComponent(t(p.filter)) : ''), method: 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('PocketBase رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { items: (out && out.items) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
