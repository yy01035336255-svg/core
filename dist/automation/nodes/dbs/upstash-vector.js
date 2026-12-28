/* الأتمتة — Upstash Vector
   POST t(p.url).replace(/\/$/, '') + '/query-data'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'upstash-vector', group: 'قواعد بيانات', name: 'Upstash Vector', icon: '⌗', color: '#92400E',
  description: 'بحث متجهات في Upstash Vector.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'upstashVectorKey' }",
    "{ key: 'url', label: 'الرابط', type: 'text', required: true, default: 'https://xxx.upstash.io' }",
    "{ key: 'vector', label: 'المتجه (JSON)', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'topK', label: 'عدد النتائج', type: 'number', required: false, default: 5 }"
  ],
  subtitle: function (p) { return 'Upstash Vector'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'upstashVectorKey'] || secrets.upstashVectorKey || '';
    if (!key) return fail('مفتاح Upstash Vector غير مضبوط — ضيفه من إعدادات المنصة (upstashVectorKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var vec; try { vec = JSON.parse(t(p.vector || '{{input}}')); } catch (e) { return fail('المتجه مش JSON صالح'); }
    var body = { vector: vec, topK: Number(p.topK || 5), includeMetadata: true };
    var res = await httpCall(ctx, { url: t(p.url).replace(/\/$/, '') + '/query-data', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Upstash Vector رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
