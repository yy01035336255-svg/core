/* الأتمتة — fal.ai
   POST 'https://queue.fal.run/' + t(p.model || 'fal-ai/flux/dev') — مفتاح: falKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'fal', group: 'ذكاء اصطناعي', name: 'fal.ai', icon: '🎨', color: '#8B5CF6',
  description: 'يشغّل موديل صور/فيديو على fal.ai.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'falKey' },
    { key: 'model', label: 'الموديل', type: 'text', required: true, default: 'fal-ai/flux/dev' },
    { key: 'prompt', label: 'الوصف', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return 'fal.ai'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'falKey'] || secrets.falKey || '';
    if (!key) return fail('مفتاح fal.ai غير مضبوط — ضيفه من إعدادات المنصة (falKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { prompt: t(p.prompt || '{{input}}') };
    var res = await httpCall(ctx, { url: 'https://queue.fal.run/' + t(p.model || 'fal-ai/flux/dev'), method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Key ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('fal.ai رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
