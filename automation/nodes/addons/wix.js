/* الأتمتة — Wix (Site List API)
   POST https://www.wixapis.com/site-list/v2/sites/query — Bearer (API key) */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'wix', group: 'سوشيال ميديا', name: 'Wix — المواقع', icon: '●', color: '#0c6efc',
  description: 'بيقرا مواقع Wix من الـAPI بتوكن الحساب.',
  inputs: 1, outputs: [{ id: 'main', label: 'المواقع' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'wixKey' },
    { key: 'limit', label: 'عدد النتائج', type: 'number', required: false, default: 20 },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'Wix'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'wixKey');
    if (!key) return fail('مفتاح Wix غير مضبوط — ضيفه من إعدادات المنصة (wixKey)');
    var body = { query: { paging: { limit: Math.max(1, Math.min(50, Number(p.limit) || 20)) } } };
    var res = await call(ctx, {
      url: 'https://www.wixapis.com/site-list/v2/sites/query', method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Wix', res));
    var list = (res.json && res.json.sites) || [];
    return ok({ count: list.length, items: list.map(function (s) { return { id: s.id, name: s.displayName || s.name, url: s.viewUrl || null, published: !!s.published }; }) });
  }
};
