/* الأتمتة — PagerDuty
   GET https://api.pagerduty.com/incidents — Authorization: Token token=... */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'pagerduty', group: 'برمجة', name: 'PagerDuty — الحوادث', icon: '▲', color: '#06ac38',
  description: 'بيقرا الحوادث المفتوحة من PagerDuty.',
  inputs: 1, outputs: [{ id: 'main', label: 'الحوادث' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'pagerdutyKey', help: 'API key من نوع General Access.' },
    { key: 'statuses', label: 'الحالة', type: 'select', required: true, default: 'triggered,acknowledged', options: [
      { value: 'triggered,acknowledged', label: 'المفتوحة' }, { value: 'resolved', label: 'المتحلّة' }] },
    { key: 'limit', label: 'عدد النتائج', type: 'number', required: false, default: 25 },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'PagerDuty'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'pagerdutyKey');
    if (!key) return fail('مفتاح PagerDuty غير مضبوط — ضيفه من إعدادات المنصة (pagerdutyKey)');
    var limit = Math.max(1, Math.min(100, Number(p.limit) || 25));
    var url = 'https://api.pagerduty.com/incidents?limit=' + limit + '&statuses[]=' + String(p.statuses || 'triggered').split(',').join('&statuses[]=');
    var res = await call(ctx, {
      url: url, method: 'GET',
      headers: { Authorization: 'Token token=' + key, Accept: 'application/vnd.pagerduty+json;version=2' },
      timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('PagerDuty', res));
    var list = (res.json && res.json.incidents) || [];
    return ok({ count: list.length, items: list.map(function (x) { return { id: x.id, title: x.title, status: x.status, urgency: x.urgency, service: x.service && x.service.summary, created: x.created_at }; }) });
  }
};
