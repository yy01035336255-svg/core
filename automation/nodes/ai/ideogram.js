/* الأتمتة — Ideogram
   POST 'https://api.ideogram.ai/generate' — مفتاح: ideogramKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'ideogram', group: 'ذكاء اصطناعي', name: 'Ideogram', icon: '🔤', color: '#111827',
  description: 'يولّد صور بالكتابة النصية عبر Ideogram.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'ideogramKey' },
    { key: 'prompt', label: 'الوصف', type: 'code', required: true, default: '{{input}}' },
    { key: 'aspect', label: 'الأبعاد', type: 'text', required: false, default: '1x1' }
  ],
  subtitle: function (p) { return 'Ideogram'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'ideogramKey'] || secrets.ideogramKey || '';
    if (!key) return fail('مفتاح Ideogram غير مضبوط — ضيفه من إعدادات المنصة (ideogramKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { image_request: { prompt: t(p.prompt || '{{input}}'), aspect_ratio: t(p.aspect || '1x1'), model: 'V_2' } };
    var res = await httpCall(ctx, { url: 'https://api.ideogram.ai/generate', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Api-Key': key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Ideogram رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { images: (out && out.data) || [], created: (out && out.created) || null }, keyMasked: maskSecret(key) });
  }
};
export default node;
