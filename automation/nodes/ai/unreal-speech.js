/* الأتمتة — Unreal Speech
   'https://api.v7.unrealspeech.com/stream' — مفتاح: unrealKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'unreal-speech', group: 'ذكاء اصطناعي', name: 'Unreal Speech', icon: '🔊', color: '#0EA5E9',
  description: 'يحوّل نص لصوت عبر Unreal Speech.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'unrealKey' }",
    "{ key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'voice', label: 'الصوت', type: 'text', required: false, default: 'Scarlett' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'unrealKey'] || secrets.unrealKey || '';
    if (!key) return fail('مفتاح Unreal Speech غير مضبوط — ضيفه من إعدادات المنصة (unrealKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { Text: t(p.text || '{{input}}'), VoiceId: t(p.voice || 'Scarlett'), Bitrate: '192k', Speed: 0 };
    var res = await httpCall(ctx, { url: 'https://api.v7.unrealspeech.com/stream', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Unreal Speech رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: { status: res.status, bytes: String(res.text || '').length }, keyMasked: maskSecret(key) });
  }
};
export default node;
