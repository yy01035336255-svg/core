/* الأتمتة — Speechify
   'https://api.sws.speechify.com/v1/audio/stream' — مفتاح: speechifyKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'speechify', group: 'ذكاء اصطناعي', name: 'Speechify', icon: '🔈', color: '#1F2937',
  description: 'يحوّل نص لصوت عبر Speechify.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'speechifyKey' }",
    "{ key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'voiceId', label: 'معرّف الصوت', type: 'text', required: true, default: '' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'speechifyKey'] || secrets.speechifyKey || '';
    if (!key) return fail('مفتاح Speechify غير مضبوط — ضيفه من إعدادات المنصة (speechifyKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { input: t(p.text || '{{input}}'), voice_id: t(p.voiceId), audio_format: 'mp3' };
    var res = await httpCall(ctx, { url: 'https://api.sws.speechify.com/v1/audio/stream', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Speechify رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { status: res.status, bytes: String(res.text || '').length }, keyMasked: maskSecret(key) });
  }
};
export default node;
