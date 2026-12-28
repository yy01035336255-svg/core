/* الأتمتة — Helicone
   POST 'https://oai.helicone.ai/v1/chat/completions' — مفتاح: heliconeKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'helicone', group: 'ذكاء اصطناعي', name: 'Helicone', icon: '🚁', color: '#2563EB',
  description: 'يمرّر الطلب عبر بوابة Helicone للمراقبة.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'heliconeKey' },
    { key: 'providerKeyName', label: 'مفتاح المزوّد', type: 'text', required: false, default: 'openaiKey' },
    { key: 'model', label: 'الموديل', type: 'text', required: true, default: 'gpt-4o-mini' },
    { key: 'prompt', label: 'الرسالة', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return 'Helicone'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'heliconeKey'] || secrets.heliconeKey || '';
    if (!key) return fail('مفتاح Helicone غير مضبوط — ضيفه من إعدادات المنصة (heliconeKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var pk = secrets[p.providerKeyName || 'openaiKey'] || '';
    if (!pk) return fail('مفتاح المزوّد غير مضبوط (openaiKey)');
    var body = { model: t(p.model || 'gpt-4o-mini'), messages: [{ role: 'user', content: t(p.prompt || '{{input}}') }] };
    var res = await httpCall(ctx, { url: 'https://oai.helicone.ai/v1/chat/completions', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + pk, 'Helicone-Auth': 'Bearer ' + key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Helicone رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: (out && out.choices && out.choices[0] && out.choices[0].message && out.choices[0].message.content) || out, keyMasked: maskSecret(key) });
  }
};
export default node;
