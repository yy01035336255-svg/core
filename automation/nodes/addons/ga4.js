/* الأتمتة — Google Analytics 4 (Data API)
   POST https://analyticsdata.googleapis.com/v1beta/properties/{id}:runReport — Bearer */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'ga4', group: 'بيانات', name: 'Google Analytics 4 — تقرير', icon: '◇', color: '#f9ab00',
  description: 'بيجيب تقرير من GA4 (زوار، مشاهدات، مصادر) بتوكن وصول.',
  inputs: 1, outputs: [{ id: 'main', label: 'الصفوف' }], requiresKey: true,
  fields: [
    { key: 'property', label: 'Property ID', type: 'text', required: true, default: '', help: 'الرقم بس (زي 123456789) من إعدادات GA4.' },
    { key: 'keyName', label: 'اسم التوكن في الإعدادات', type: 'text', required: false, default: 'gcpToken' },
    { key: 'metrics', label: 'المقاييس (بفاصلة)', type: 'text', required: true, default: 'activeUsers,sessions,screenPageViews' },
    { key: 'dimensions', label: 'الأبعاد (بفاصلة)', type: 'text', required: false, default: 'date' },
    { key: 'days', label: 'آخر كام يوم', type: 'number', required: false, default: 7 },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.property ? 'GA4 · ' + p.property : 'GA4'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var token = secret(ctx.secrets, p, 'gcpToken');
    if (!token) return fail('توكن Google غير مضبوط — ضيفه من إعدادات المنصة (gcpToken)');
    var prop = String(tpl(ctx, p.property)).replace(/[^\d]/g, '');
    if (!prop) return fail('Property ID مطلوب (أرقام بس)');
    var body = {
      dateRanges: [{ startDate: String(Math.max(1, Number(p.days) || 7)) + 'daysAgo', endDate: 'today' }],
      metrics: String(p.metrics || 'activeUsers').split(',').map(function (m) { return { name: m.trim() }; }).filter(function (m) { return m.name; })
    };
    if (p.dimensions) body.dimensions = String(p.dimensions).split(',').map(function (d) { return { name: d.trim() }; }).filter(function (d) { return d.name; });
    var res = await call(ctx, {
      url: 'https://analyticsdata.googleapis.com/v1beta/properties/' + prop + ':runReport', method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('GA4', res));
    var j = res.json || {};
    var dims = (j.dimensionHeaders || []).map(function (h) { return h.name; });
    var mets = (j.metricHeaders || []).map(function (h) { return h.name; });
    var rows = (j.rows || []).map(function (r) {
      var o = {};
      (r.dimensionValues || []).forEach(function (v, i) { o[dims[i] || ('dim' + i)] = v.value; });
      (r.metricValues || []).forEach(function (v, i) { o[mets[i] || ('metric' + i)] = v.value; });
      return o;
    });
    return ok({ rows: rows.length, items: rows });
  }
};
