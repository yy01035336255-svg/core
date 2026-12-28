/* الأتمتة — Azure OpenAI
   t(p.endpoint).replace(/\/$/, '') + '/openai/deployments/' + encodeURIComponent(t(p.deployment)) + '/chat/completions?api-version=' + encodeURIComponent(t(p.apiVersion || '2024-10-21')) — مفتاح: azureOpenaiKey.
   مخرج: {ok, data, error} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'azure-openai', group: 'ذكاء اصطناعي', name: 'Azure OpenAI', icon: '🔷', color: '#0078D4',
  description: 'محادثة عبر Azure OpenAI.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    "{ key: 'keyName', label: 'اسم المفتاح', type: 'text', required: false, default: 'azureOpenaiKey' }",
    "{ key: 'endpoint', label: 'نقطة النهاية', type: 'text', required: true, default: 'https://RESOURCE.openai.azure.com' }",
    "{ key: 'deployment', label: 'اسم النشر (deployment)', type: 'text', required: true, default: '' }",
    "{ key: 'apiVersion', label: 'إصدار API', type: 'text', required: false, default: '2024-10-21' }",
    "{ key: 'prompt', label: 'الرسالة', type: 'code', required: true, default: '{{input}}' }"
  ],
  subtitle: function (p) { return ''; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'azureOpenaiKey'] || secrets.azureOpenaiKey || '';
    if (!key) return fail('مفتاح Azure OpenAI غير مضبوط — ضيفه من إعدادات المنصة (azureOpenaiKey)');
    var t = function (s) { return template(s, { input: ctx.input, vars: ctx.vars || {}, params: p }); };
    if (!p.endpoint || !p.deployment) return fail('نقطة النهاية واسم النشر مطلوبين');
    var body = { messages: [{ role: 'user', content: t(p.prompt || '{{input}}') }], temperature: 0.7 };
    var res = await httpCall(ctx, { url: t(p.endpoint).replace(/\/$/, '') + '/openai/deployments/' + encodeURIComponent(t(p.deployment)) + '/chat/completions?api-version=' + encodeURIComponent(t(p.apiVersion || '2024-10-21')), method: 'POST',
      headers: { 'Content-Type': 'application/json', 'api-key': key }, body: body == null ? undefined : JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Azure OpenAI رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    return ok({ data: (out && out.choices && out.choices[0] && out.choices[0].message && out.choices[0].message.content) || out, keyMasked: maskSecret(key) });
  }
};
export default node;
