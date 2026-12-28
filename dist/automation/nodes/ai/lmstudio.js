/* الأتمتة — LM Studio (محادثة)
   POST http://localhost:1234/v1/chat/completions — مفتاح: lmstudioKey.
   مخرج: {ok, data, error} — data = {text, model, usage, raw} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from '../_util.js';

var node = {
  id: 'lmstudio', group: 'ذكاء اصطناعي', name: 'LM Studio', icon: '🖥️', color: '#111827',
  description: 'محادثة عبر LM Studio.', inputs: 1,
  outputs: [{ id: 'main', label: 'تم' }], requiresKey: false,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'lmstudioKey' },
    { key: 'model', label: 'الموديل', type: 'text', required: true, default: 'local-model' },
    { key: 'prompt', label: 'الرسالة', type: 'code', required: true, default: '{{input}}' },
    { key: 'temperature', label: 'الحرارة', type: 'number', required: false, default: 0.7 }
  ],
  subtitle: function (p) { return (p && p.model) ? p.model : 'LM Studio'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'lmstudioKey'] || secrets.lmstudioKey || '';

    var body = { model: template(p.model, { params: p }),
      messages: [{ role: 'user', content: template(p.prompt || '{{input}}', { input: ctx.input, vars: ctx.vars || {}, params: p }) }],
      temperature: Number(p.temperature == null ? 0.7 : p.temperature) };
    var res = await httpCall(ctx, { url: 'http://localhost:1234/v1/chat/completions', method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));
    var out = parseJson(res.text).value;
    if (!res.ok) return fail(scrub('LM Studio رفض الطلب: ' + ((out && (out.error && (out.error.message || out.error) || out.message || out.detail)) || ('HTTP ' + res.status)), secrets));
    var text = (out && out.choices && out.choices[0] && out.choices[0].message && out.choices[0].message.content)
      || (out && out.message && out.message.content) || (out && out.completion) || '';
    return ok({ text: text, model: (out && out.model) || p.model, usage: (out && out.usage) || null, raw: out });
  }
};
export default node;
