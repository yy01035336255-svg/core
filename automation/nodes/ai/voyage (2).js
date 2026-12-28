/* الأتمتة — Voyage AI
   POST 'https://api.voyageai.com/v1/embeddings' — مفتاح: voyageKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'voyage', group: 'ذكاء اصطناعي', name: 'Voyage AI', icon: '⛵', color: '#0B7285',
  description: 'متجهات (embeddings) عبر Voyage.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'voyageKey' },
    { key: 'model', label: 'الموديل', type: 'text', required: true, default: 'voyage-3' },
    { key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return 'Voyage AI'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'voyageKey'] || secrets.voyageKey || '';
    if (!key) return fail('مفتاح Voyage AI غير مضبوط — ضيفه من إعدادات المنصة (voyageKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { model: t(p.model || 'voyage-3'), input: [t(p.text || '{{input}}')] };
    var res = await httpCall(ctx, { url: 'https://api.voyageai.com/v1/embeddings', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Voyage AI رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { vectors: (out && out.data) || [], usage: (out && out.usage) || null }, keyMasked: maskSecret(key) });
  }
};
export default node;
