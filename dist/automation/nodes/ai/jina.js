/* الأتمتة — Jina AI
   POST 'https://api.jina.ai/v1/embeddings' — مفتاح: jinaKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'jina', group: 'ذكاء اصطناعي', name: 'Jina AI', icon: '🧬', color: '#0057FF',
  description: 'يحوّل نص لمتجهات (embeddings) عبر Jina.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'jinaKey' },
    { key: 'model', label: 'الموديل', type: 'text', required: true, default: 'jina-embeddings-v3' },
    { key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return 'Jina AI'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'jinaKey'] || secrets.jinaKey || '';
    if (!key) return fail('مفتاح Jina AI غير مضبوط — ضيفه من إعدادات المنصة (jinaKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { model: t(p.model || 'jina-embeddings-v3'), input: [t(p.text || '{{input}}')] };
    var res = await httpCall(ctx, { url: 'https://api.jina.ai/v1/embeddings', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Jina AI رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { vectors: (out && out.data) || [], model: (out && out.model) || p.model }, keyMasked: maskSecret(key) });
  }
};
export default node;
