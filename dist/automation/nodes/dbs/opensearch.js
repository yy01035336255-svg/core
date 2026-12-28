/* الأتمتة — OpenSearch
   POST t(p.url).replace(/\/$/, '') + '/' + encodeURIComponent(t(p.index)) + '/_search'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'opensearch', group: 'قواعد بيانات', name: 'OpenSearch', icon: '◇', color: '#005EB8',
  description: 'بحث في OpenSearch.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'opensearchKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://xxx.aos.amazonaws.com' }",
    "{ key: 'index', label: 'الفهرس', type: 'text', required: true, default: '_search' }",
    { key: 'query', label: 'الاستعلام (JSON)', type: 'code', required: false, default: '{}' }
  ],
  subtitle: function (p) { return 'OpenSearch'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'opensearchKey'] || secrets.opensearchKey || '';
    if (!key) return fail('مفتاح OpenSearch غير مضبوط — ضيفه من إعدادات المنصة (opensearchKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var q; try { q = JSON.parse(t(p.query || '{"query":{"match_all":{}}}')); } catch (e) { q = { query: { match_all: {} } }; }
    var body = q;
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/' + encodeURIComponent(t(p.index)) + '/_search', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('OpenSearch رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { hits: (out && out.hits && out.hits.hits) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
