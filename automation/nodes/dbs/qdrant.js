/* الأتمتة — Qdrant
   POST t(p.url).replace(/\/$/, '') + '/collections/' + encodeURIComponent(t(p.collection)) + '/points/search'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'qdrant', group: 'قواعد بيانات', name: 'Qdrant', icon: '◆', color: '#DC244C',
  description: 'بحث متجهات في Qdrant.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'qdrantKey' }",
    "{ key: 'url', label: 'رابط العنقود', type: 'text', required: true, default: 'https://xxx.cloud.qdrant.io' }",
    "{ key: 'collection', label: 'المجموعة', type: 'text', required: true, default: '' }",
    "{ key: 'vector', label: 'المتجه (JSON)', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'limit', label: 'عدد النتائج', type: 'number', required: false, default: 5 }"
  ],
  subtitle: function (p) { return 'Qdrant'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'qdrantKey'] || secrets.qdrantKey || '';
    if (!key) return fail('مفتاح Qdrant غير مضبوط — ضيفه من إعدادات المنصة (qdrantKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var vec; try { vec = JSON.parse(t(p.vector || '{{input}}')); } catch (e) { return fail('المتجه مش JSON صالح'); }
    var body = { vector: vec, limit: Number(p.limit || 5), with_payload: true };
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/collections/' + encodeURIComponent(t(p.collection)) + '/points/search', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'api-key': key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Qdrant رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { results: (out && out.result) || [] }, keyMasked: maskSecret(key) });
  }
};
export default node;
