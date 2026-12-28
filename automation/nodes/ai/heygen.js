/* الأتمتة — HeyGen
   POST 'https://api.heygen.com/v2/video/generate' — مفتاح: heygenKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'heygen', group: 'ذكاء اصطناعي', name: 'HeyGen', icon: '🧑‍💼', color: '#2563EB',
  description: 'يولّد فيديو أفاتار عبر HeyGen.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'heygenKey' }",
    "{ key: 'avatarId', label: 'معرّف الأفاتار', type: 'text', required: true, default: '' }",
    "{ key: 'voiceId', label: 'معرّف الصوت', type: 'text', required: true, default: '' }",
    "{ key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'heygenKey'] || secrets.heygenKey || '';
    if (!key) return fail('مفتاح HeyGen غير مضبوط — ضيفه من إعدادات المنصة (heygenKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { video_inputs: [{ character: { type: 'avatar', avatar_id: t(p.avatarId), avatar_style: 'normal' },
      voice: { type: 'text', input_text: t(p.text || '{{input}}'), voice_id: t(p.voiceId) } }],
      dimension: { width: 1280, height: 720 } };
    var res = await httpCall(ctx, { url: 'https://api.heygen.com/v2/video/generate', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Api-Key': key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 90000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('HeyGen رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail || out.message)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
