/* الأتمتة — Devin (Cognition)
   POST https://api.devin.ai/v1/sessions — Bearer */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'devin', group: 'ذكاء اصطناعي', name: 'Devin — جلسة برمجة', icon: '◆', color: '#111827',
  description: 'بيفتح جلسة Devin بمهمة برمجية ويرجّع رابطها.',
  inputs: 1, outputs: [{ id: 'main', label: 'الجلسة' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'devinKey' },
    { key: 'prompt', label: 'المهمة', type: 'code', required: true, default: '{{input.text}}' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 45000 }
  ],
  subtitle: function () { return 'Devin'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'devinKey');
    if (!key) return fail('مفتاح Devin غير مضبوط — ضيفه من إعدادات المنصة (devinKey)');
    var res = await call(ctx, {
      url: 'https://api.devin.ai/v1/sessions', method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: tpl(ctx, p.prompt) }), timeoutMs: Number(p.timeoutMs) || 45000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Devin', res));
    var d = res.json || {};
    return ok({ sessionId: d.session_id || d.id || null, url: d.url || null, status: d.status || null });
  }
};
