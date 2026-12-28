/* الأتمتة — Writesonic (Chatsonic)
   POST https://api.writesonic.com/v2/business/content/chatsonic?engine=premium — Bearer */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'writesonic', group: 'ذكاء اصطناعي', name: 'Writesonic — كتابة', icon: '◆', color: '#6366f1',
  description: 'بيسأل Chatsonic من Writesonic ويرجّع النص.',
  inputs: 1, outputs: [{ id: 'main', label: 'النص' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'writesonicKey' },
    { key: 'prompt', label: 'الطلب', type: 'code', required: true, default: '{{input.text}}' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 60000 }
  ],
  subtitle: function () { return 'Writesonic'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'writesonicKey');
    if (!key) return fail('مفتاح Writesonic غير مضبوط — ضيفه من إعدادات المنصة (writesonicKey)');
    var res = await call(ctx, {
      url: 'https://api.writesonic.com/v2/business/content/chatsonic?engine=premium', method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ input_text: tpl(ctx, p.prompt), enable_google_results: false }),
      timeoutMs: Number(p.timeoutMs) || 60000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Writesonic', res));
    return ok({ text: (res.json && res.json.text) || null });
  }
};
