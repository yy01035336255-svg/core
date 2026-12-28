/* الأتمتة — Google Search Console
   POST https://searchconsole.googleapis.com/webmasters/v3/sites/{site}/searchAnalytics/query — Bearer */
import { ok, fail } from '../_util.js';
import { tpl, secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'gsc', group: 'بيانات', name: 'Search Console — الكلمات', icon: '◇', color: '#4285f4',
  description: 'بيجيب أهم كلمات البحث والنقرات من Google Search Console.',
  inputs: 1, outputs: [{ id: 'main', label: 'الكلمات' }], requiresKey: true,
  fields: [
    { key: 'site', label: 'الموقع', type: 'text', required: true, default: 'https://example.com/', help: 'زي https://example.com/ أو sc-domain:example.com' },
    { key: 'keyName', label: 'اسم التوكن في الإعدادات', type: 'text', required: false, default: 'gcpToken' },
    { key: 'dimension', label: 'التقسيم', type: 'select', required: true, default: 'query', options: [
      { value: 'query', label: 'الكلمات' }, { value: 'page', label: 'الصفحات' }, { value: 'country', label: 'الدول' }] },
    { key: 'days', label: 'آخر كام يوم', type: 'number', required: false, default: 28 },
    { key: 'rows', label: 'عدد الصفوف', type: 'number', required: false, default: 25 },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function (p) { return p && p.site ? 'GSC · ' + p.site : 'Search Console'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var token = secret(ctx.secrets, p, 'gcpToken');
    if (!token) return fail('توكن Google غير مضبوط — ضيفه من إعدادات المنصة (gcpToken)');
    var site = tpl(ctx, p.site);
    if (!site) return fail('الموقع مطلوب');
    var days = Math.max(1, Math.min(480, Number(p.days) || 28));
    var end = new Date();
    var start = new Date(end.getTime() - days * 86400000);
    var iso = function (d) { return d.toISOString().slice(0, 10); };
    var body = { startDate: iso(start), endDate: iso(end), dimensions: [p.dimension || 'query'], rowLimit: Math.max(1, Math.min(100, Number(p.rows) || 25)) };
    var res = await call(ctx, {
      url: 'https://searchconsole.googleapis.com/webmasters/v3/sites/' + encodeURIComponent(site) + '/searchAnalytics/query',
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Search Console', res));
    var rows = (res.json && res.json.rows) || [];
    return ok({
      count: rows.length,
      items: rows.map(function (r) { return { key: (r.keys || [])[0], clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position }; })
    });
  }
};
