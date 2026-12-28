/* الأتمتة — Luma AI
   POST 'https://api.lumalabs.ai/dream-machine/v1/generations' — مفتاح: lumaKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'luma', group: 'ذكاء اصطناعي', name: 'Luma AI', icon: '🌙', color: '#111827',
  description: 'يولّد فيديو عبر Luma Dream Machine.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'lumaKey' }",
    "{ key: 'prompt', label: 'الوصف', type: 'code', required: true, default: '{{input}}' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'lumaKey'] || secrets.lumaKey || '';
    if (!key) return fail('مفتاح Luma AI غير مضبوط — ضيفه من إعدادات المنصة (lumaKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { prompt: t(p.prompt || '{{input}}'), model: 'ray-2', resolution: '720p', duration: '5s' };
    var res = await httpCall(ctx, { url: 'https://api.lumalabs.ai/dream-machine/v1/generations', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 90000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Luma AI رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail || out.message)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
