/* الأتمتة — MiniMax / Hailuo (محادثة)
   POST https://api.minimax.chat/v1/text/chatcompletion_v2 — Bearer */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'minimax', group: 'ذكاء اصطناعي', name: 'MiniMax — محادثة', icon: '◆', color: '#e11d48',
  description: 'بيسأل موديلات MiniMax (عيلة Hailuo) ويرجّع الرد.',
  inputs: 1, outputs: [{ id: 'main', label: 'الرد' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'minimaxKey' },
    { key: 'model', label: 'الموديل', type: 'text', required: true, default: 'abab6.5s-chat' },
    { key: 'prompt', label: 'الرسالة', type: 'code', required: true, default: '{{input}}' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 45000 }
  ],
  subtitle: function (p) { return p && p.model ? 'MiniMax · ' + p.model : 'MiniMax'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'minimaxKey');
    if (!key) return fail('مفتاح MiniMax غير مضبوط — ضيفه من إعدادات المنصة (minimaxKey)');
    var res = await call(ctx, {
      url: 'https://api.minimax.chat/v1/text/chatcompletion_v2', method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: p.model || 'abab6.5s-chat', messages: [{ role: 'user', content: tpl(ctx, p.prompt) }] }),
      timeoutMs: Number(p.timeoutMs) || 45000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('MiniMax', res));
    var choice = (res.json && res.json.choices && res.json.choices[0]) || {};
    return ok({ text: (choice.message && choice.message.content) || null, usage: (res.json && res.json.usage) || null });
  }
};
