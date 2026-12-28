/* الأتمتة — Murf AI
   POST 'https://api.murf.ai/v1/speech/generate' — مفتاح: murfKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'murf', group: 'ذكاء اصطناعي', name: 'Murf AI', icon: '🔉', color: '#F97316',
  description: 'يحوّل نص لصوت عبر Murf.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'murfKey' }",
    "{ key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'voiceId', label: 'معرّف الصوت', type: 'text', required: true, default: '' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'murfKey'] || secrets.murfKey || '';
    if (!key) return fail('مفتاح Murf AI غير مضبوط — ضيفه من إعدادات المنصة (murfKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    if (!p.voiceId) return fail('معرّف الصوت مطلوب');
    var body = { text: t(p.text || '{{input}}'), voiceId: t(p.voiceId), format: 'MP3', channelType: 'STEREO' };
    var res = await httpCall(ctx, { url: 'https://api.murf.ai/v1/speech/generate', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'api-key': key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 90000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Murf AI رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail || out.message)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
