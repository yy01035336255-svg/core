/* الأتمتة — Miro
   GET https://api.miro.com/v2/boards — Bearer */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'miro', group: 'إنتاجية', name: 'Miro — البوردات', icon: '○', color: '#ffd02f',
  description: 'بيقرا بوردات Miro من الـAPI.',
  inputs: 1, outputs: [{ id: 'main', label: 'البوردات' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'miroKey' },
    { key: 'limit', label: 'عدد النتائج', type: 'number', required: false, default: 20 },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'Miro'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'miroKey');
    if (!key) return fail('مفتاح Miro غير مضبوط — ضيفه من إعدادات المنصة (miroKey)');
    var limit = Math.max(1, Math.min(50, Number(p.limit) || 20));
    var res = await call(ctx, { url: 'https://api.miro.com/v2/boards?limit=' + limit, method: 'GET', headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Miro', res));
    var list = (res.json && res.json.data) || [];
    return ok({ count: list.length, items: list.map(function (b) { return { id: b.id, name: b.name, viewLink: b.viewLink, modified: b.modifiedAt }; }) });
  }
};
