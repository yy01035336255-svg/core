/* الأتمتة — Meilisearch
   POST t(p.url).replace(/\/$/, '') + '/indexes/' + encodeURIComponent(t(p.index)) + '/search'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'meilisearch', group: 'قواعد بيانات', name: 'Meilisearch', icon: '△', color: '#FF5CAA',
  description: 'بحث في Meilisearch.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'meiliKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://xxx.meilisearch.io' }",
    "{ key: 'index', label: 'الفهرس', type: 'text', required: true, default: '' }",
    "{ key: 'query', label: 'الاستعلام', type: 'text', required: true, default: '{{input}}' }"
  ],
  subtitle: function (p) { return 'Meilisearch'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'meiliKey'] || secrets.meiliKey || '';
    if (!key) return fail('مفتاح Meilisearch غير مضبوط — ضيفه من إعدادات المنصة (meiliKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { q: t(p.query || '{{input}}'), limit: 20 };
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/indexes/' + encodeURIComponent(t(p.index)) + '/search', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Meilisearch رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { hits: (out && out.hits) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
