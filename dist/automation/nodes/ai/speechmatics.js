/* الأتمتة — Speechmatics
   'https://asr.api.speechmatics.com/v2/jobs/' — مفتاح: speechmaticsKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'speechmatics', group: 'ذكاء اصطناعي', name: 'Speechmatics', icon: '🎧', color: '#111827',
  description: 'يفرّغ صوت عبر Speechmatics (وظيفة).', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'speechmaticsKey' }",
    "{ key: 'audioUrl', label: 'رابط الصوت', type: 'text', required: true, default: '' }",
    "{ key: 'language', label: 'اللغة', type: 'text', required: false, default: 'ar' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'speechmaticsKey'] || secrets.speechmaticsKey || '';
    if (!key) return fail('مفتاح Speechmatics غير مضبوط — ضيفه من إعدادات المنصة (speechmaticsKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { config: { type: 'transcription', transcription_config: { language: t(p.language || 'ar') } }, data: { url: t(p.audioUrl) } };
    var res = await httpCall(ctx, { url: 'https://asr.api.speechmatics.com/v2/jobs/', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Speechmatics رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
