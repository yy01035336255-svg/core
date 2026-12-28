/* الأتمتة — Bright Data
   GET https://api.brightdata.com/zone/get_active_zones — Bearer */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'brightdata', group: 'بيانات', name: 'Bright Data — الزونات', icon: '◇', color: '#1e88e5',
  description: 'بيقرا زونات البروكسي الشغالة في Bright Data.',
  inputs: 1, outputs: [{ id: 'main', label: 'الزونات' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم التوكن في الإعدادات', type: 'text', required: false, default: 'brightdataToken' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'Bright Data'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var token = secret(ctx.secrets, p, 'brightdataToken');
    if (!token) return fail('توكن Bright Data غير مضبوط — ضيفه من إعدادات المنصة (brightdataToken)');
    var res = await call(ctx, { url: 'https://api.brightdata.com/zone/get_active_zones', method: 'GET', headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Bright Data', res));
    var list = Array.isArray(res.json) ? res.json : [];
    return ok({ count: list.length, items: list.map(function (z) { return { name: z.name, type: z.type, plan: z.plan && z.plan.type }; }) });
  }
};
