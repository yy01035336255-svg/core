/* الأتمتة — Gladia
   'https://api.gladia.io/v2/pre-recorded' — مفتاح: gladiaKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'gladia', group: 'ذكاء اصطناعي', name: 'Gladia', icon: '📻', color: '#111827',
  description: 'يفرّغ صوت عبر Gladia (رابط).', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'gladiaKey' }",
    "{ key: 'audioUrl', label: 'رابط الصوت', type: 'text', required: true, default: '' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'gladiaKey'] || secrets.gladiaKey || '';
    if (!key) return fail('مفتاح Gladia غير مضبوط — ضيفه من إعدادات المنصة (gladiaKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { audio_url: t(p.audioUrl), diarization: false };
    var res = await httpCall(ctx, { url: 'https://api.gladia.io/v2/pre-recorded', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-gladia-key': key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Gladia رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
