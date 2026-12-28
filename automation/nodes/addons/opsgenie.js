/* الأتمتة — Opsgenie
   GET https://api.opsgenie.com/v2/alerts — Authorization: GenieKey ... */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'opsgenie', group: 'برمجة', name: 'Opsgenie — التنبيهات', icon: '▲', color: '#2684ff',
  description: 'بيقرا التنبيهات المفتوحة من Opsgenie.',
  inputs: 1, outputs: [{ id: 'main', label: 'التنبيهات' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'opsgenieKey' },
    { key: 'query', label: 'فلتر (اختياري)', type: 'text', required: false, default: 'status:open' },
    { key: 'limit', label: 'عدد النتائج', type: 'number', required: false, default: 20 },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'Opsgenie'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'opsgenieKey');
    if (!key) return fail('مفتاح Opsgenie غير مضبوط — ضيفه من إعدادات المنصة (opsgenieKey)');
    var limit = Math.max(1, Math.min(100, Number(p.limit) || 20));
    var url = 'https://api.opsgenie.com/v2/alerts?limit=' + limit + (p.query ? '&query=' + encodeURIComponent(String(p.query)) : '');
    var res = await call(ctx, { url: url, method: 'GET', headers: { Authorization: 'GenieKey ' + key, Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 30000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Opsgenie', res));
    var list = (res.json && res.json.data) || [];
    return ok({ count: list.length, items: list.map(function (x) { return { id: x.id, message: x.message, status: x.status, priority: x.priority, created: x.createdAt }; }) });
  }
};
