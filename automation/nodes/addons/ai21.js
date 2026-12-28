/* الأتمتة — AI21 (Wordtune/Jurassic)
   POST https://api.ai21.com/studio/v1/chat/completions — Bearer */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'ai21', group: 'ذكاء اصطناعي', name: 'AI21 — محادثة', icon: '◆', color: '#0d9488',
  description: 'بيسأل موديلات AI21 (Jurassic / Wordtune) ويرجّع الرد.',
  inputs: 1, outputs: [{ id: 'main', label: 'الرد' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'ai21Key' },
    { key: 'model', label: 'الموديل', type: 'text', required: true, default: 'jamba-large-1.6' },
    { key: 'prompt', label: 'الرسالة', type: 'code', required: true, default: '{{input}}' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 45000 }
  ],
  subtitle: function (p) { return p && p.model ? 'AI21 · ' + p.model : 'AI21'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'ai21Key');
    if (!key) return fail('مفتاح AI21 غير مضبوط — ضيفه من إعدادات المنصة (ai21Key)');
    var res = await call(ctx, {
      url: 'https://api.ai21.com/studio/v1/chat/completions', method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: p.model || 'jamba-large-1.6', messages: [{ role: 'user', content: tpl(ctx, p.prompt) }] }),
      timeoutMs: Number(p.timeoutMs) || 45000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('AI21', res));
    var c = (res.json && res.json.choices && res.json.choices[0]) || {};
    return ok({ text: (c.message && c.message.content) || null, usage: (res.json && res.json.usage) || null });
  }
};
