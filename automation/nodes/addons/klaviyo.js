/* الأتمتة — Klaviyo
   GET https://a.klaviyo.com/api/lists — هيدر Authorization: Klaviyo-API-Key + revision */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'klaviyo', group: 'إنتاجية', name: 'Klaviyo — القوايم', icon: '○', color: 'var(--ink, #1c1c1c)',
  description: 'بيقرا قوايم Klaviyo من الـAPI.',
  inputs: 1, outputs: [{ id: 'main', label: 'القوايم' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'klaviyoKey', help: 'المفتاح بيبدأ بـpk_...' },
    { key: 'revision', label: 'إصدار الـAPI', type: 'text', required: true, default: '2024-10-15' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'Klaviyo'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'klaviyoKey');
    if (!key) return fail('مفتاح Klaviyo غير مضبوط — ضيفه من إعدادات المنصة (klaviyoKey)');
    var res = await call(ctx, {
      url: 'https://a.klaviyo.com/api/lists', method: 'GET',
      headers: { Authorization: 'Klaviyo-API-Key ' + key, revision: String(p.revision || '2024-10-15'), Accept: 'application/json' },
      timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Klaviyo', res));
    var list = (res.json && res.json.data) || [];
    return ok({ count: list.length, items: list.map(function (x) { return { id: x.id, name: x.attributes && x.attributes.name, created: x.attributes && x.attributes.created }; }) });
  }
};
