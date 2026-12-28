/* الأتمتة — Plausible Analytics
   POST https://plausible.io/api/v1/stats/aggregate — Bearer */
import { ok, fail } from '../_util.js';
import { tpl, base, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'plausible', group: 'بيانات', name: 'Plausible — إحصائيات', icon: '◇', color: '#5850ec',
  description: 'بيجيب إجمالي الزوار والمشاهدات من Plausible.',
  inputs: 1, outputs: [{ id: 'main', label: 'الأرقام' }], requiresKey: true,
  fields: [
    { key: 'site', label: 'الدومين', type: 'text', required: true, default: 'example.com' },
    { key: 'keyName', label: 'اسم المفتاح في الإعدادات', type: 'text', required: false, default: 'plausibleKey' },
    { key: 'period', label: 'الفترة', type: 'select', required: true, default: '7d', options: [
      { value: 'day', label: 'يوم' }, { value: '7d', label: '٧ أيام' }, { value: '30d', label: '٣٠ يوم' }, { value: 'month', label: 'الشهر' }] },
    { key: 'metrics', label: 'المقاييس', type: 'text', required: false, default: 'visitors,pageviews,bounce_rate' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.site ? 'Plausible · ' + p.site : 'Plausible'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var key = secret(ctx.secrets, p, 'plausibleKey');
    if (!key) return fail('مفتاح Plausible غير مضبوط — ضيفه من إعدادات المنصة (plausibleKey)');
    var site = tpl(ctx, p.site);
    if (!site) return fail('الدومين مطلوب');
    var metrics = String(p.metrics || 'visitors').split(',').map(function (m) { return m.trim(); }).filter(Boolean);
    var body = { site_id: site, period: p.period || '7d', metrics: metrics };
    var res = await call(ctx, {
      url: 'https://plausible.io/api/v1/stats/aggregate', method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Plausible', res));
    return ok({ site: site, period: body.period, results: (res.json && res.json.results) || null });
  }
};
