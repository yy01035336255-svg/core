/* الأتمتة — Zilliz / Milvus
   POST t(p.endpoint).replace(/\/$/, '') + '/v2/vectordb/entities/search'
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'zilliz', group: 'قواعد بيانات', name: 'Zilliz / Milvus', icon: '■', color: '#00A9E0',
  description: 'بحث متجهات في Zilliz Cloud (Milvus).', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'zillizKey' }",
    "{ key: 'endpoint', label: 'الرابط', type: 'text', required: true, default: 'https://in03-xxx.serverless.aws-eu-central-1.cloud.zilliz.com' }",
    "{ key: 'collection', label: 'المجموعة', type: 'text', required: true, default: '' }",
    "{ key: 'vector', label: 'المتجه (JSON)', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'limit', label: 'عدد النتائج', type: 'number', required: false, default: 5 }"
  ],
  subtitle: function (p) { return 'Zilliz / Milvus'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'zillizKey'] || secrets.zillizKey || '';
    if (!key) return fail('مفتاح Zilliz / Milvus غير مضبوط — ضيفه من إعدادات المنصة (zillizKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var vec; try { vec = JSON.parse(t(p.vector || '{{input}}')); } catch (e) { return fail('المتجه مش JSON صالح'); }
    var body = { collectionName: t(p.collection), data: [vec], limit: Number(p.limit || 5) };
    var res = await httpCall(ctx, { url: t(p.endpoint).replace(/\/$/, '') + '/v2/vectordb/entities/search', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Zilliz / Milvus رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
