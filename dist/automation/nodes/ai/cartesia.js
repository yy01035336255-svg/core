/* الأتمتة — Cartesia
   POST 'https://api.cartesia.ai/tts/bytes' — مفتاح: cartesiaKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'cartesia', group: 'ذكاء اصطناعي', name: 'Cartesia', icon: '🎵', color: '#111827',
  description: 'يحوّل نص لصوت عبر Cartesia.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'cartesiaKey' }",
    "{ key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'voiceId', label: 'معرّف الصوت', type: 'text', required: true, default: '' }",
    "{ key: 'model', label: 'الموديل', type: 'text', required: false, default: 'sonic-2' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'cartesiaKey'] || secrets.cartesiaKey || '';
    if (!key) return fail('مفتاح Cartesia غير مضبوط — ضيفه من إعدادات المنصة (cartesiaKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    if (!p.voiceId) return fail('معرّف الصوت مطلوب');
    var body = { model_id: t(p.model || 'sonic-2'), transcript: t(p.text || '{{input}}'), voice: { mode: 'id', id: t(p.voiceId) }, output_format: { container: 'mp3', bit_rate: 128000, sample_rate: 44100 } };
    var res = await httpCall(ctx, { url: 'https://api.cartesia.ai/tts/bytes', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': key, 'Cartesia-Version': '2024-06-10' }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 90000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Cartesia رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail || out.message)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { status: res.status, bytes: String(res.text || '').length }, keyMasked: maskSecret(key) });
  }
};
export default node;
