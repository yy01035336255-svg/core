/* الأتمتة — Soniox
   'https://api.soniox.com/v1/transcriptions' — مفتاح: sonioxKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'soniox', group: 'ذكاء اصطناعي', name: 'Soniox', icon: '🎤', color: '#111827',
  description: 'يفرّغ صوت عبر Soniox.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'sonioxKey' }",
    "{ key: 'audioUrl', label: 'رابط الصوت', type: 'text', required: true, default: '' }",
    "{ key: 'model', label: 'الموديل', type: 'text', required: false, default: 'stt-rt-preview' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'sonioxKey'] || secrets.sonioxKey || '';
    if (!key) return fail('مفتاح Soniox غير مضبوط — ضيفه من إعدادات المنصة (sonioxKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { audio_url: t(p.audioUrl), model: t(p.model || 'stt-rt-preview') };
    var res = await httpCall(ctx, { url: 'https://api.soniox.com/v1/transcriptions', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Soniox رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
