/* الأتمتة — Together AI (محادثة)
   POST https://api.together.xyz/v1/chat/completions — مفتاح: togetherKey.
   مخرج: {ok, data, error} — data = {text, model, usage, raw} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'together', group: 'ذكاء اصطناعي', name: 'Together AI', icon: '🤝', color: '#0F6FFF',
  description: 'محادثة عبر Together AI (واجهة متوافقة مع HTTP).', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'togetherKey' },
    { key: 'model', label: 'الموديل', type: 'text', required: true, default: 'meta-llama/Llama-3.3-70B-Instruct-Turbo' },
    { key: 'system', label: 'التعليمات (system)', type: 'code', required: false, default: '' },
    { key: 'prompt', label: 'الرسالة', type: 'code', required: true, default: '{{input}}' },
    { key: 'temperature', label: 'الحرارة', type: 'number', required: false, default: 0.7 },
    { key: 'maxTokens', label: 'أقصى عدد توكنز', type: 'number', required: false, default: 1024 }
  ],
  subtitle: function (p) { return (p && p.model) ? p.model : 'Together AI'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'togetherKey'] || secrets.togetherKey || '';
    if (!key) return fail('مفتاح Together AI غير مضبوط — ضيفه من إعدادات المنصة (togetherKey)');
    var messages = [];
    if (p.system) messages.push({ role: 'system', content: template(p.system, { input: ctx.input, vars: ctx.vars || {}, params: p }) });
    messages.push({ role: 'user', content: template(p.prompt || '{{input}}', { input: ctx.input, vars: ctx.vars || {}, params: p }) });
    var body = { model: template(p.model, { params: p }), messages: messages,
      temperature: Number(p.temperature == null ? 0.7 : p.temperature),
      max_tokens: Number(p.maxTokens || 1024) };
    var res = await httpCall(ctx, { url: 'https://api.together.xyz/v1/chat/completions', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('Together AI رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    var text = (out && out.choices && out.choices[0] && out.choices[0].message && out.choices[0].message.content) || (out && out.message && out.message.content) || '';
    return ok({ text: text, model: (out && out.model) || p.model, usage: (out && out.usage) || null, raw: out });
  }
};
export default node;
