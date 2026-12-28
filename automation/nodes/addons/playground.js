/* الأتمتة — Playground AI (صورة من نص)
   POST https://api.playground.com/v1/images/generation — Bearer */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'playground', group: 'ذكاء اصطناعي', name: 'Playground — صورة من نص', icon: '◆', color: '#4f46e5',
  description: 'بيولّد صورة من وصف نصي عبر Playground AI.',
  inputs: 1, outputs: [{ id: 'main', label: 'الصور' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'playgroundKey' },
    { key: 'prompt', label: 'وصف الصورة', type: 'code', required: true, default: '{{input.prompt}}' },
    { key: 'count', label: 'عدد الصور', type: 'number', required: false, default: 1 },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 60000 }
  ],
  subtitle: function () { return 'Playground'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'playgroundKey');
    if (!key) return fail('مفتاح Playground غير مضبوط — ضيفه من إعدادات المنصة (playgroundKey)');
    var prompt = tpl(ctx, p.prompt);
    if (!prompt) return fail('وصف الصورة فاضي');
    var res = await call(ctx, {
      url: 'https://api.playground.com/v1/images/generation', method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: prompt, imageCount: Math.max(1, Math.min(4, Number(p.count) || 1)) }),
      timeoutMs: Number(p.timeoutMs) || 60000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Playground', res));
    var list = (res.json && (res.json.images || res.json.data)) || [];
    return ok({ count: Array.isArray(list) ? list.length : 0, items: list });
  }
};
