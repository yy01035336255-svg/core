/* الأتمتة — Resemble AI
   POST 'https://f.cluster.resemble.ai/synthesize' — مفتاح: resembleKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'resemble', group: 'ذكاء اصطناعي', name: 'Resemble AI', icon: '🎙️', color: '#0F172A',
  description: 'يولّد صوت مستنسخ عبر Resemble.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'resembleKey' }",
    "{ key: 'voiceUuid', label: 'معرّف الصوت', type: 'text', required: true, default: '' }",
    "{ key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'resembleKey'] || secrets.resembleKey || '';
    if (!key) return fail('مفتاح Resemble AI غير مضبوط — ضيفه من إعدادات المنصة (resembleKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    if (!p.voiceUuid) return fail('معرّف الصوت مطلوب');
    var body = { body: t(p.text || '{{input}}'), voice_uuid: t(p.voiceUuid), sample_rate: 44100, output_format: 'mp3' };
    var res = await httpCall(ctx, { url: 'https://f.cluster.resemble.ai/synthesize', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 90000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Resemble AI رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail || out.message)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
