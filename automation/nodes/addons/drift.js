/* الأتمتة — Drift (جهات الاتصال)
   GET https://driftapi.com/contacts — Bearer OAuth token */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'drift', group: 'تواصل', name: 'Drift — جهات الاتصال', icon: '■', color: '#1f8ded',
  description: 'بيقرا جهات اتصال Drift من الـAPI.',
  inputs: 1, outputs: [{ id: 'main', label: 'جهات الاتصال' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم التوكن في الإعدادات', type: 'text', required: false, default: 'driftToken' },
    { key: 'limit', label: 'عدد النتائج', type: 'number', required: false, default: 25 },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'Drift'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var token = secret(ctx.secrets, p, 'driftToken');
    if (!token) return fail('توكن Drift غير مضبوط — ضيفه من إعدادات المنصة (driftToken)');
    var res = await call(ctx, {
      url: 'https://driftapi.com/contacts', method: 'GET',
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
      timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Drift', res));
    var list = (res.json && res.json.data) || [];
    if (!Array.isArray(list)) list = [];
    var limit = Math.max(1, Math.min(100, Number(p.limit) || 25));
    return ok({
      count: list.length,
      items: list.slice(0, limit).map(function (x) {
        return { id: x.id, email: x.attributes && x.attributes.email, name: (x.attributes && x.attributes.name) || null, createdAt: x.createdAt || null };
      })
    });
  }
};
