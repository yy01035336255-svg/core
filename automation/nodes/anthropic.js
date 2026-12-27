/* الأتمتة — Anthropic (Claude)
   شات مع موديل Claude. المفتاح من إعدادات المستخدم.
   مخرج: {ok, data, error} — data = {text, model, usage} */
import { ok, fail, template, httpCall, parseJson, scrub, maskSecret } from './_util.js';

var node = {
  id: 'anthropic',
  group: 'ذكاء اصطناعي',
  name: 'Anthropic (Claude)',
  icon: '🧠',
  color: '#d97757',
  description: 'يبعت رسالة لموديل Claude ويرجّع الرد.',
  inputs: 1,
  outputs: [{ id: 'main', label: 'الرد' }],
  requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'anthropicKey' },
    { key: 'model', label: 'الموديل', type: 'text', required: true, default: 'claude-sonnet-4-20250514',
      placeholder: 'claude-sonnet-4-20250514' },
    { key: 'system', label: 'التعليمات', type: 'code', required: false, default: 'انت مساعد دقيق ومختصر، بترد بالعربي.' },
    { key: 'prompt', label: 'الرسالة', type: 'code', required: true, default: '{{input}}' },
    { key: 'maxTokens', label: 'أقصى طول للرد', type: 'number', required: false, default: 1024 },
    { key: 'temperature', label: 'درجة الإبداع', type: 'number', required: false, default: 0.3 }
  ],

  subtitle: function (p) { return (p && p.model) || 'Claude'; },

  async execute(ctx) {
    var p = (ctx && ctx.params) || {};
    var secrets = ctx.secrets || {};
    var key = secrets[p.keyName || 'anthropicKey'] || secrets.anthropicKey || secrets.aiKey || '';
    if (!key) return fail('مفتاح Anthropic غير مضبوط — ضيفه من إعدادات اللوحة (اسم المفتاح: anthropicKey)');

    var scope = { input: ctx.input, vars: ctx.vars || {}, params: p };
    var body = {
      model: String(p.model || 'claude-sonnet-4-20250514'),
      max_tokens: Number(p.maxTokens) || 1024,
      temperature: Number(p.temperature),
      messages: [{ role: 'user', content: template(p.prompt, scope) }]
    };
    if (isNaN(body.temperature)) body.temperature = 0.3;
    if (p.system) body.system = template(p.system, scope);

    var res = await httpCall(ctx, { url: 'https://api.anthropic.com/v1/messages', method: 'POST', headers: {
      'Content-Type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true'
    }, body: JSON.stringify(body), timeoutMs: 60000 });
    if (res.error) return fail(scrub(res.error, secrets));

    var out = parseJson(res.text).value;
    if (!res.ok) {
      var msg = (out && out.error && out.error.message) || ('HTTP ' + res.status);
      return fail(scrub('Anthropic رفض الطلب: ' + msg, secrets));
    }
    var text = ((out && out.content) || []).map(function (c) { return c.text || ''; }).join('').trim();
    if (!text) return fail('رد فاضي من الموديل');
    return ok({ text: scrub(text, secrets), model: (out && out.model) || body.model, usage: (out && out.usage) || null, keyMasked: maskSecret(key) });
  }
};

export default node;
