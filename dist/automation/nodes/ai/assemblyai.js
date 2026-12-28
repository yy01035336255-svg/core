/* الأتمتة — AssemblyAI
   POST 'https://api.assemblyai.com/v2/transcript' — مفتاح: assemblyaiKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'assemblyai', group: 'ذكاء اصطناعي', name: 'AssemblyAI', icon: '📝', color: '#2545FF',
  description: 'يفرّغ صوت لنص عبر AssemblyAI.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'assemblyaiKey' }",
    "{ key: 'audioUrl', label: 'رابط الصوت', type: 'text', required: true, default: '' }",
    "{ key: 'language', label: 'اللغة', type: 'text', required: false, default: 'ar' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'assemblyaiKey'] || secrets.assemblyaiKey || '';
    if (!key) return fail('مفتاح AssemblyAI غير مضبوط — ضيفه من إعدادات المنصة (assemblyaiKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { audio_url: t(p.audioUrl), language_code: t(p.language || 'ar') };
    var res = await httpCall(ctx, { url: 'https://api.assemblyai.com/v2/transcript', method: 'POST',
      headers: { 'Content-Type': 'application/json', authorization: key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 90000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('AssemblyAI رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail || out.message)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: out, keyMasked: maskSecret(key) });
  }
};
export default node;
