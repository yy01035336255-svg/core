/* الأتمتة — Chroma
   POST 'https://api.trychroma.com/api/v2/tenants/' + encodeURIComponent(t(p.tenant)) + '/databases/' + encodeURIComponent(t(p.database)) + '/collections/' + encodeURIComponent(t(p.collection)) + '/query'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'chroma', group: 'قواعد بيانات', name: 'Chroma', icon: '⬡', color: '#FF6B4A',
  description: 'استعلام مجموعة في Chroma Cloud.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'chromaKey' }",
    "{ key: 'tenant', label: 'المستأجر', type: 'text', required: true, default: '' }",
    "{ key: 'database', label: 'قاعدة البيانات', type: 'text', required: true, default: '' }",
    "{ key: 'collection', label: 'المجموعة', type: 'text', required: true, default: '' }",
    "{ key: 'queryTexts', label: 'نصوص الاستعلام (JSON)', type: 'code', required: false, default: '[]' }"
  ],
  subtitle: function (p) { return 'Chroma'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'chromaKey'] || secrets.chromaKey || '';
    if (!key) return fail('مفتاح Chroma غير مضبوط — ضيفه من إعدادات المنصة (chromaKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var q; try { q = JSON.parse(t(p.queryTexts || '[]')); } catch (e) { q = []; }
    var body = { query_texts: q, n_results: 10 };
    var res = await httpCall(ctx, { url: 'https://api.trychroma.com/api/v2/tenants/' + encodeURIComponent(t(p.tenant)) + '/databases/' + encodeURIComponent(t(p.database)) + '/collections/' + encodeURIComponent(t(p.collection)) + '/query', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Chroma رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
