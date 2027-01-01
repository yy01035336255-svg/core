/* الأتمتة — Retool (API v2)
   GET https://api.retool.com/api/v2/organizations — Bearer */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'retool', group: 'إنتاجية', name: 'Retool — التنظيمات', icon: '○', color: 'var(--ink, #1c1c1c)',
  description: 'بيقرا تنظيمات Retool من الـAPI بتوكن.',
  inputs: 1, outputs: [{ id: 'main', label: 'التنظيمات' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'retoolKey' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'Retool'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'retoolKey');
    if (!key) return fail('مفتاح Retool غير مضبوط — ضيفه من إعدادات المنصة (retoolKey)');
    var res = await call(ctx, { url: 'https://api.retool.com/api/v2/organizations', method: 'GET', headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Retool', res));
    var list = (res.json && (res.json.data || res.json)) || [];
    if (!Array.isArray(list)) list = [];
    return ok({ count: list.length, items: list.map(function (o) { return { id: o.id, name: o.name, subdomain: o.subdomain }; }) });
  }
};
