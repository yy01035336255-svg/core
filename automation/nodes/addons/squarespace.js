/* الأتمتة — Squarespace (Commerce API)
   GET https://api.squarespace.com/1.0/commerce/products — Bearer + User-Agent إلزامي */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'squarespace', group: 'سوشيال ميديا', name: 'Squarespace — المنتجات', icon: '●', color: 'var(--ink, #1c1c1c)',
  description: 'بيقرا منتجات متجر Squarespace من الـCommerce API.',
  inputs: 1, outputs: [{ id: 'main', label: 'المنتجات' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'squarespaceKey' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'Squarespace'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'squarespaceKey');
    if (!key) return fail('مفتاح Squarespace غير مضبوط — ضيفه من إعدادات المنصة (squarespaceKey)');
    var res = await call(ctx, {
      url: 'https://api.squarespace.com/1.0/commerce/products', method: 'GET',
      headers: { Authorization: 'Bearer ' + key, 'User-Agent': 'InstinctAutomation/1.0', Accept: 'application/json' },
      timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Squarespace', res));
    var list = (res.json && res.json.products) || [];
    return ok({ count: list.length, items: list.map(function (x) { return { id: x.id, name: x.name, type: x.type, url: x.url }; }) });
  }
};
