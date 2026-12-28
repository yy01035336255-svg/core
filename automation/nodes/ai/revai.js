/* الأتمتة — Rev AI
   'https://api.rev.ai/speechtotext/v1/jobs' — مفتاح: revaiKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'revai', group: 'ذكاء اصطناعي', name: 'Rev AI', icon: '📼', color: '#111827',
  description: 'يفرّغ صوت عبر Rev AI.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'revaiKey' }",
    "{ key: 'audioUrl', label: 'رابط الصوت', type: 'text', required: true, default: '' }",
    "{ key: 'language', label: 'اللغة', type: 'text', required: false, default: 'ar' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'revaiKey'] || secrets.revaiKey || '';
    if (!key) return fail('مفتاح Rev AI غير مضبوط — ضيفه من إعدادات المنصة (revaiKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { media_url: t(p.audioUrl), language: t(p.language || 'ar'), skip_diarization: true };
    var res = await httpCall(ctx, { url: 'https://api.rev.ai/speechtotext/v1/jobs', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Rev AI رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
