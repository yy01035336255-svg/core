/* الأتمتة — Deepgram
   POST 'https://api.deepgram.com/v1/listen?model=' + encodeURIComponent(t(p.model || 'nova-3')) + '&language=' + encodeURIComponent(t(p.language || 'ar')) — مفتاح: deepgramKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'deepgram', group: 'ذكاء اصطناعي', name: 'Deepgram', icon: '🎙️', color: '#13EF93',
  description: 'يفرّغ صوت لنص عبر Deepgram.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'deepgramKey' }",
    "{ key: 'audioUrl', label: 'رابط الصوت', type: 'text', required: true, default: '' }",
    "{ key: 'model', label: 'الموديل', type: 'text', required: false, default: 'nova-3' }",
    "{ key: 'language', label: 'اللغة', type: 'text', required: false, default: 'ar' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'deepgramKey'] || secrets.deepgramKey || '';
    if (!key) return fail('مفتاح Deepgram غير مضبوط — ضيفه من إعدادات المنصة (deepgramKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { url: t(p.audioUrl) };
    var res = await httpCall(ctx, { url: 'https://api.deepgram.com/v1/listen?model=' + encodeURIComponent(t(p.model || 'nova-3')) + '&language=' + encodeURIComponent(t(p.language || 'ar')), method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Token ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 90000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Deepgram رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail || out.message)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out && out.results ? out.results : out, keyMasked: maskSecret(key) });
  }
};
export default node;
