/* الأتمتة — Recraft
   POST 'https://external.api.recraft.ai/v1/images/generations' — مفتاح: recraftKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'recraft', group: 'ذكاء اصطناعي', name: 'Recraft', icon: '🟣', color: '#7C3AED',
  description: 'يولّد صورة/أيقونة عبر Recraft.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'recraftKey' }",
    "{ key: 'prompt', label: 'الوصف', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'style', label: 'الستايل', type: 'text', required: false, default: 'realistic_image' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'recraftKey'] || secrets.recraftKey || '';
    if (!key) return fail('مفتاح Recraft غير مضبوط — ضيفه من إعدادات المنصة (recraftKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { prompt: t(p.prompt || '{{input}}'), style: t(p.style || 'realistic_image'), n: 1 };
    var res = await httpCall(ctx, { url: 'https://external.api.recraft.ai/v1/images/generations', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 90000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Recraft رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail || out.message)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
