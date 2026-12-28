/* الأتمتة — Black Forest Labs
   POST 'https://api.bfl.ml/v1/' + t(p.model || 'flux-pro-1.1') — مفتاح: bflKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'bfl', group: 'ذكاء اصطناعي', name: 'Black Forest Labs', icon: '🌑', color: '#111827',
  description: 'يولّد صورة بـFLUX عبر BFL.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'bflKey' }",
    "{ key: 'prompt', label: 'الوصف', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'model', label: 'الموديل', type: 'text', required: false, default: 'flux-pro-1.1' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'bflKey'] || secrets.bflKey || '';
    if (!key) return fail('مفتاح Black Forest Labs غير مضبوط — ضيفه من إعدادات المنصة (bflKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { prompt: t(p.prompt || '{{input}}') };
    var res = await httpCall(ctx, { url: 'https://api.bfl.ml/v1/' + t(p.model || 'flux-pro-1.1'), method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-key': key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 90000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Black Forest Labs رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail || out.message)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
