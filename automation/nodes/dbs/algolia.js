/* الأتمتة — Algolia
   POST 'https://' + appId + '-dsn.algolia.net/1/indexes/' + encodeURIComponent(t(p.index)) + '/query'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'algolia', group: 'قواعد بيانات', name: 'Algolia', icon: '○', color: '#003DFF',
  description: 'بحث في فهرس Algolia.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'algoliaKey' }",
    "{ key: 'appIdName', label: 'اسم مفتاح التطبيق', type: 'text', required: false, default: 'algoliaAppId' }",
    "{ key: 'index', label: 'الفهرس', type: 'text', required: true, default: '' }",
    "{ key: 'query', label: 'الاستعلام', type: 'text', required: true, default: '{{input}}' }"
  ],
  subtitle: function (p) { return 'Algolia'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'algoliaKey'] || secrets.algoliaKey || '';
    if (!key) return fail('مفتاح Algolia غير مضبوط — ضيفه من إعدادات المنصة (algoliaKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var appId = secrets[p.appIdName || 'algoliaAppId'] || '';
    if (!appId) return fail('معرّف تطبيق Algolia غير مضبوط (algoliaAppId)');
    var body = { query: t(p.query || '{{input}}'), hitsPerPage: 20 };
    var res = await httpCall(ctx, { url: 'https://' + appId + '-dsn.algolia.net/1/indexes/' + encodeURIComponent(t(p.index)) + '/query', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Algolia-API-Key': key, 'X-Algolia-Application-Id': appId }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Algolia رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { hits: (out && out.hits) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
