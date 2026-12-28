/* الأتمتة — Rytr (كتابة)
   POST https://api.rytr.me/v1/ryte — Bearer */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'rytr', group: 'ذكاء اصطناعي', name: 'Rytr — كتابة', icon: '◆', color: '#16a34a',
  description: 'بيولّد نص في Rytr من وصف قصير.',
  inputs: 1, outputs: [{ id: 'main', label: 'النص' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'rytrKey' },
    { key: 'context', label: 'الوصف', type: 'code', required: true, default: '{{input.text}}' },
    { key: 'languageId', label: 'اللغة', type: 'text', required: false, default: '62f1a3b8b9e8a4c1e4b0c1d9', help: 'معرّف اللغة من Rytr (الافتراضي عربي).' },
    { key: 'toneId', label: 'النبرة', type: 'text', required: false, default: '62f1a3b8b9e8a4c1e4b0c1da' },
    { key: 'useCaseId', label: 'نوع الاستخدام', type: 'text', required: false, default: '62f1a3b8b9e8a4c1e4b0c1db' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 60000 }
  ],
  subtitle: function () { return 'Rytr'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'rytrKey');
    if (!key) return fail('مفتاح Rytr غير مضبوط — ضيفه من إعدادات المنصة (rytrKey)');
    var res = await call(ctx, {
      url: 'https://api.rytr.me/v1/ryte', method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        languageId: p.languageId, toneId: p.toneId, useCaseId: p.useCaseId,
        inputContexts: { context: tpl(ctx, p.context) }, variations: 1, userId: 'automation'
      }),
      timeoutMs: Number(p.timeoutMs) || 60000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Rytr', res));
    var list = (res.json && res.json.data) || [];
    return ok({ count: Array.isArray(list) ? list.length : 0, texts: list.map(function (x) { return x.text; }) });
  }
};
