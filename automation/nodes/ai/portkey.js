/* الأتمتة — Portkey
   POST 'https://api.portkey.ai/v1/chat/completions' — مفتاح: portkeyKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'portkey', group: 'ذكاء اصطناعي', name: 'Portkey', icon: '🚪', color: '#4F46E5',
  description: 'بوابة موحّدة لموديلات مختلفة عبر Portkey.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'portkeyKey' },
    { key: 'provider', label: 'المزوّد', type: 'text', required: true, default: '@openai-prod' },
    { key: 'model', label: 'الموديل', type: 'text', required: true, default: 'gpt-4o-mini' },
    { key: 'prompt', label: 'الرسالة', type: 'code', required: true, default: '{{input}}' }
  ],
  subtitle: function (p) { return 'Portkey'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'portkeyKey'] || secrets.portkeyKey || '';
    if (!key) return fail('مفتاح Portkey غير مضبوط — ضيفه من إعدادات المنصة (portkeyKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    var body = { model: t(p.model || 'gpt-4o-mini'), messages: [{ role: 'user', content: t(p.prompt || '{{input}}') }] };
    var res = await httpCall(ctx, { url: 'https://api.portkey.ai/v1/chat/completions', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-portkey-api-key': key, 'x-portkey-provider': t(p.provider || '@openai-prod') }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Portkey رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: (out && out.choices && out.choices[0] && out.choices[0].message && out.choices[0].message.content) || out, keyMasked: maskSecret(key) });
  }
};
export default node;
