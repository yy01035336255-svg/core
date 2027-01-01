/* الأتمتة — GitHub Models (محادثة)
   POST https://models.inference.ai.azure.com/chat/completions — مفتاح: githubModelsToken.
   مخرج: {ok, data, error} — data = {text, model, usage, raw} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'github-models', group: 'ذكاء اصطناعي', name: 'GitHub Models', icon: '🐙', color: 'var(--ink, #1c1c1c)',
  description: 'محادثة عبر GitHub Models.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'githubModelsToken' },
    { key: 'model', label: 'الموديل', type: 'text', required: true, default: 'gpt-4o-mini' },
    { key: 'prompt', label: 'الرسالة', type: 'code', required: true, default: '{{input}}' },
    { key: 'temperature', label: 'الحرارة', type: 'number', required: false, default: 0.7 }
  ],
  subtitle: function (p) { return (p && p.model) ? p.model : 'GitHub Models'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'githubModelsToken'] || secrets.githubModelsToken || '';
    if (!key) return fail('مفتاح GitHub Models غير مضبوط — ضيفه من إعدادات المنصة (githubModelsToken)');
    var body = { model: template(p.model, { params: p }),
      messages: [{ role: 'user', content: template(p.prompt || '{{input}}', { input: ctx.input, vars: ctx.vars || {}, params: p }) }],
      temperature: Number(p.temperature == null ? 0.7 : p.temperature) };
    var res = await httpCall(ctx, { url: 'https://models.inference.ai.azure.com/chat/completions', method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('GitHub Models رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    var text = (out && out.choices && out.choices[0] && out.choices[0].message && out.choices[0].message.content)
      || (out && out.message && out.message.content) || (out && out.completion) || '';
    return ok({ text: text, model: (out && out.model) || p.model, usage: (out && out.usage) || null, raw: out });
  }
};
export default node;
