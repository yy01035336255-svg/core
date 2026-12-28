/* الأتمتة — Canva (Connect API)
   GET https://api.canva.com/rest/v1/designs — Bearer */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'canva', group: 'سوشيال ميديا', name: 'Canva — التصميمات', icon: '●', color: '#00c4cc',
  description: 'بيقرا تصميمات Canva من الـConnect API.',
  inputs: 1, outputs: [{ id: 'main', label: 'التصميمات' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'canvaKey' },
    { key: 'limit', label: 'عدد النتائج', type: 'number', required: false, default: 20 },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'Canva'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'canvaKey');
    if (!key) return fail('مفتاح Canva غير مضبوط — ضيفه من إعدادات المنصة (canvaKey)');
    var limit = Math.max(1, Math.min(100, Number(p.limit) || 20));
    var res = await call(ctx, { url: 'https://api.canva.com/rest/v1/designs?limit=' + limit, method: 'GET', headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Canva', res));
    var list = (res.json && res.json.items) || [];
    return ok({ count: list.length, items: list.map(function (x) { return { id: x.id, title: x.title, url: x.urls && x.urls.edit_url, created: x.created_at, updated: x.updated_at }; }) });
  }
};
