/* الأتمتة — SambaNova (محادثة)
   POST https://api.sambanova.ai/v1/chat/completions — مفتاح: sambanovaKey.
   مخرج: {ok, data, error} — data = {text, model, usage, raw} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'sambanova', group: 'ذكاء اصطناعي', name: 'SambaNova', icon: '🌊', color: '#EE7624',
  description: 'محادثة عبر SambaNova (واجهة متوافقة مع HTTP).', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'sambanovaKey' },
    { key: 'model', label: 'الموديل', type: 'text', required: true, default: 'Meta-Llama-3.3-70B-Instruct' },
    { key: 'system', label: 'التعليمات (system)', type: 'code', required: false, default: '' },
    { key: 'prompt', label: 'الرسالة', type: 'code', required: true, default: '{{input}}' },
    { key: 'temperature', label: 'الحرارة', type: 'number', required: false, default: 0.7 },
    { key: 'maxTokens', label: 'أقصى عدد توكنز', type: 'number', required: false, default: 1024 }
  ],
  subtitle: function (p) { return (p && p.model) ? p.model : 'SambaNova'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'sambanovaKey'] || secrets.sambanovaKey || '';
    if (!key) return fail('مفتاح SambaNova غير مضبوط — ضيفه من إعدادات المنصة (sambanovaKey)');
    var messages = [];
    if (p.system) messages.push({ role: 'system', content: template(p.system, { input: ctx.input, vars: ctx.vars || {}, params: p }) });
    messages.push({ role: 'user', content: template(p.prompt || '{{input}}', { input: ctx.input, vars: ctx.vars || {}, params: p }) });
    var body = { model: template(p.model, { params: p }), messages: messages,
      temperature: Number(p.temperature == null ? 0.7 : p.temperature),
      max_tokens: Number(p.maxTokens || 1024) };
    var res = await httpCall(ctx, { url: 'https://api.sambanova.ai/v1/chat/completions', method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('SambaNova رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    var text = (out && out.choices && out.choices[0] && out.choices[0].message && out.choices[0].message.content) || (out && out.message && out.message.content) || '';
    return ok({ text: text, model: (out && out.model) || p.model, usage: (out && out.usage) || null, raw: out });
  }
};
export default node;
