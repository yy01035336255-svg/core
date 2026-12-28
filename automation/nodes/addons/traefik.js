/* الأتمتة — Traefik API
   GET {api}/api/http/routers · /api/http/services · /api/version */
import { ok, fail } from '../_util.js';
import { base, call, refuse, netHint } from './_common.js';

var PATHS = { routers: '/api/http/routers', services: '/api/http/services', version: '/api/version' };

export default {
  id: 'traefik', group: 'سيرفرات', name: 'Traefik — الراوترز', icon: '⬢', color: '#24a1c1',
  description: 'بيقرا راوترز وسيرفسز Traefik من الـAPI (محتاج api.insecure أو dashboard مفعّل).',
  inputs: 1, outputs: [{ id: 'main', label: 'الراوترز' }], requiresKey: false,
  fields: [
    { key: 'api', label: 'رابط الـAPI', type: 'text', required: true, default: 'http://127.0.0.1:8080' },
    { key: 'action', label: 'المطلوب', type: 'select', required: true, default: 'routers', options: [
      { value: 'routers', label: 'الراوترز' }, { value: 'services', label: 'السيرفسز' }, { value: 'version', label: 'الإصدار' }] },
    { key: 'timeoutMs', label: 'المهلة (مللي ثانية)', type: 'number', required: false, default: 15000 }
  ],
  subtitle: function (p) { return p && p.action ? 'Traefik · ' + p.action : 'Traefik'; },

  async execute(ctx) {
    var p = ctx.params || {};
    var api = base(p.api);
    if (!api) return fail('رابط الـAPI فاضي');
    var res = await call(ctx, { url: api + (PATHS[p.action] || PATHS.routers), method: 'GET', headers: { Accept: 'application/json' }, timeoutMs: Number(p.timeoutMs) || 15000 });
    if (res.error) return fail(netHint(res.error));
    if (!res.ok) return fail(refuse('Traefik', res));
    if (p.action === 'version') return ok({ version: res.json });
    var list = Array.isArray(res.json) ? res.json : [];
    return ok({
      count: list.length,
      items: list.map(function (x) {
        return { name: x.name, status: x.status || null, rule: x.rule || null, provider: x.provider || null, service: x.service || null, type: x.type || null };
      })
    });
  }
};
