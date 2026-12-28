/* الأتمتة — Segmind
   POST 'https://api.segmind.com/v1/' + t(p.model || 'sd1.5') — مفتاح: segmindKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'segmind', group: 'ذكاء اصطناعي', name: 'Segmind', icon: '🧩', color: '#0F766E',
  description: 'يولّد صورة عبر Segmind.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'segmindKey' }",
    "{ key: 'prompt', label: 'الوصف', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'model', label: 'الموديل', type: 'text', required: false, default: 'sd1.5' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'segmindKey'] || secrets.segmindKey || '';
    if (!key) return fail('مفتاح Segmind غير مضبوط — ضيفه من إعدادات المنصة (segmindKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { prompt: t(p.prompt || '{{input}}') };
    var res = await httpCall(ctx, { url: 'https://api.segmind.com/v1/' + t(p.model || 'sd1.5'), method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 90000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Segmind رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail || out.message)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
