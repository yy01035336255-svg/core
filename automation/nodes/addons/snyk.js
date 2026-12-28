/* الأتمتة — Snyk
   GET https://api.snyk.io/rest/orgs?version=2024-01-23 — Bearer */
import { ok, fail } from '../_util.js';
import { secret, call, refuse, netHint } from './_common.js';

export default {
  id: 'snyk', group: 'برمجة', name: 'Snyk — التنظيمات', icon: '▲', color: '#4c4a73',
  description: 'بيقرا تنظيمات Snyk من الـREST API.',
  inputs: 1, outputs: [{ id: 'main', label: 'التنظيمات' }], requiresKey: true,
  fields: [
    { key: 'keyName', label: 'اسم التوكن في الإعدادات', type: 'text', required: false, default: 'snykToken' },
    { key: 'version', label: 'إصدار الـAPI', type: 'text', required: true, default: '2024-01-23' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 30000 }
  ],
  subtitle: function () { return 'Snyk'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var token = secret(ctx.secrets, p, 'snykToken');
    if (!token) return fail('توكن Snyk غير مضبوط — ضيفه من إعدادات المنصة (snykToken)');
    var res = await call(ctx, {
      url: 'https://api.snyk.io/rest/orgs?version=' + encodeURIComponent(p.version || '2024-01-23'), method: 'GET',
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.api+json' },
      timeoutMs: Number(p.timeoutMs) || 30000
    });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Snyk', res));
    var list = (res.json && res.json.data) || [];
    return ok({ count: list.length, items: list.map(function (o) { return { id: o.id, name: o.attributes && o.attributes.name, slug: o.attributes && o.attributes.slug }; }) });
  }
};
