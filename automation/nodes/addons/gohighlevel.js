/* الأتمتة — GoHighLevel (CRM v1)
   GET https://rest.gohighlevel.com/v1/contacts/ — Bearer */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'gohighlevel', group: 'إنتاجية', name: 'GoHighLevel — الكونتاكتس', icon: '○', color: '#0ea5e9',
  description: 'بيقرا كونتاكتس GoHighLevel من الـAPI.',
  inputs: 1, outputs: [{ id: 'main', label: 'الكونتاكتس' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'gohighlevelKey' },
    { key: 'limit', label: 'عدد النتائج', type: 'number', required: false, default: 20 },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'GoHighLevel'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'gohighlevelKey');
    if (!key) return fail('مفتاح GoHighLevel غير مضبوط — ضيفه من إعدادات المنصة (gohighlevelKey)');
    var limit = Math.max(1, Math.min(100, Number(p.limit) || 20));
    var res = await call(ctx, { url: 'https://rest.gohighlevel.com/v1/contacts/?limit=' + limit, method: 'GET', headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('GoHighLevel', res));
    var list = (res.json && res.json.contacts) || [];
    return ok({ count: list.length, items: list.map(function (c) { return { id: c.id, name: c.name || ((c.firstName || '') + ' ' + (c.lastName || '')).trim(), email: c.email, phone: c.phone }; }) });
  }
};
