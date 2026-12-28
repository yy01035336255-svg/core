/* الأتمتة — Envato (Market)
   GET https://api.envato.com/v3/market/buyer/list-purchases — Bearer */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'envato', group: 'إنتاجية', name: 'Envato — مشترياتي', icon: '○', color: '#81b441',
  description: 'بيقرا مشترياتك من Envato Market.',
  inputs: 1, outputs: [{ id: 'main', label: 'المشتريات' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم التوكن في الإعدادات', type: 'text', required: false, default: 'envatoToken' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'Envato'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var token = secret(ctx.secrets, p, 'envatoToken');
    if (!token) return fail('توكن Envato غير مضبوط — ضيفه من إعدادات المنصة (envatoToken)');
    var res = await call(ctx, { url: 'https://api.envato.com/v3/market/buyer/list-purchases', method: 'GET', headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Envato', res));
    var list = (res.json && res.json.results) || [];
    return ok({ count: list.length, items: list.map(function (x) { return { code: x.code, item: x.item && x.item.name, license: x.license, purchased: x.sold_at }; }) });
  }
};
