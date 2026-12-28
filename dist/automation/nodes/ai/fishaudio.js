/* الأتمتة — Fish Audio
   'https://api.fish.audio/v1/tts' — مفتاح: fishaudioKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'fishaudio', group: 'ذكاء اصطناعي', name: 'Fish Audio', icon: '🐟', color: '#111827',
  description: 'يحوّل نص لصوت عبر Fish Audio.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'fishaudioKey' }",
    "{ key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'referenceId', label: 'معرّف الصوت', type: 'text', required: false, default: '' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'fishaudioKey'] || secrets.fishaudioKey || '';
    if (!key) return fail('مفتاح Fish Audio غير مضبوط — ضيفه من إعدادات المنصة (fishaudioKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { text: t(p.text || '{{input}}'), format: 'mp3', chunk_length: 200 };
    if (p.referenceId) body.reference_id = t(p.referenceId);
    var res = await httpCall(ctx, { url: 'https://api.fish.audio/v1/tts', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Fish Audio رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { status: res.status, bytes: String(res.text || '').length }, keyMasked: maskSecret(key) });
  }
};
export default node;
