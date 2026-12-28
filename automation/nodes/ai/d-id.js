/* الأتمتة — D-ID
   POST 'https://api.d-id.com/talks' — مفتاح: didKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'd-id', group: 'ذكاء اصطناعي', name: 'D-ID', icon: '🗣️', color: '#111827',
  description: 'يحوّل صورة + نص لفيديو ناطق عبر D-ID.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'didKey' }",
    "{ key: 'sourceUrl', label: 'رابط الصورة', type: 'text', required: true, default: '' }",
    "{ key: 'text', label: 'النص', type: 'code', required: true, default: '{{input}}' }",
    "{ key: 'voice', label: 'الصوت', type: 'text', required: false, default: 'en-US-JennyNeural' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'didKey'] || secrets.didKey || '';
    if (!key) return fail('مفتاح D-ID غير مضبوط — ضيفه من إعدادات المنصة (didKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { source_url: t(p.sourceUrl), script: { type: 'text', input: t(p.text || '{{input}}'), provider: { type: 'microsoft', voice_id: t(p.voice || 'en-US-JennyNeural') } } };
    var res = await httpCall(ctx, { url: 'https://api.d-id.com/talks', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 90000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('D-ID رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail || out.message)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
