/* الأتمتة — Paddle (Billing)
   GET https://api.paddle.com/products — Bearer */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'paddle', group: 'إنتاجية', name: 'Paddle — المنتجات', icon: '○', color: '#111111',
  description: 'بيقرا منتجات وأسعار Paddle من الـAPI.',
  inputs: 1, outputs: [{ id: 'main', label: 'المنتجات' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'paddleKey' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'Paddle'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'paddleKey');
    if (!key) return fail('مفتاح Paddle غير مضبوط — ضيفه من إعدادات المنصة (paddleKey)');
    var res = await call(ctx, { url: 'https://api.paddle.com/products', method: 'GET', headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Paddle', res));
    var list = (res.json && res.json.data) || [];
    return ok({ count: list.length, items: list.map(function (x) { return { id: x.id, name: x.name, status: x.status, taxCategory: x.tax_category }; }) });
  }
};
