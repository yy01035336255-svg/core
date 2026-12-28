/* الأتمتة — Jaeger (Query API)
   GET {url}/api/services · /api/traces?service=... */
import { ok, fail } from '../_util.js';
import { tpl, base, call, refuse, netHint } from './_common.js';

export default {
  id: 'jaeger', group: 'برمجة', name: 'Jaeger — التتبع', icon: '▲', color: '#66c2a5',
  description: 'بيقرا الخدمات أو التريسينج من Jaeger.',
  inputs: 1, outputs: [{ id: 'main', label: 'النتيجة' }], requiresKey: false,
  fields: [
    { key: 'url', label: 'رابط Jaeger', type: 'text', required: true, default: 'http://127.0.0.1:16686' },
    { key: 'service', label: 'اسم الخدمة (اختياري)', type: 'text', required: false, default: '' },
    { key: 'limit', label: 'عدد التريسينج', type: 'number', required: false, default: 20 },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 20000 }
  ],
  subtitle: function () { return 'Jaeger'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var url = base(tpl(ctx, p.url));
    if (!url) return fail('رابط Jaeger فاضي');
    var path = '/api/services';
    if (p.service) path = '/api/traces?service=' + encodeURIComponent(tpl(ctx, p.service)) + '&limit=' + Math.max(1, Math.min(100, Number(p.limit) || 20));
    var res = await call(ctx, { url: url + path, method: 'GET', headers: { Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 20000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Jaeger', res));
    var data = (res.json && (res.json.data || res.json.services)) || [];
    return ok({ count: Array.isArray(data) ? data.length : 0, data: Array.isArray(data) ? data.slice(0, 50) : data });
  }
};
