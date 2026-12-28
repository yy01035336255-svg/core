/* الأتمتة — Typesense
   GET t(p.url).replace(/\/$/, '') + '/collections/' + encodeURIComponent(t(p.collection)) + '/documents/search?q=' + encodeURIComponent(t(p.query || '{{input}}')) + '&query_by=title'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'typesense', group: 'قواعد بيانات', name: 'Typesense', icon: '◒', color: '#1B262C',
  description: 'بحث في Typesense.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'typesenseKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://xxx.a1.typesense.net' }",
    "{ key: 'collection', label: 'المجموعة', type: 'text', required: true, default: '' }",
    "{ key: 'query', label: 'الاستعلام', type: 'text', required: true, default: '{{input}}' }"
  ],
  subtitle: function (p) { return 'Typesense'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'typesenseKey'] || secrets.typesenseKey || '';
    if (!key) return fail('مفتاح Typesense غير مضبوط — ضيفه من إعدادات المنصة (typesenseKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = null;
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/collections/' + encodeURIComponent(t(p.collection)) + '/documents/search?q=' + encodeURIComponent(t(p.query || '{{input}}')) + '&query_by=title', method: 'GET',
      headers: { 'Content-Type': 'application/json', 'X-TYPESENSE-API-KEY': key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Typesense رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { hits: (out && out.hits) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
