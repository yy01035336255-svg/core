/* الأتمتة — Leonardo AI
   POST 'https://cloud.leonardo.ai/api/rest/v1/generations' — مفتاح: leonardoKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'leonardo', group: 'ذكاء اصطناعي', name: 'Leonardo AI', icon: '🎭', color: '#6C3BF5',
  description: 'يولّد صورة عبر Leonardo AI.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'leonardoKey' }",
    "{ key: 'prompt', label: 'الوصف', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'modelId', label: 'معرّف الموديل', type: 'text', required: false, default: 'b24e16ff-06e3-43eb-8d33-4416c2d75876' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'leonardoKey'] || secrets.leonardoKey || '';
    if (!key) return fail('مفتاح Leonardo AI غير مضبوط — ضيفه من إعدادات المنصة (leonardoKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { prompt: t(p.prompt || '{{input}}'), modelId: t(p.modelId || 'b24e16ff-06e3-43eb-8d33-4416c2d75876'), num_images: 1 };
    var res = await httpCall(ctx, { url: 'https://cloud.leonardo.ai/api/rest/v1/generations', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 90000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Leonardo AI رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail || out.message)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
