/* الأتمتة — Lemon Squeezy
   GET https://api.lemonsqueezy.com/v1/products — Bearer + Accept: application/vnd.api+json */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'lemonsqueezy', group: 'إنتاجية', name: 'Lemon Squeezy — المنتجات', icon: '○', color: '#ffc233',
  description: 'بيقرا منتجات Lemon Squeezy من الـAPI.',
  inputs: 1, outputs: [{ id: 'main', label: 'المنتجات' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'lemonsqueezyKey' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'Lemon Squeezy'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'lemonsqueezyKey');
    if (!key) return fail('مفتاح Lemon Squeezy غير مضبوط — ضيفه من إعدادات المنصة (lemonsqueezyKey)');
    var res = await call(ctx, {
      url: 'https://api.lemonsqueezy.com/v1/products', method: 'GET',
      headers: { Authorization: 'Bearer ' + key, Accept: 'application/vnd.api+json' },
      timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Lemon Squeezy', res));
    var list = (res.json && res.json.data) || [];
    return ok({ count: list.length, items: list.map(function (x) { var a = x.attributes || {}; return { id: x.id, name: a.name, price: a.price, status: a.status }; }) });
  }
};
