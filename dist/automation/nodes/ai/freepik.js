/* الأتمتة — Freepik AI
   POST 'https://api.freepik.com/v1/ai/text-to-image' — مفتاح: freepikKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'freepik', group: 'ذكاء اصطناعي', name: 'Freepik AI', icon: '🎨', color: '#0B5FFF',
  description: 'يولّد صورة عبر Freepik AI.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'freepikKey' }",
    "{ key: 'prompt', label: 'الوصف', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'model', label: 'الموديل', type: 'text', required: false, default: 'imagen3' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'freepikKey'] || secrets.freepikKey || '';
    if (!key) return fail('مفتاح Freepik AI غير مضبوط — ضيفه من إعدادات المنصة (freepikKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { prompt: t(p.prompt || '{{input}}'), num_images: 1 };
    var res = await httpCall(ctx, { url: 'https://api.freepik.com/v1/ai/text-to-image', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-freepik-api-key': key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 90000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Freepik AI رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail || out.message)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
