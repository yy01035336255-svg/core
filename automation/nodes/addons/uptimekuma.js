/* الأتمتة — Uptime Kuma (صفحة الحالة)
   GET {url}/api/status-page/{slug} — مفيش مفتاح، صفحة الحالة عامة */
import { ok, fail } from '../_util.js';
import { tpl, base, call, refuse, netHint } from './_common.js';

export default {
  id: 'uptime-kuma', group: 'برمجة', name: 'Uptime Kuma — الحالة', icon: '▲', color: '#5cdd8b',
  description: 'بيقرا حالة المونيتورز من صفحة الحالة بتاعة Uptime Kuma.',
  inputs: 1, outputs: [{ id: 'main', label: 'المونيتورز' }], requiresKey: false,
  fields: [
    { key: 'url', label: 'رابط Uptime Kuma', type: 'text', required: true, default: 'https://kuma.example.com' },
    { key: 'slug', label: 'اسم صفحة الحالة', type: 'text', required: true, default: 'main' },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 20000 }
  ],
  subtitle: function (p) { return p && p.slug ? 'Kuma · ' + p.slug : 'Uptime Kuma'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط Uptime Kuma فاضي');
    var slug = tpl(ctx, p.slug);
    if (!slug) return fail('اسم صفحة الحالة مطلوب');
    var res = await call(ctx, { url: url + '/api/status-page/' + encodeURIComponent(slug), method: 'GET', headers: { Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 20000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Uptime Kuma', res));
    var monitors = (res.json && res.json.publicGroupList) || [];
    var all = [];
    monitors.forEach(function (g) { (g.monitorList || []).forEach(function (m) { all.push({ name: m.name, type: m.type, url: m.url }); }); });
    return ok({ groups: monitors.length, count: all.length, items: all });
  }
};
