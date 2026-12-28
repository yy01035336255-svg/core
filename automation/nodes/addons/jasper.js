/* الأتمتة — Jasper (Command API)
   POST https://api.jasper.ai/v1/command — Bearer */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'jasper', group: 'ذكاء اصطناعي', name: 'Jasper — كتابة', icon: '◆', color: '#7c3aed',
  description: 'بيطلب من Jasper يكتب نص حسب أمر.',
  inputs: 1, outputs: [{ id: 'main', label: 'النص' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'jasperKey' },
    { key: 'command', label: 'الأمر', type: 'code', required: true, default: 'اكتب بوست قصير عن {{input.topic}}' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 60000 }
  ],
  subtitle: function () { return 'Jasper'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'jasperKey');
    if (!key) return fail('مفتاح Jasper غير مضبوط — ضيفه من إعدادات المنصة (jasperKey)');
    var res = await call(ctx, {
      url: 'https://api.jasper.ai/v1/command', method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: tpl(ctx, p.command) }), timeoutMs: Number(p.timeoutMs) || 60000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Jasper', res));
    var out = (res.json && (res.json.data || res.json.output)) || res.json;
    return ok({ text: typeof out === 'string' ? out : JSON.stringify(out).slice(0, 20000) });
  }
};
